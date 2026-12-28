// 精简回复引擎（2026-12-21 重写）
// 目标：① 省 token —— 不再把同一段聊天记录在「短期记忆 / 时间轴 / 插件片段」里重复塞好几遍，
//        不额外调用「语气推导」「心声补提」等第二次 API；
//       ② 上下文分清谁是谁 —— 聊天记录写成带名字的剧本体（「沈砚：…」「小雪：…」），
//        模型不会再把角色自己说过的话当成用户说的（心声串人就是这么来的）。
import * as store from '../../store.js?v=20261228120915';

const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };


// ── 时间线 ───────────────────────────────────────────
// 以前只塞一句「【现在】…」，没说是谁那边的时间，聊天记录也不带时间，
// 角色在国外时 AI 只能自己猜时差（真机：TA 说「我这边五点二十 / 你那快十一点半」，两句都错）。
export const TZ_LIST = [
  ['Asia/Shanghai', '北京 / 上海'], ['Asia/Hong_Kong', '香港'], ['Asia/Taipei', '台北'], ['Asia/Tokyo', '东京'], ['Asia/Seoul', '首尔'],
  ['Asia/Singapore', '新加坡'], ['Asia/Bangkok', '曼谷'], ['Asia/Kolkata', '印度'], ['Asia/Dubai', '迪拜'],
  ['Europe/London', '伦敦'], ['Europe/Paris', '巴黎'], ['Europe/Berlin', '柏林'], ['Europe/Rome', '罗马'], ['Europe/Madrid', '马德里'], ['Europe/Moscow', '莫斯科'],
  ['America/New_York', '纽约'], ['America/Toronto', '多伦多'], ['America/Chicago', '芝加哥'], ['America/Denver', '丹佛'], ['America/Los_Angeles', '洛杉矶'], ['America/Vancouver', '温哥华'],
  ['America/Sao_Paulo', '圣保罗'], ['Australia/Sydney', '悉尼'], ['Australia/Melbourne', '墨尔本'], ['Pacific/Auckland', '奥克兰'],
];
export const tzName = z => (TZ_LIST.find(x => x[0] === z) || [z, z])[1];
function wallMs(tz, t) {
  // 某时区在 t 时刻的「墙上时间」当作 UTC 读出来的毫秒数（用来算时差）
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  const o = {}; for (const x of f.formatToParts(new Date(t))) o[x.type] = x.value;
  return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute);
}
/** 角色时区比用户手机早几小时（正 = TA 那边更晚/更早到明天） */
export function tzOffsetH(tz, t = Date.now()) {
  try { const me = Date.UTC(...(() => { const d = new Date(t); return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]; })());
    return Math.round((wallMs(tz, t) - me) / 360000) / 10; } catch (_) { return 0; }
}
const WK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const pad = n => String(n).padStart(2, '0');
function partOfDay(h) { return h < 5 ? '凌晨' : h < 8 ? '早上' : h < 11 ? '上午' : h < 13 ? '中午' : h < 18 ? '下午' : h < 23 ? '晚上' : '深夜'; }
export function clockIn(tz, t) {
  const d = new Date(tz ? wallMs(tz, t) : t);
  const [mo, da, wd, h, mi] = tz ? [d.getUTCMonth(), d.getUTCDate(), d.getUTCDay(), d.getUTCHours(), d.getUTCMinutes()] : [d.getMonth(), d.getDate(), d.getDay(), d.getHours(), d.getMinutes()];
  return `${mo + 1}月${da}日 ${WK[wd]} ${partOfDay(h)} ${pad(h)}:${pad(mi)}`;
}
// ── 角色时区（2026-12-26）：时区设在单聊设置里（按会话存），这里按「角色」查，群聊 / 主动消息 / 来电 / 慢递都用 ──
let tzIdx = null;   // personaId → chatId（同步缓存，异步刷新）
export async function refreshTzIndex() {
  try {
    const chats = ((await store.getAll('chats')) || []).filter(c => !c.mock && c.personaId).sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
    const m = {}; for (const c of chats) m[c.personaId] = c.id; tzIdx = m;
  } catch (_) { tzIdx = tzIdx || {}; }
  return tzIdx;
}
/** 角色所在时区 { tz, city }，tz 为空 = 和用户同一时区。同步版用缓存（第一次可能还没就绪 → 当同时区） */
export function personaTzSync(pid) {
  if (!tzIdx) refreshTzIndex();
  const cid = tzIdx?.[pid]; if (!cid) return { tz: '', city: '' };
  const all = store.kvGet('chatPrefs', {}) || {}; const p = all[cid] || {};
  return { tz: p.charTz || '', city: p.charCity || '' };
}
export async function personaTz(pid) { await refreshTzIndex(); return personaTzSync(pid); }
/** 角色那边的「本地时间」Date：getHours() 读出来就是 TA 那边几点 */
export function charDate(tz, t = Date.now()) {
  if (!tz) return new Date(t);
  try { return new Date(wallMs(tz, t) + new Date(t).getTimezoneOffset() * 60000); } catch (_) { return new Date(t); }
}
/** 多人版【时间】块（群聊）：用户那边一行，有时区的成员各一行 */
export function buildGroupTimeBlock(userName, members, t = Date.now()) {
  const far = members.filter(m => m.tz && tzOffsetH(m.tz, t) !== 0);
  if (!far.length) return `【时间·以此为准】现在是 ${clockIn('', t)}，群里所有人都在同一个时区。不要随口报别的钟点；记录前面的 [月/日 时:分] 是发送时间。`;
  return [`【时间·以此为准，已经算好，不要自己推算时差】`, `- ${userName}和其余成员那边：${clockIn('', t)}`,
    ...far.map(m => `- ${m.name}在${m.city || tzName(m.tz)}：${clockIn(m.tz, t)}（比${userName}那边${tzOffsetH(m.tz, t) > 0 ? '早' : '晚'} ${Math.abs(tzOffsetH(m.tz, t))} 小时）`),
    `每个人的作息按自己那边的时间来（半夜的人在睡觉或者熬夜）。记录前面的 [月/日 时:分] 是${userName}那边的发送时间。`].join('\n');
}
if (typeof window !== 'undefined') window.addEventListener('chat-message-changed', () => { refreshTzIndex(); });

/** 聊天记录里的时间戳（用户手机时间，短） */
export function stamp(t) { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }

/** 【时间】块：两边各自几点都算好给模型 */
let festMod = null;
import('../../system/persona-rituals.js?v=20261228120915').then(m => { festMod = m; }).catch(() => {});
export function buildTimeBlock(o, t = Date.now()) {
  const base = buildTimeBlock0(o, t);
  let f = [];
  try { f = festMod ? festMod.festivalsToday(new Date(t)).filter(x => !x.startsWith('你')) : []; } catch (_) {}
  return f.length ? base + `\n今天是${f.join('、')}。按你的性格决定要不要提、怎么过（别每句都绕着节日说）。` : base;
}
function buildTimeBlock0({ charName, userName, charTz = '', charCity = '' }, t = Date.now()) {
  const mine = clockIn('', t);
  if (!charTz) {
    return `【时间·以此为准】现在是 ${mine}。你和${userName}在同一个时区，时间一样。不要随口报别的钟点；记录里每条前面的 [月/日 时:分] 是发送时间，按它判断隔了多久、事情先后。`;
  }
  const dh = tzOffsetH(charTz, t);
  const where = charCity || tzName(charTz);
  const diff = dh === 0 ? '和对方没有时差' : `比${userName}那边${dh > 0 ? '早' : '晚'} ${Math.abs(dh)} 小时（${dh > 0 ? '你那边的钟更快' : '你那边的钟更慢'}）`;
  return [
    `【时间·以此为准，已经算好，不要自己推算时差】`,
    `- ${userName}那边：${mine}`,
    `- 你（${charName}）在${where}：${clockIn(charTz, t)}，${diff}`,
    `说到「我这边 / 你那边几点」只能用上面两行，别把两边说反；作息（吃饭、睡觉、上课）按各自的时间来。记录里每条前面的 [月/日 时:分] 是${userName}那边的发送时间，按它判断隔了多久、事情先后。`,
  ].join('\n');
}

/** 一条消息 → 一行剧本 */
function lineOf(m, charName, userName) {
  const who = m.role === 'user' ? userName : charName;
  let t = String(m.content || '');
  if (m.type === 'image') t = '［发了一张图片' + (m.extra?.caption ? '：' + m.extra.caption : '') + '］';
  else if (m.type === 'transfer') t = `［转账 ¥${Number(m.extra?.amount || 0).toFixed(2)}${m.extra?.note ? '，备注：' + m.extra.note : ''}${m.extra?.returned ? '，已被退还' : m.extra?.status === 'received' ? '，已被收下' : '，对方还没收'}］`;
  else if (m.type === 'sticker') t = '［表情包' + (m.extra?.name ? '：' + m.extra.name : '') + '］';
  else if (m.type === 'voice') t = t.startsWith('［语音') ? t : '［语音］' + (m.extra?.text || t);
  else if (m.type === 'music' || m.type === 'location' || m.type === 'familycard') t = String(m.content || '');
  else if (m.type === 'redpacket') t = `［${m.role === 'user' ? '发了' : '发了'}红包 ¥${Number(m.extra?.amount || 0).toFixed(2)}「${m.extra?.greeting || ''}」，${m.extra?.status === 'opened' ? '已被领取' : '还没被领'}］`;
  else if (m.type === 'call' && m.extra?.dir === 'in' && !m.extra?.duration) {
    t = m.extra?.missed ? `［${charName}打来电话，${userName}没接］` : `［${charName}打来电话，被${userName}拒接了］`;
  }
  else if (m.type === 'call') {
    const tr = (m.extra?.transcript || []).slice(-6).map(x => (x.who === 'me' ? userName : charName) + '：' + x.text).join(' / ');
    t = `［打了${m.extra?.kind === 'video' ? '视频' : '语音'}电话 ${String(m.content || '').replace(/^\S+\s*/, '')}${tr ? '，聊到：' + tr : ''}］`;
  }
  if (m.extra?.recalled) {
    const r = m.extra.recalled;
    t = r.seen ? `［撤回了一条消息，但你已经看到过：「${cut(r.text, 60)}」］` : '［撤回了一条消息，你没来得及看到内容］';
  } else if (m.extra?.edited?.seen && m.extra.edited.from) t += `（这条后来改过，你最初看到的是「${cut(m.extra.edited.from, 40)}」）`;
  if (m.extra?.quote?.content) t = `（引用「${cut(m.extra.quote.content, 24)}」）` + t;
  return `${m.createdAt ? '[' + stamp(m.createdAt) + '] ' : ''}${who}：${cut(t, 400)}`;
}


export function gapText(ms) {
  const m = Math.round(ms / 60000);
  if (m < 30) return '';
  if (m < 120) return ` ${m} 分钟`;
  if (m < 48 * 60) return ` ${Math.round(m / 60)} 小时`;
  return ` ${Math.round(m / 1440)} 天`;
}
/** 记录分段：隔了半小时以上插一行「—— 过了 X ——」 */
function withGaps(list, charName, userName) {
  const out = [];
  list.forEach((m, i) => {
    const p = list[i - 1];
    if (p?.createdAt && m.createdAt) { const g = gapText(m.createdAt - p.createdAt); if (g) out.push(`—— 过了${g} ——`); }
    out.push(lineOf(m, charName, userName));
  });
  return out.join('\n');
}

/**
 * 组装请求消息：前面的记录一段剧本体 + 最后一段「对方刚发来的」。
 * @returns {Array<{role,content}>}
 */
// 省钱又不降质：
// 1) 记录窗口的起点按 10 条一档对齐（实际带 ctxN ~ ctxN+9 条），连续几轮的前缀一字不差 → API 前缀缓存命中，输入按缓存价算；
// 2) 每轮都会变的东西（记忆、状态、时间）不放 system，放到最后一条 user 里（dyn），不打断前缀。
export function buildLeanMessages(msgs, { charName, userName, ctxN = 20, dyn = '', chunk = 10 }) {
  const all = msgs.filter(m => m.role === 'user' || m.role === 'assistant').filter(m => m.type !== 'narration');
  const start = all.length <= ctxN ? 0 : Math.floor((all.length - ctxN) / chunk) * chunk;
  const list = all.slice(start);
  // 末尾连续的 user 消息 = 这一轮要回的内容
  let k = list.length;
  while (k > 0 && list[k - 1].role === 'user') k--;
  const before = list.slice(0, k), pending = list.slice(k);
  const out = [];
  if (before.length) {
    out.push({ role: 'user', content: `【之前的聊天记录】（「${charName}」= 你自己；「${userName}」= 对方）\n` + withGaps(before, charName, userName) });
    out.push({ role: 'assistant', content: '（记住了，谁说的哪句我分得清。）' });
  }
  const lastBefore = before[before.length - 1];
  const gapNote = pending.length && lastBefore?.createdAt && pending[0].createdAt ? gapText(pending[0].createdAt - lastBefore.createdAt) : '';
  const now = pending.length ? (gapNote ? `（距上一条已经过了${gapNote}）\n` : '') + pending.map(m => lineOf(m, charName, userName)).join('\n') : `（${userName}没有新消息，你可以自然地接着说。）`;
  out.push({ role: 'user', content: (dyn ? dyn + '\n\n' : '') + `【${userName}刚发来】\n${now}\n\n请以「${charName}」的身份回复，按格式输出 JSON。` });
  return out;
}

/** 输出格式 + 身份规则（短） */
export function leanRule(charName, userName, maxSeg = 0, { offline = false } = {}) {
  return [
    '【输出格式·最高优先级】只输出一个严格 JSON，不要代码块：{"thought":"…","messages":["…","…"]}',
    offline
      // 2026-12-28 用户：线下模式的动作、神态描写去哪了 → 以前这条格式规则写死「不写动作描写」，压过了线下提示词
      ? '- messages：【线下见面】你们此刻面对面。每条是一小段：先用（）写你的动作、神态、语气或周围的细节，再接你说的话，例如「（低头笑了一下，把外套披到你肩上）冷不冷？」；也可以只有动作。拆成 1–4 段，描写要具体有画面，不替对方说话或做动作。每次回复至少有一段带（动作/神态/场景）；就算前面的聊天记录都是纯文字、或别处写了「不写动作描写/只说话」，线下模式下都以这条为准。' + (maxSeg > 0 ? `最多 ${maxSeg} 段。` : '')
      : '- messages：你真正发出去的聊天消息，按真人聊天节奏拆成 1–5 条短气泡，一条一句话；不写旁白、动作描写、括号心理。' + (maxSeg > 0 ? `最多 ${maxSeg} 条。` : ''),
    '- thought：这一刻没说出口的内心想法，一两句，第一人称，必须写。',
    `【谁是谁】你是「${charName}」，自称「我」；对方是「${userName}」，心声里用「她」或「他」称呼对方。记录里「${charName}：」开头的句子是你自己说的，绝不能在心声里写成「她说…」；只有「${userName}：」开头的才是对方说的。`,
  ].join('\n');
}

/** 精简版记忆：只取已有的注入文本，限长 */
export async function leanMemory(pid, query = '', maxChars = 1200) {
  // 每次按「这个角色 + 这轮话题」现算：不用全局快照（快照可能是别的角色的记忆）
  let t = '';
  try { t = (await window.pbSystem?.memory?.formatInjection?.(pid, query, { maxChars })) || ''; } catch (_) {}
  return t ? cut(t, maxChars) : '';
}

/** 对方（用户）显示名：面具 > 名片 > 「她」 */
export async function userDisplayName() {
  try {
    const nc = store.kvGet('namecard', null);
    if (nc?.name) return String(nc.name).slice(0, 12);
  } catch (_) {}
  return '她';
}
