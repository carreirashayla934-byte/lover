// 角色主动发信息：用户长时间没回复后，角色随机概率主动发起新话题。
// 纯 JS + 复用设置页「模型接口」里用户自填的 API，本地运行，不连酒馆。
// 配置存 IndexedDB（store.kv 的 proactiveConfigs 表，每个角色独立一份）。
// 与「焦虑连发」互斥：触发前与播放前都检查焦虑连发是否正在运行（本工程暂无该模块，
// 预留 anxiety-state 事件 / kv.anxietyRunningUntil 接口，不实现焦虑连发本身）。
import * as store from './store.js?v=20261228174849';
import { completeChat, getConfig, chatReady } from './api.js?v=20261228174849';
import { CARD_RULE, extractCardTags, cardLine, resolveLatest } from './apps/chat/cards.js?v=20261228174849';
import { anxietyBoost } from './character-state.js?v=20261228174849';
import { splitBubbleLines } from './bubble-reply.js?v=20261228174849';
import * as Rituals from './system/persona-rituals.js?v=20261228174849';

const CHECK_MS = 60 * 1000;          // 每分钟检查一次
const CFG_KEY = 'proactiveConfigs';  // { [roleId]: config }
const GLOBAL_KEY = 'proactiveGlobalEnabled';

export const FREQ = {
  low:    { label: '低（5–8h）',    minMinutes: 300, minDelay: 300, maxDelay: 480 },
  medium: { label: '中（30–90min）', minMinutes: 30,  minDelay: 30,  maxDelay: 90 },
  high:   { label: '高（5–15min）',  minMinutes: 5,   minDelay: 5,   maxDelay: 15 },
};
export const FREQ_OPTIONS = Object.entries(FREQ).map(([code, v]) => ({ code, label: v.label }));

export const DEFAULT_CONFIG = {
  roleId: '',
  enabled: true,
  frequency: 'medium',
  baseProbability: 0.3,
  incrementPerCheck: 0.15,
  maxProbability: 0.8,
  sleepStart: '02:00',
  sleepEnd: '08:00',
  maxDailyMessages: 10,
  todayCount: 0,
  todayDate: '',
  checkCount: 0,            // 已检查次数（概率递增用）
  consecutiveUnanswered: 0, // 连续主动消息用户没回的次数
  lastProactiveTime: null,
  lastUserMessageTime: null,
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const todayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const minutesOf = (hhmm) => { const [h, m] = String(hhmm || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

// ---------- 配置读写 ----------
export function getGlobalEnabled() { return !!store.kvGet(GLOBAL_KEY, false); }
export const setGlobalEnabled = (on) => store.kvSet(GLOBAL_KEY, !!on);
export function allConfigs() { return store.kvGet(CFG_KEY, {}) || {}; }
export function getConfigFor(roleId) {
  const c = allConfigs()[roleId];
  return c ? { ...DEFAULT_CONFIG, ...c, roleId } : { ...DEFAULT_CONFIG, roleId };
}
export async function setConfigFor(roleId, patch) {
  const all = allConfigs();
  all[roleId] = { ...getConfigFor(roleId), ...patch, roleId };
  await store.kvSet(CFG_KEY, all);
  return all[roleId];
}
export async function patchAll(patch) {
  const all = allConfigs();
  for (const id of Object.keys(all)) all[id] = { ...getConfigFor(id), ...patch };
  await store.kvSet(CFG_KEY, all);
}
/** 设置页用：把全局参数（频率/睡眠/上限）同步给所有角色 */
export async function applyGlobalSettings(patch) {
  await store.kvSet('proactiveGlobal', { ...(store.kvGet('proactiveGlobal', {}) || {}), ...patch });
  const all = allConfigs();
  for (const id of Object.keys(all)) {
    const next = { ...getConfigFor(id), ...patch };
    // 角色单独设过频率的，不被全局频率改动覆盖
    if (next.freqCustom && 'frequency' in patch) delete next.frequency;
    all[id] = next;
  }
  await store.kvSet(CFG_KEY, all);
}
export function getGlobalSettings() {
  return {
    frequency: 'medium', sleepStart: '02:00', sleepEnd: '08:00', maxDailyMessages: 10,
    ...(store.kvGet('proactiveGlobal', {}) || {}),
  };
}

// 保证至少有一份角色配置：全局开关一键开启即可用。
// 角色列表取 personas；没有 personas 时退回当前对话（或默认槽位）。
export async function ensureConfigs() {
  const all = allConfigs();
  let roles = [];
  try { roles = (await store.getAll('personas')).map(p => p.id); } catch (_) {}
  if (!roles.length) {
    try {
      const chats = (await store.getAll('chats')).filter(c => !c.mock);
      roles = chats.map(c => c.personaId).filter(Boolean);
      if (!roles.length) roles = [chats[0]?.id || '__default__'];
    } catch (_) { roles = ['__default__']; }
  }
  const g = getGlobalSettings();
  let changed = false;
  // 早期无角色时建过 __default__，后来加了角色就清掉，避免两个槽位重复发信
  if (roles.some(id => id !== '__default__') && all.__default__) { delete all.__default__; changed = true; }
  for (const id of roles) {
    if (!all[id]) {
      all[id] = { ...DEFAULT_CONFIG, roleId: id, frequency: g.frequency,
        sleepStart: g.sleepStart, sleepEnd: g.sleepEnd, maxDailyMessages: g.maxDailyMessages };
      changed = true;
    }
  }
  if (changed) await store.kvSet(CFG_KEY, all);
  return all;
}

// ---------- 焦虑连发互斥 ----------
// 未来焦虑连发模块运行时写 kv.anxietyRunningUntil（时间戳）或派发
// window 'anxiety-state' {running:true/false}；这里只读，不实现焦虑连发。
let anxietyFlag = false;
window.addEventListener('anxiety-state', (e) => { anxietyFlag = !!e.detail?.running; });
export function isAnxietyRunning() {
  const until = store.kvGet('anxietyRunningUntil', 0) || 0;
  return anxietyFlag || until > Date.now();
}

// ---------- 时间/防失控判定 ----------
export function isSleepTime(cfg, now = new Date()) {
  const cur = now.getHours() * 60 + now.getMinutes();
  const a = minutesOf(cfg.sleepStart), b = minutesOf(cfg.sleepEnd);
  if (a === b) return false;
  return a < b ? (cur >= a && cur < b) : (cur >= a || cur < b);
}
function rollOverIfNeeded(cfg) {
  const t = todayStr();
  if (cfg.todayDate !== t) { cfg.todayDate = t; cfg.todayCount = 0; }
  return cfg;
}
/** 当前应使用的概率：base + inc*checkCount，封顶 max；到 max 必定触发 */
export function currentProbability(cfg) {
  return clamp(Number(cfg.baseProbability) + Number(cfg.incrementPerCheck) * (cfg.checkCount || 0), 0, Number(cfg.maxProbability));
}

async function chatForRole(roleId) {
  const chats = (await store.getAll('chats')).filter(c => !c.mock);
  // 优先角色绑定的对话，其次最近更新的非测试对话（保证没绑 persona 时也能用）
  // 2026-12-28 用户：主动消息串了别人的记忆 → 以前找不到这个角色的对话就拿「最近聊过的任意对话」，
  // 结果 A 的记忆被发进 B 的对话。现在只认绑定了这个角色的对话（或角色 id 就是对话 id），找不到就不发。
  const p = await personaFor(roleId);
  return chats.filter(c => c.personaId === roleId).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]
      || chats.find(c => c.id === roleId)
      || (p?.name ? chats.find(c => !c.personaId && (c.title || c.name) === p.name) : null)
      || null;
}
// 人设决定 TA 爱不爱打电话：黏人/直球/占有欲强的更常打，高冷/克制/社恐的少打；
// 焦虑值高时更想听到声音；早上 7–9 点、晚上 22–24 点是叫醒和晚安电话的时段。
const CLINGY = /黏人|粘人|撒娇|直球|热情|冲动|占有|爱吃醋|离不开|依赖|话多|外向|恋爱脑|小狗|缠人/;
const RESERVED = /高冷|冷淡|克制|内敛|寡言|社恐|话少|疏离|理性|冷漠|别扭|嘴硬|傲娇|害羞/;
export function callChance(persona, roleId, now = new Date(), charHour = null) {
  const text = persona ? JSON.stringify(persona.fields || {}) + (persona.description || '') + (persona.personality || '') : '';
  let p = 0.22;
  if (CLINGY.test(text)) p += 0.2;
  if (RESERVED.test(text)) p -= 0.1;
  const anx = anxietyBoost(roleId)?.level ?? 0;
  const h = now.getHours();
  let reason = '想听听你的声音';
  // 早安/晚安电话改由人设习惯（checkRitualsNow）按 AI 定的时间打，这里不再按时段加概率
  void h;
  // TA 在别的时区、那边是后半夜：一般不打（除非很焦虑）
  if (charHour != null && charHour >= 1 && charHour < 6) { p *= 0.3; reason = 'TA 那边已经是后半夜了，睡不着，想听你的声音'; }
  if (anx >= 60) { p += 0.2; reason = '你好久没回消息，有点慌，想确认你没事'; }
  else if (anx >= 40) { p += 0.1; }
  return { p: Math.max(0.05, Math.min(0.75, p)), reason };
}
async function charHourOf(chatId, now) {
  const tz = chatPrefsOf(chatId).charTz; if (!tz) return null;
  try { const RL = await import('./apps/chat/reply-lean.js?v=20261228174849'); return RL.charDate(tz, now.getTime()).getHours(); } catch (_) { return null; }
}
function chatPrefsOf(chatId) { try { return (store.kvGet('chatPrefs', {}) || {})[chatId] || {}; } catch (_) { return {}; } }
async function personaFor(roleId) {
  try { return (await store.get('personas', roleId)) || null; } catch (_) { return null; }
}
async function lastUserTime(chatId, fallback) {
  const msgs = (await store.getByIndex('messages', 'chatId', chatId)) || [];
  const t = msgs.filter(m => m.role === 'user').map(m => m.createdAt).sort((a, b) => b - a)[0];
  return t || fallback || null;
}

// ---------- AI 生成 ----------
function proactivePrompt(name, minutes, persona, consec) {
  const extra = consec >= 3 ? '\n- 之前已经发过几次主动消息且用户没回，这次语气稍微变化（更撒娇或更随意）' : '';
  return `角色「${name}」已经等了 ${minutes} 分钟没有收到用户的消息。请生成 1 条主动消息，模拟角色主动找用户的场景。要求：
- 消息长度 5-30 个字
- 根据角色人设和最近的聊天记录，自然地发起话题
- 可以是关心、撒娇、分享日常、找话题、试探等
- 不要每次都是'在吗''想你了'，要有变化${extra}
- 只输出消息内容，不要解释`;
}
async function generate(chat, persona, minutes, cfg) {
  const cfgApi = await getConfig();
  if (!chatReady(cfgApi)) return [];
  const all = ((await store.getByIndex('messages', 'chatId', chat.id)) || [])
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  // 最近 30 条聊天记录作为上下文
  const history = all.slice(-30).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.content || '') }));
  const name = persona?.name || chat.title || '对方';
  let desc = '';
  try { const { buildPersonaBlock } = await import('./apps/persona.js?v=20261228174849'); desc = buildPersonaBlock(persona).slice(0, 3000); } catch (_) {}
  if (!desc) desc = [persona?.description, persona?.persona, persona?.prompt, persona?.bg].filter(Boolean).join('\n').slice(0, 1200);
  let wbText = ''; try { const W = await import('./worldbook-engine.js?v=20261228174849'); wbText = await W.worldTextFor(persona?.id || chat.personaId || '', history.slice(-6).map(m => m.content)); } catch (_) {}
  const system = `${wbText ? wbText + '\n\n' : ''}你是「${name}」，正在一部小手机里和用户私聊。${desc ? '\n角色人设：\n' + desc : ''}\n只输出会发出的消息本身，不要解释、不要引号、不要前缀。可以用 /// 分隔 2-3 条连续短消息。\n\n${CARD_RULE}`;
  // 角色时区（2026-12-26）：主动消息也知道两边各自几点，TA 在国外不会大白天说晚安
  let timeBlock = '';
  try {
    const RL = await import('./apps/chat/reply-lean.js?v=20261228174849');
    const p = chatPrefsOf(chat.id);
    timeBlock = RL.buildTimeBlock({ charName: name, userName: await RL.userDisplayName(), charTz: p.charTz || '', charCity: p.charCity || '' });
  } catch (_) {}
  // 快到 / 刚过的约定，给主动消息一个真话题
  let promBlock = '';
  try {
    const E = await import('./memory-engine.js?v=20261228174849');
    const near = (await E.openPromises(persona?.id || chat.personaId)).filter(m => { const d = E.promiseDays(m); return d !== null && d <= 1 && d >= -3; }).slice(0, 2);
    if (near.length) promBlock = '你们之间还没兑现的约定：' + near.map(m => m.content + '（' + E.promiseWhen(m) + '）').join('；') + '。可以借这个起话题。';
  } catch (_) {}
  try { const L = await import('./system/char-life.js?v=20261228174849'); const lb = await L.lifeBlock(persona?.id || chat.personaId, chat.id); if (lb) promBlock = (promBlock ? promBlock + '\n\n' : '') + lb; } catch (_) {}
  try { const H = await import('./system/hot-topics.js?v=20261228174849'); const hb = await H.hotBlockFor(persona?.id || chat.personaId); if (hb && Math.random() < 0.35) promBlock = (promBlock ? promBlock + '\n\n' : '') + hb + '\n这次可以拿其中一条你真会感兴趣的来起话题。'; } catch (_) {}
  const prompt = (timeBlock ? timeBlock + '\n\n' : '') + (promBlock ? promBlock + '\n\n' : '') + proactivePrompt(name, minutes, persona, cfg.consecutiveUnanswered || 0);
  let raw = '';
  try {
    raw = await completeChat([...history, { role: 'user', content: prompt }], { system, temperature: 0.9, maxTokens: 200 });
  } catch (_) { return []; }
  let clean = String(raw || '').trim()
    .replace(/^\s*```[\s\S]*?\n/, '').replace(/\s*```\s*$/, '')
    .replace(/^(消息|回复|主动消息)\s*[:：]\s*/, '')
    .replace(/^["'「]|["'」]$/g, '').trim();
  // 个别模型习惯吐 JSON（如预设要求结构化输出）：退而取 messages 数组当分段
  if (clean.startsWith('{')) {
    try {
      const arr = JSON.parse(clean).messages;
      if (Array.isArray(arr)) clean = arr.filter(x => typeof x === 'string').join('///');
    } catch (_) {}
  }
  // 按 /// 拆多条气泡（复用既有气泡逻辑），最多 4 条防失控
  const segs = splitBubbleLines(clean).slice(0, 4);
  return segs.length ? segs : (clean ? [clean] : []);
}

// ---------- 播放：入库 + 实时渲染（聊天页开着时） ----------
// 消息前「正在输入…」气泡 1-2 秒；按 /// 逐条 800-1500ms 渲染；
// 入库由本模块完成（聊天页没打开也留记录），chat.js 只负责把已入库的气泡追加到 DOM。
function emit(name, detail) { window.dispatchEvent(new CustomEvent(name, { detail })); }

async function play(chatId, segments) {
  segments = segments.flatMap(splitBubbleLines);  // 入库与渲染边界再兜一层
  emit('proactive-typing', { chatId, show: true });
  await sleep(rand(1000, 2000));
  emit('proactive-typing', { chatId, show: false });
  for (let i = 0; i < segments.length; i++) {
    if (isAnxietyRunning()) break;   // 播放中焦虑连发启动 → 立即让路
    // 卡片标签 → 真卡片（音乐/位置/亲属卡）；收下/退还 → 改你那张转账/亲属卡
    const cx = extractCardTags([segments[i]]);
    const act = cx.acts[0];
    if (act?.resolve) {
      try { const all = ((await store.getAll('messages')) || []).filter(m => m.chatId === chatId).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); await resolveLatest(all, act.resolve, act.status); } catch (_) {}
      window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId } }));
      continue;
    }
    const rec = act ? { id: store.uid(), chatId, role: 'assistant', type: act.type, content: cardLine({ type: act.type, extra: act.extra }), extra: act.extra, createdAt: Date.now(), proactive: true }
      : { id: store.uid(), chatId, role: 'assistant', content: segments[i], createdAt: Date.now(), type: 'dialogue', proactive: true };
    await store.put('messages', rec);
    emit('proactive-bubble', { chatId, rec });
    window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId } }));
    try {
      const chats = await store.getAll('chats');
      const c = chats.find(x => x.id === chatId);
      if (c) await store.put('chats', { ...c, preview: rec.type === 'voice' ? '［语音］' : segments[i].slice(0, 40), updatedAt: Date.now() });
    } catch (_) {}
    if (i < segments.length - 1) await sleep(rand(800, 1500));
  }
  // 红点：讯息红点只由 AI 主动发信息点亮（一次主动来信 = 1 个未读）
  emit('ai-proactive', { type: 'msg', chatId });
}

// ---------- 单次检查（每分钟） ----------
export async function checkProactiveNow({ now = new Date(), force = false } = {}) {
  if (!getGlobalEnabled() && !force) return { skipped: 'global-off' };
  if (isAnxietyRunning()) return { skipped: 'anxiety-running' };
  await ensureConfigs();
  const results = [];
  const ids = Object.keys(allConfigs()).filter(id => getConfigFor(id).enabled);
  // 没有任何角色配置时，用当前对话造一条默认配置，保证「全局开关」一键可用
  if (!ids.length) return { skipped: 'no-role' };
  for (const roleId of ids) {
    if (isAnxietyRunning()) break;
    let cfg = rollOverIfNeeded(getConfigFor(roleId));
    // 1) 睡眠时间绝对静默
    if (isSleepTime(cfg, now)) { results.push({ roleId, skip: 'sleep' }); continue; }
    // 2) 每日上限
    if (cfg.todayCount >= Number(cfg.maxDailyMessages)) { results.push({ roleId, skip: 'daily-limit' }); continue; }
    const chat = await chatForRole(roleId);
    if (!chat) { results.push({ roleId, skip: 'no-chat' }); continue; }
    // 线下模式（面对面）：不发主动消息、不打电话
    if (((store.kvGet('chatPrefs', {}) || {})[chat.id] || {}).offlineMode) { results.push({ roleId, skip: 'offline' }); continue; }
    // 3) 距上次用户发消息的时间差
    const lu = await lastUserTime(chat.id, chat.createdAt);
    const lastUser = lu || now.getTime();
    const elapsedMin = Math.max(0, (now.getTime() - lastUser) / 60000);
    // 用户回复后：todayCount 不重置，概率重置为 base、连续未回清零
    if (cfg.lastProactiveTime && lastUser > cfg.lastProactiveTime) {
      cfg = await setConfigFor(roleId, { checkCount: 0, consecutiveUnanswered: 0, lastUserMessageTime: lastUser });
    } else if (cfg.lastUserMessageTime !== lastUser) {
      cfg = await setConfigFor(roleId, { lastUserMessageTime: lastUser });
    }
    // 4) 小于频率对应的最小间隔 → 跳过
    const min = FREQ[cfg.frequency]?.minMinutes ?? FREQ.medium.minMinutes;
    if (elapsedMin < min) { results.push({ roleId, skip: 'too-soon', elapsedMin: Math.round(elapsedMin) }); continue; }
    // 5-7) 概率；连续 3 次没回不让概率继续递增
    const base = Number(cfg.baseProbability), max = Number(cfg.maxProbability);
    let prob = currentProbability(cfg);
    // 角色焦虑值 >= 40 时，主动发信息触发概率翻倍（状态面板配合）
    prob = clamp(prob * anxietyBoost(roleId).proactiveMultiplier, 0, max);
    if ((cfg.consecutiveUnanswered || 0) >= 3) prob = base;
    const mustFire = prob >= max && (cfg.consecutiveUnanswered || 0) < 3;
    if (!mustFire && Math.random() >= prob) {
      await setConfigFor(roleId, { checkCount: (cfg.checkCount || 0) + 1 });
      results.push({ roleId, skip: 'roll', prob: +prob.toFixed(2) });
      continue;
    }
    // 7.5) 「TA 会主动打电话」（默认开）：打不打、为什么打，按人设性格 + 焦虑值 + 时段来定（本地算，接起来才花 API）
    const callPlan = store.kvGet('soloSet:' + chat.id + ':proactiveCall', 1) ? callChance(await personaFor(roleId), roleId, now, await charHourOf(chat.id, now)) : null;
    if (callPlan && Math.random() < callPlan.p && !document.querySelector('.ios-call, .ic-in')) {
      try {
        const { ringIncoming } = await import('./apps/chat/call-incoming.js?v=20261228174849');
        if (await ringIncoming(chat, { reason: callPlan.reason })) {
          await setConfigFor(roleId, { todayCount: cfg.todayCount + 1, todayDate: todayStr(now), lastProactiveTime: Date.now(),
            lastUserMessageTime: lastUser, checkCount: 0, consecutiveUnanswered: (cfg.consecutiveUnanswered || 0) + 1 });
          results.push({ roleId, fired: true, call: true }); continue;
        }
      } catch (_) {}
    }
    // 8) 触发：生成 → 播放 → 计数 → 概率重置
    const persona = await personaFor(roleId);
    // 生成期间挂忙碌标记：焦虑连发读到就让路（双向互斥）
    store.kvSet('proactiveBusyUntil', Date.now() + 60000);
    const segments = await generate(chat, persona, Math.round(elapsedMin), cfg);
    if (!segments.length) { store.kvSet('proactiveBusyUntil', 0); results.push({ roleId, skip: 'api-empty' }); continue; }
    const consec = (cfg.consecutiveUnanswered || 0) + 1;
    await setConfigFor(roleId, {
      todayCount: cfg.todayCount + 1, todayDate: todayStr(now),
      lastProactiveTime: Date.now(), lastUserMessageTime: lastUser,
      checkCount: 0, consecutiveUnanswered: consec,
    });
    await play(chat.id, segments);
    store.kvSet('proactiveBusyUntil', 0);
    results.push({ roleId, fired: true, prob: +prob.toFixed(2), segments });
  }
  return { results };
}

// ---------- 人设习惯：早安/晚安电话、纪念日（2026-12-26） ----------
// 打不打、几点打、纪念日在不在意，全由 AI 读人设定（persona-rituals.js）；没 API 就没计划 = 不触发。
// 跟「主动发信息总开关」走；每段对话可在聊天设置里单独关（soloSet ritualCall / anniMention，默认开）。
async function annivMessage(chat, persona, events, plan) {
  const cfgApi = await getConfig();
  if (!chatReady(cfgApi)) return [];
  const all = ((await store.getByIndex('messages', 'chatId', chat.id)) || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const history = all.slice(-20).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.content || '') }));
  const name = persona?.name || chat.title || '对方';
  let desc = '';
  try { const { buildPersonaBlock } = await import('./apps/persona.js?v=20261228174849'); desc = buildPersonaBlock(persona).slice(0, 3000); } catch (_) {}
  const care = { high: '很在意，记得清清楚楚', mid: '记得，会自然提起', low: '不太会主动提，可能装作不在意或者别扭地提一句' }[plan?.anniversary?.care || 'mid'];
  let wbText = ''; try { const W = await import('./worldbook-engine.js?v=20261228174849'); wbText = await W.worldTextFor(persona?.id || chat.personaId || '', history.slice(-6).map(m => m.content)); } catch (_) {}
  const system = `${wbText ? wbText + '\n\n' : ''}你是「${name}」，正在一部小手机里和用户私聊。${desc ? '\n角色人设：\n' + desc : ''}\n只输出会发出的消息本身，不要解释、不要引号、不要前缀。可以用 /// 分隔 2-3 条连续短消息。\n\n${CARD_RULE}`;
  const prompt = `今天是：${events.join('、')}。你对纪念日的态度：${care}${plan?.anniversary?.style ? '；你的方式：' + plan.anniversary.style : ''}。
按你的性格主动发消息提起今天（或者别扭地绕着提）。每句 5-30 字，最多 3 句。可以带礼物、红包或转账卡片，但要符合你的性格，不要每次都送。`;
  let raw = '';
  try { raw = await completeChat([...history, { role: 'user', content: prompt }], { system, temperature: 0.9, maxTokens: 220 }); } catch (_) { return []; }
  const clean = String(raw || '').trim().replace(/^["'「]|["'」]$/g, '').trim();
  return splitBubbleLines(clean).slice(0, 4);
}

let ritualBusy = false;
export async function checkRitualsNow({ now = new Date(), force = false } = {}) {
  if (ritualBusy) return { skipped: 'busy' };
  if (!getGlobalEnabled() && !force) return { skipped: 'global-off' };
  ritualBusy = true;
  const results = [];
  try {
    await ensureConfigs();
    const ids = Object.keys(allConfigs()).filter(id => getConfigFor(id).enabled);
    for (const roleId of ids) {
      const chat = await chatForRole(roleId);
      if (!chat) continue;
      if (((store.kvGet('chatPrefs', {}) || {})[chat.id] || {}).offlineMode) continue;   // 线下模式不打叫醒/晚安电话
      const persona = await personaFor(roleId);
      const plan = await Rituals.ritualPlan(roleId, persona);
      if (!plan) { results.push({ roleId, skip: 'no-plan' }); continue; }
      // 早安 / 晚安电话
      if (store.kvGet('soloSet:' + chat.id + ':ritualCall', 1)) {
        const due = Rituals.dueCall(plan, now, await lastUserTime(chat.id, 0));
        if (due && !Rituals.isDone(roleId, due.slot, due.day) && !document.querySelector('.ios-call, .ic-in')) {
          await Rituals.markDone(roleId, due.slot, due.day);
          try {
            const { ringIncoming } = await import('./apps/chat/call-incoming.js?v=20261228174849');
            const ok = await ringIncoming(chat, { reason: due.reason });
            results.push({ roleId, call: due.slot, ok });
            if (ok) continue;
          } catch (_) {}
        }
      }
      // 纪念日：一天一次，用户 8 点后、不在睡眠时段
      const day = todayStr(now);
      if (store.kvGet('soloSet:' + chat.id + ':anniMention', 1) && now.getHours() >= 8 && !isSleepTime(getConfigFor(roleId), now) && !Rituals.isDone(roleId, 'anni', day)) {
        let events = await Rituals.anniversaryToday(roleId, plan, now);
        // 约定到期（记忆里标成约定、日子是今天的）也算今天的大事（2026-12-26）
        try { const E = await import('./memory-engine.js?v=20261228174849'); events = events.concat((await E.openPromises(roleId)).filter(m => E.promiseDays(m) === 0).map(m => '你们约好的事：' + m.content)); } catch (_) {}
        if (events.length && !isAnxietyRunning()) {
          await Rituals.markDone(roleId, 'anni', day);
          store.kvSet('proactiveBusyUntil', Date.now() + 60000);
          const segs = await annivMessage(chat, persona, events, plan);
          if (segs.length) await play(chat.id, segs); else await Rituals.markDone(roleId, 'anni', '');
          store.kvSet('proactiveBusyUntil', 0);
          results.push({ roleId, anni: events, segs });
        }
      }
    }
  } finally { ritualBusy = false; }
  return { results };
}

// TA 自己过日子：跟主动消息共用这个一分钟的钟，睡觉时段不写
function lifeTick() {
  import('./system/hot-topics.js?v=20261228174849').then(H => H.refresh()).catch(() => {});
  import('./system/char-life.js?v=20261228174849').then(L => L.tick({ isSleep: (rid) => isSleepTime(getConfigFor(rid)) })).catch(() => {});
}

// ---------- 启动 ----------
let timer = 0;
export function startProactive() {
  if (timer) return;
  ensureConfigs().catch(() => {});
  timer = setInterval(() => { checkProactiveNow().catch(() => {}); checkRitualsNow().catch(() => {}); lifeTick(); }, CHECK_MS);
  // 页面回到前台时补一次检查（不额外高频轮询）
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { checkProactiveNow().catch(() => {}); checkRitualsNow().catch(() => {}); }
  });
}
export function stopProactive() { clearInterval(timer); timer = 0; }
