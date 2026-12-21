// 角色状态面板：AI 每轮回复末尾额外输出 <状态>...</状态> 块，前端解析剥离、
// 存 IndexedDB（每角色独立），并渲染成对话流里可折叠的「TA的内心」卡。
// 纯 JS + 复用设置页「模型接口」里用户自填的 API，本地运行，不连酒馆。
import * as store from './store.js?v=20261221131500';
import { parsePanelBlock, similarMonologue, panelDetail, fallbackPanel } from './state-round.js?v=20261221131500';

const SETTINGS_KEY = 'statePanelSettings';
const STORE = 'characterStates'; // DB 对象仓库：{ roleId, ...state }

export const DEFAULT_SETTINGS = {
  enabled: true,          // 状态面板总开关（控制是否要求 AI 输出状态块）
  defaultOpen: true,      // 默认展开（false=折叠成标题+好感度+最近变动）
  showValues: true,       // 显示具体数值（false=只显示情绪和独白）
};
const VIS_KEY = 'statePanelVisibility'; // { [roleId]: boolean } 每角色独立显隐

// ---------- 重新开始新生成（导入旧存档后） ----------
// 旧备份里没有 characterStates 表，导入新小手机后状态全空，点头像只弹「还没有状态记录」。
// 用户口径：别等旧数据，直接重新开始新生成 —— 给导入进来的每个角色写一份干净起点，
// 并在下一轮请求里附一句「按当前对话给全新状态」，让 AI 的 <状态> 块覆盖这份种子。
const RESEED_KEY = 'stateReseedPending';
// 初始值按「隐藏后台任务」规则：好感30 / 焦虑10 / 占有10 / 性欲15
export const SEED_STATE = {
  affection: 30, anxiety: 10, desire: 15, possession: 10,
  surfaceEmotion: '平静', deepEmotion: '观望', currentEmotion: '平静',
  monologue: '刚重新开始，等你先说点什么。', changeNote: '',
  lastDelta: '+0', desireTier: '迟钝',
};

/** 覆盖式写一份全新种子状态（不 merge 旧值），并标注重开轮次。 */
export async function resetState(roleId) {
  if (!roleId) return null;
  const next = {
    ...SEED_STATE, roleId, personaId: roleId,
    reseeded: true, updatedAt: new Date().toISOString(),
  };
  await store.put(STORE, next);
  bumpAnxiety(roleId, next.anxiety);
  window.dispatchEvent(new CustomEvent('character-state-changed', { detail: { roleId, state: next } }));
  return next;
}

/** 任何路径下都保证角色有一条状态：没有就现场起一份种子。 */
export async function ensureState(roleId) {
  return (await getState(roleId)) || resetState(roleId);
}

/** 导入旧存档后：按备份里的人设 / 会话重新播种全部角色，清掉旧焦虑快照。 */
export async function reseedFromImport(data) {
  const d = data || {};
  const ids = new Set();
  for (const p of (Array.isArray(d.personas) ? d.personas : [])) if (p?.id) ids.add(p.id);
  for (const c of (Array.isArray(d.chats) ? d.chats : [])) {
    if (c?.personaId) ids.add(c.personaId);
    else if (c?.id) ids.add(c.id);   // 老会话没有 personaId，按 chatId 起一份
  }
  // 本地若残留旧状态，也一并重置为新起点
  for (const s of await allStates()) if (s?.roleId) ids.add(s.roleId);
  // 先清旧焦虑快照（旧备份的 kv 可能带过来），再逐个播种，播种时会重新写回
  store.kvSet(ANX_KEY, {});
  const out = [];
  for (const id of ids) out.push(await resetState(id));
  const pending = {};
  for (const id of ids) pending[id] = true;
  store.kvSet(RESEED_KEY, pending);
  window.dispatchEvent(new CustomEvent('pb:states-reseeded', { detail: { count: out.length } }));
  return out;
}

// 启动时注册给 store.js 的导入钩子（避免 store ↔ character-state 静态/动态 import 成环，
// 单文件版按拓扑序内联模块时也不会残留占位符）
if (typeof window !== 'undefined') window.__pbReseedStates = reseedFromImport;

/** 下一轮请求消费一次「重新开始」标记：返回要追加的状态规则，没有则空串。 */
export function consumeReseedRule(roleId) {
  const map = store.kvGet(RESEED_KEY, {}) || {};
  if (!roleId || !map[roleId]) return '';
  delete map[roleId];
  store.kvSet(RESEED_KEY, map);
  return '【状态重新开始】这是导入旧存档后的重新生成，不要沿用任何历史数值；请只根据当前这段对话，给出全新的 8 行状态块，下一轮起在此基础上继续增减。';
}

// ---------- 世界书指令（只注入本次请求，不写入用户的世界书数据） ----------
// 与 Mio 的严格 JSON 共存：状态块在 JSON 之外、整段回复的最末尾另起一段输出。
export const STATE_RULE = `【角色状态块：输出格式补充】在上面要求的严格 JSON 之后，另起一行输出一个 <状态>...</状态> 块（它不属于 JSON，不要写进 messages，也不要用代码块包裹），格式必须是：
<状态>
好感度: 0-100 的整数
焦虑值: 0-100 的整数
性欲值: 0-100 的整数
占有欲: 0-100 的整数
表层情绪: 角色表现出来给外人看的情绪，两三个词、顿号分隔
深层情绪: 角色内心真正的情绪（可能和表层不同），两三个词、顿号分隔
内心独白: 角色此刻心里想的话，20-60字
最近变动: 好感度相比上一轮的变化，格式为 +XX 或 -XX
</状态>

数值增减参考：
好感度——日常闲聊 +2~+5；用户主动关心/体贴 +5~+10；用户分享秘密/脆弱面 +8~+15；用户冷落/敷衍 -3~-8；用户冒犯/伤害 -10~-20；用户吃醋/占有 +3~+8（因角色而异）；长时间不互动每天 -2~-5 被动衰减。
焦虑值——用户长时间不回复 +10~+20；用户语气冷淡 +5~+15；用户提到其他人 +5~+10；用户主动关心 -10~-20；角色刚回复完用户秒回 -5~-10。
性欲值——暧昧对话 +5~+15；用户主动撩 +10~+20；亲密场景 +15~+30；普通日常 +0~+3；用户明确拒绝/划清界限 -10~-20。
每次都要给全 8 行，字段名与冒号保持完全一致，数值必须是 0-100 的整数，最近变动必须带正负号。`;

// ---------- 设置 ----------
export function getSettings() { return { ...DEFAULT_SETTINGS, ...(store.kvGet(SETTINGS_KEY, {}) || {}) }; }
export const setSettings = (patch) => store.kvSet(SETTINGS_KEY, { ...getSettings(), ...patch });
export const isPanelOn = () => !!getSettings().enabled;

// ---------- 解析 ----------
const clamp100 = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
/** 从原始文本里剥掉 <状态>...</状态>，返回剩余文本与状态块正文。 */
export function extractState(raw) {
  let src = String(raw || '');
  // 外壳容错：<状态>/<状态面板>、全角尖括号 ＜＞、【状态】、以及被 ``` 包住的情况。
  src = src.replace(/＜/g, '<').replace(/＞/g, '>')
    .replace(/\[\s*状态(?:面板)?\s*\]/g, '<状态>').replace(/\[\s*\/\s*状态(?:面板)?\s*\]/g, '</状态>')
    .replace(/```(?:json)?\s*/gi, '');
  const re = /<状态(?:面板)?\s*>([\s\S]*?)<\/\s*状态(?:面板)?\s*>/g;
  let block = '';
  const text = src.replace(re, (_, b) => { block = block || String(b || '').trim(); return ''; })
    // 漏写闭合标签：取到下一个 --- 或结尾，且不超过 600 字，避免吞掉聊天正文
    .replace(/<状态(?:面板)?\s*>([\s\S]{0,600}?)(?=\n---|\n\s*$|$)/, (full, b) => {
      if (block) return full;
      const v = String(b || '').trim();
      if (!/好感度\s*[:：]/.test(v)) return full;
      block = v; return '';
    }).trim();
  return { text, block };
}
function field(block, names) {
  for (const n of names) {
    const m = block.match(new RegExp('(?:^|\\n)\\s*' + n + '\\s*[:：]\\s*([^\\n]*)', 'i'));
    if (m) return String(m[1] || '').trim();
  }
  return '';
}
/** 解析状态块 → characterState（字段与需求一致）。 */
export function parseStateBlock(block, roleId = '', prev = null) {
  if (!block) return null;
  // 新格式（每轮状态面板：XX/100（+X）、当前情绪、内心独白「」、最近变动一句话）
  if (/(?:当前情绪|内心独白)\s*[:：]/.test(block) && /\/\s*100/.test(block)) {
    const p = parsePanelBlock(block, prev);
    return p ? { ...p, roleId, updatedAt: new Date().toISOString() } : null;
  }
  const num = (names, fallback) => { const v = field(block, names).match(/-?\d+/); return v ? clamp100(v[0]) : (prev?.[fallback] ?? 0); };
  const delta = field(block, ['最近变动', 'delta']).match(/^[+-]\s*\d+/);
  return {
    roleId,
    affection: num(['好感度', 'affection'], 'affection'),
    anxiety: num(['焦虑值', 'anxiety'], 'anxiety'),
    desire: num(['性欲值', 'desire'], 'desire'),
    possession: num(['占有欲', 'possession'], 'possession'),
    surfaceEmotion: field(block, ['表层情绪', 'surface']) || prev?.surfaceEmotion || '',
    deepEmotion: field(block, ['深层情绪', 'deep']) || prev?.deepEmotion || '',
    monologue: field(block, ['内心独白', 'monologue']) || prev?.monologue || '',
    lastDelta: delta ? delta[0].replace(/\s/g, '') : (prev?.lastDelta || '+0'),
    updatedAt: new Date().toISOString(),
  };
}

// ---------- 存储（IndexedDB characterStates 仓库，每角色一条） ----------
export async function getState(roleId) {
  if (!roleId) return null;
  try {
    const direct = await store.get(STORE, roleId);
    if (direct) return direct;
  } catch (_) {}
  // 兼容老数据 / 导入备份：key 可能存的是 chatId 或人设 id，两种都认
  try {
    const all = await allStates();
    return all.find(x => x && (x.roleId === roleId || x.chatId === roleId || x.personaId === roleId)) || null;
  } catch (_) { return null; }
}
export async function saveState(roleId, patch) {
  const prev = await getState(roleId);
  const next = { ...(prev || {}), ...patch, roleId, personaId: (prev?.personaId || patch?.personaId || roleId) };
  await store.put(STORE, next);
  bumpAnxiety(roleId, next.anxiety || 0);
  // 每轮状态更新后通知面板实时刷新（此前被测试桩误删，导致心声/数值不随对话更新）
  window.dispatchEvent(new CustomEvent('character-state-changed', { detail: { roleId, state: next } }));
  return next;
}
export async function allStates() { try { return await store.getAll(STORE); } catch (_) { return []; } }

// ---------- 每角色独立显隐 ----------
export function isRoleVisible(roleId) {
  const map = store.kvGet(VIS_KEY, {}) || {};
  return roleId in map ? !!map[roleId] : true;
}
export function setRoleVisible(roleId, v) {
  const map = store.kvGet(VIS_KEY, {}) || {};
  map[roleId] = !!v;
  store.kvSet(VIS_KEY, map);
}

// ---------- 被动衰减：长时间不互动，每天 -2~-5 ----------
/** 按每个角色上次 updatedAt 计算天数，扣好感度并写回；返回被衰减的状态数组。 */
export async function decayStates(perDay = 3) {
  const all = await allStates();
  const out = [];
  for (const s of all) {
    if (!s || !s.updatedAt) continue;
    const days = Math.floor((Date.now() - new Date(s.updatedAt).getTime()) / 864e5);
    if (days < 1) continue;
    const drop = Math.min(20, Math.max(2, days * perDay));
    const next = await saveState(s.roleId, {
      ...s, affection: clamp100((Number(s.affection) || 0) - drop), updatedAt: new Date().toISOString(),
    });
    out.push(next);
  }
  return out;
}

/** 从一轮回复的原始文本里解析并落库；返回 state 或 null。 */
export async function consumeReply(raw, roleId, userText = '') {
  const { text, block } = extractState(raw);
  if (!block) {
    // 模型漏掉 <状态> 块（严格 JSON 规则压过后台任务时常见）：按数值规则本地推算一轮，
    // 避免面板永远停在初始种子、数值与独白都不动。标 fallback，不抢 AI 真写的结果。
    try {
      const prev = await getState(roleId);
      const patch = fallbackPanel(prev, userText);
      if (patch) return { text, state: await saveState(roleId, patch), fallback: true };
    } catch (_) {}
    return { text, state: null };
  }
  const prev = await getState(roleId);
  const parsed = parseStateBlock(block, roleId, prev);
  if (!parsed) return { text, state: null };
  // 关键约束 5：连续两轮独白不能是相似句式。撞了就走轻量补提回一条，失败静默保留原句。
  const repeated = !!(prev?.monologue && parsed.monologue && similarMonologue(parsed.monologue, prev.monologue));
  if (repeated) parsed.monologueRepeated = true;
  const state = await saveState(roleId, parsed);
  if (repeated && window.__pbInner?.repairInnerVoice) {
    window.__pbInner.repairInnerVoice({ raw: block, visibleText: '', signal: null })
      .then(async v => {
        // 只收一句真正的第一人称独白；补提偶尔会把整段回复/状态块回吐，一律丢弃（宁缺毋滥）
        const t = String(v || '').trim();
        if (!t || t.length > 40 || /[{}]|<状态|\[状态栏\]|\[内心\]|"thought"|"messages"|数值|系统|作为AI/.test(t)) return;
        if (similarMonologue(t, prev.monologue)) return;
        await saveState(roleId, { monologue: t, monologueRepeated: false });
      }).catch(() => {});
  }
  return { text, state };
}

// ---------- 与已有功能的配合 ----------
/** 焦虑值 >= 40 时主动发信息概率翻倍；>= 60 时焦虑连发触发概率翻倍。 */
export function anxietyBoost(roleId) {
  const a = Number(getCachedAnxiety(roleId));
  return { proactiveMultiplier: a >= 40 ? 2 : 1, anxietyMultiplier: a >= 60 ? 2 : 1 };
}
// 同步读缓存：IndexedDB 是异步的，概率计算需要同步取焦虑值。
// kvSet/kvGet 走 localStorage 双写，跨模块实例也能共享这份快照。
const ANX_KEY = 'stateAnxietyMap';
const anxietyCache = {};
function bumpAnxiety(roleId, v) {
  anxietyCache[roleId] = v;
  const map = store.kvGet(ANX_KEY, {}) || {};
  map[roleId] = v;
  store.kvSet(ANX_KEY, map);
}
export function primeAnxiety(states) { (states || []).forEach(s => { if (s?.roleId) bumpAnxiety(s.roleId, s.anxiety || 0); }); }
export const cacheAnxiety = bumpAnxiety;
const getCachedAnxiety = (roleId) => (store.kvGet(ANX_KEY, {}) || {})[roleId] ?? anxietyCache[roleId] ?? 0;
window.addEventListener('character-state-changed', (e) => {
  const d = e.detail;
  if (d?.roleId) bumpAnxiety(d.roleId, d.state?.anxiety || 0);
});

function escapeText(v) {
  const d = document.createElement('span');
  d.textContent = String(v || '—');
  return d.innerHTML;
}

// ---- 本轮状态 · 点击可查看 ----
// 数值/心声已经常驻在面板里，这里再给一个可点的详情：当前情绪、最近变动原因、性欲档位与增减。
let roundOpen = false;
function roundDetailHtml(st, thought = '') {
  const d = panelDetail(st);
  const fmt = (v) => (v >= 0 ? '+' : '') + v;
  return `<div class="sp-round__inner">
    <div class="sr-row"><span>当前情绪</span><b>${escapeText(d.emotion || '—')}</b></div>
    <div class="sr-row"><span>最近心声</span><b>${escapeText(thought || '—')}</b></div>
    <div class="sr-row"><span>最近变动</span><b>${escapeText(d.changeNote || fmt(Number(String(d.lastDelta).replace('+', '')) || 0))}</b></div>
    <div class="sr-row"><span>好感增减</span><b>${escapeText(d.lastDelta)}</b></div>
    <div class="sr-tier"><span class="sr-tier__tag">性欲档位 · ${escapeText(d.tier.label)}</span>
      <p>${escapeText(d.tier.effective)}</p></div>
    <div class="sr-vals">${d.values.map(([n, v]) => `<span>${n} <b>${v}</b></span>`).join('')}</div>
  </div>`;
}
function roundBlockHtml(st, thought = '') {
  return `<div class="sp-round${roundOpen ? ' is-open' : ''}">
    <button class="sp-round__btn" data-sp-round>本轮状态 · 点击可查看 <span>›</span></button>
    <div class="sp-round__body" data-sp-round-body>${roundOpen ? roundDetailHtml(st, thought) : ''}</div>
  </div>`;
}
function bindRoundToggle(wrap, st, thought = '') {
  const btn = wrap.querySelector('[data-sp-round]');
  if (!btn) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    roundOpen = !roundOpen;
    const box = wrap.querySelector('.sp-round');
    box?.classList.toggle('is-open', roundOpen);
    const body = wrap.querySelector('[data-sp-round-body]');
    if (body) body.innerHTML = roundOpen ? roundDetailHtml(st, thought) : '';
    // 面板本身是可滚动卡片，展开后直接滚到详情，避免内容卡在视口下面看不见
    if (roundOpen) {
      const card = wrap.querySelector('.sp-card');
      if (card) requestAnimationFrame(() => { card.scrollTop = card.scrollHeight; });
    }
  });
}

/** 头像点击：按「心声状态栏」CSS 渲染完整状态面板浮层。 */
export function renderStatePanel(state, opts = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'state-panel';
  const v = (n) => Math.max(0, Math.min(100, Number(n) || 0));
  const meter = (name, shape, val) => `
    <div class="meter ${val >= 60 ? 'is-high' : ''}" style="--v:${v(val)}">
      <div class="meter__row">
        <span class="meter__name meter__name--${shape}">${name}</span>
        <span class="meter__val">${v(val)}<em>/100</em></span>
      </div>
      <div class="bar"><i class="bar__fill"></i></div>
    </div>`;
  const tags = (txt, deep) => String(txt || '').split(/[、,，\s]+/).filter(Boolean)
    .map((t, i) => `<span class="tag${deep && i < 2 ? ' tag--deep' : ''}">${escapeText(t)}</span>`).join('') || '<span class="tag">—</span>';
  const showValues = opts.showValues !== false;
  const collapsed = !!opts.collapsed;
  const st = state || {};
  wrap.innerHTML = `
    <div class="state-panel__mask"></div>
    <section class="sp-card${collapsed ? ' is-collapsed' : ''}" style="--v:${v(st.affection)}">
      <header class="head">
        <div class="head__text"><h1>心声状态栏</h1><p>INNER STATE</p></div>
        ${showValues ? `<div class="ring" role="img" aria-label="好感度 ${v(st.affection)}"><b>${v(st.affection)}</b></div>`
          : `<div class="ring" role="img" aria-label="好感度 ${v(st.affection)}"><b>—</b></div>`}
      </header>
      ${collapsed ? `<div class="sp-brief">好感度 ${v(st.affection)} · 最近变动 ${escapeText(st.lastDelta || '+0')}</div>` : ''}
      ${showValues ? `<div class="meters">
        ${meter('好感度', 'dot', st.affection)}
        ${meter('焦虑值', 'diamond', st.anxiety)}
        ${meter('性欲值', 'ring', st.desire)}
        ${meter('占有欲', 'square', st.possession)}
      </div>` : ''}
      <div class="moods">
        <div class="mood"><span class="mood__label">表层情绪</span><div class="tags">${tags(st.surfaceEmotion, false)}</div></div>
        <div class="mood"><span class="mood__label">深层情绪</span><div class="tags">${tags(st.deepEmotion, true)}</div></div>
      </div>
      <div class="inner"><span class="inner__label">内心独白</span><p>${escapeText(st.monologue)}</p></div>
      ${opts.thought ? `<div class="inner"><span class="inner__label">最近心声</span><p>${escapeText(opts.thought)}</p></div>` : ''}
      ${roundBlockHtml(st, opts.thought || '')}
      <div class="state-panel__foot">最近变动 ${escapeText(st.lastDelta)} · 点击空白处关闭</div>
    </section>`;
  bindRoundToggle(wrap, st, opts.thought || '');
  // 状态区 custom 档：把渲染 HTML 沙盒 iframe 追加进面板（不改已有结构）
  try { window.pbStatusSandbox?.mountPanelSandbox?.(wrap.querySelector('.sp-card'), { sessionId: opts.chatId || '', roleId: st.roleId || '' }); } catch (_) {}
  const close = () => wrap.remove();
  // 折叠/展开：只影响本浮层，不写设置；默认展开时外观与原来完全一致
  if (collapsed) {
    const card = wrap.querySelector('.sp-card');
    card.classList.add('is-collapsible');
    card.querySelector('.head').addEventListener('click', () => card.classList.toggle('is-collapsed'));
  }
  wrap.querySelector('.state-panel__mask').addEventListener('click', close);
  wrap.querySelector('.sp-card').addEventListener('click', (e) => { if (e.target === wrap.querySelector('.sp-card')) close(); });

  // ---- 实时刷新：面板开着时每来一条 AI 消息 / 状态更新，都重绘数值、情绪、独白与最近心声 ----
  // 修复「心声没有每条都刷新」：面板原本是一次性快照，主动来信/分段回复/焦虑连发时停在旧内容。
  if (opts.chatId) {
    const chatId = opts.chatId;
    const roleId = st.roleId || opts.roleId || '';
    let timer = 0;
    const refresh = async () => {
      if (!wrap.isConnected) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const nextState = await getState(roleId);
          let nextThought = '';
          const recs = await store.getByIndex('messages', 'chatId', chatId);
          const last = recs.filter(m => m && m.extra && m.extra.thought)
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
          nextThought = last?.extra?.thought || '';
          // 「最近心声」只认 AI 真正写进 JSON thought 的内心想法（已落进 message.extra）。
          // 绝不拿台词（message.content）当心声——之前把台词复读成"最近心声"是错的。
          // 状态块的「内心独白」另有单独一行展示，这里不重复取它。没有 thought 就留空。
          if (nextState || nextThought) replaceBody(nextState || st, nextThought, showValues, collapsed);
        } catch (_) {}
      }, 90);
    };
    const events = ['chat-message-changed', 'proactive-bubble', 'anxiety-message', 'character-state-changed'];
    const listeners = events.map(ev => {
      const fn = (e) => { if (!e?.detail || !e.detail.chatId || e.detail.chatId === chatId || ev === 'character-state-changed') refresh(); };
      window.addEventListener(ev, fn);
      return [ev, fn];
    });
    const origClose = close;
    // 关闭时移除监听（复用 wrap.remove 的场景）
    const detach = () => { clearTimeout(timer); listeners.forEach(([ev, fn]) => window.removeEventListener(ev, fn)); };
    wrap.addEventListener('__destroy', detach);
    // 覆盖关闭：同时移除监听
    wrap.querySelector('.state-panel__mask').addEventListener('click', detach);
    wrap.querySelector('.sp-card').addEventListener('click', (e) => { if (e.target === wrap.querySelector('.sp-card')) detach(); });
  }
  return wrap;
}

// 替换面板内容（保留外层与关闭事件），用于实时刷新
function replaceBody(st, thought, showValues, collapsed) {
  // 通过全局记录当前面板节点，直接重建 body 内容
  const wrap = document.querySelector('.state-panel');
  if (!wrap) return;
  const v = (n) => Math.max(0, Math.min(100, Number(n) || 0));
  const meter = (name, shape, val) => `
    <div class="meter ${val >= 60 ? 'is-high' : ''}" style="--v:${v(val)}">
      <div class="meter__row"><span class="meter__name meter__name--${shape}">${name}</span>
        <span class="meter__val">${v(val)}<em>/100</em></span></div>
      <div class="bar"><i class="bar__fill"></i></div>
    </div>`;
  const tags = (txt, deep) => String(txt || '').split(/[、,，\s]+/).filter(Boolean)
    .map((t, i) => `<span class="tag${deep && i < 2 ? ' tag--deep' : ''}">${escapeText(t)}</span>`).join('') || '<span class="tag">—</span>';
  const card = wrap.querySelector('.sp-card');
  if (!card) return;
  card.style.setProperty('--v', v(st.affection));
  card.innerHTML = `
    <header class="head">
      <div class="head__text"><h1>心声状态栏</h1><p>INNER STATE</p></div>
      ${showValues ? `<div class="ring" role="img" aria-label="好感度 ${v(st.affection)}"><b>${v(st.affection)}</b></div>`
        : `<div class="ring" role="img" aria-label="好感度 ${v(st.affection)}"><b>—</b></div>`}
    </header>
    ${collapsed ? `<div class="sp-brief">好感度 ${v(st.affection)} · 最近变动 ${escapeText(st.lastDelta || '+0')}</div>` : ''}
    ${showValues ? `<div class="meters">
      ${meter('好感度', 'dot', st.affection)}${meter('焦虑值', 'diamond', st.anxiety)}
      ${meter('性欲值', 'ring', st.desire)}${meter('占有欲', 'square', st.possession)}
    </div>` : ''}
    <div class="moods">
      <div class="mood"><span class="mood__label">表层情绪</span><div class="tags">${tags(st.surfaceEmotion, false)}</div></div>
      <div class="mood"><span class="mood__label">深层情绪</span><div class="tags">${tags(st.deepEmotion, true)}</div></div>
    </div>
    <div class="inner"><span class="inner__label">内心独白</span><p>${escapeText(st.monologue)}</p></div>
    ${thought ? `<div class="inner"><span class="inner__label">最近心声</span><p>${escapeText(thought)}</p></div>` : ''}
    ${roundBlockHtml(st, thought)}
    <div class="state-panel__foot">最近变动 ${escapeText(st.lastDelta)} · 点击空白处关闭</div>`;
  bindRoundToggle(wrap, st, thought);
  // custom 档：每次面板实时刷新后把沙盒渲染块挂回，等于状态区折叠区由 iframe 真接管
  try {
    const c = window.pbLive?.getContext?.() || {};
    window.pbStatusSandbox?.mountPanelSandbox?.(wrap, { sessionId: c.sessionId || '', roleId: c.roleId || '' });
  } catch (_) {}
}
