// 慢递信引擎（2026-12-26，小雪选的点子）：写给 TA 的信隔一段时间才送到，TA 读完写回信，回信也要在路上走一阵。
// 数据：kv 'letters' = [{ id, roleId, roleName, from:'me'|'ta', title, body, sign, ps, sentAt, deliverAt, status, read, replyTo, replyId, proactive }]
// status：me → 'transit' 在路上 / 'delivered' 已送到 TA 手里 / 'replied' TA 已回信
//         ta → 'transit' 回信在路上 / 'arrived' 已到你的信箱
// 规则：没配接口就不编回信，信停在「已送达」，接口好了之后下一次检查会补写。
import * as store from '../store.js?v=20261226135000';

const KEY = 'letters';
const CFG = 'letterPrefs';
const TICK = 60 * 1000;
const H = 3600 * 1000, D = 24 * H;
let timer = 0, busy = false;

export const DURATIONS = [['1 小时', H], ['半天', 12 * H], ['1 天', D], ['3 天', 3 * D], ['7 天', 7 * D]];

export const list = () => (store.kvGet(KEY, []) || []).slice();
const save = (arr) => { store.kvSet(KEY, arr); window.dispatchEvent(new CustomEvent('letters-changed')); };
export function prefs() { return { proactive: true, ...(store.kvGet(CFG, {}) || {}) }; }
export const setPrefs = (p) => store.kvSet(CFG, { ...prefs(), ...p });
const uid = () => 'lt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function patch(id, p) {
  const arr = list(); const i = arr.findIndex(x => x.id === id); if (i < 0) return null;
  arr[i] = { ...arr[i], ...p }; save(arr); return arr[i];
}
export function remove(id) { save(list().filter(x => x.id !== id)); }

export function send({ roleId, roleName, title = '', body, sign = '', duration, replyTo = '' }) {
  const t = Date.now();
  const rec = { id: uid(), roleId, roleName, from: 'me', title: String(title).slice(0, 24), body, sign, sentAt: t, deliverAt: t + duration,
    duration, status: 'transit', read: true, replyTo };
  const arr = list(); arr.push(rec);
  if (replyTo) { const j = arr.findIndex(x => x.id === replyTo); if (j >= 0) arr[j] = { ...arr[j], answered: rec.id }; }
  save(arr); setTimeout(() => check().catch(() => {}), 500);
  return rec;
}

export const unreadCount = () => list().filter(x => x.from === 'ta' && x.status === 'arrived' && !x.read).length;

// 回信在路上要多久：跟你寄来的时长差不多（1 小时到 3 天之间），带点随机
function replyDelay(dur) {
  const base = Math.min(3 * D, Math.max(H, dur || D));
  return Math.round(base * (0.6 + Math.random() * 0.5));
}
const fmt = (t) => new Date(t).toLocaleString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export function spanText(ms) {
  if (ms >= D) { const d = Math.floor(ms / D), h = Math.floor((ms % D) / H); return h ? `${d} 天 ${h} 小时` : `${d} 天`; }
  if (ms >= H) { const h = Math.floor(ms / H), m = Math.floor((ms % H) / 60000); return m ? `${h} 小时 ${m} 分` : `${h} 小时`; }
  return `${Math.max(1, Math.round(ms / 60000))} 分钟`;
}

function parse(raw) {
  const t = String(raw || '').replace(/^```[a-z]*\s*|\s*```$/gi, '').trim();
  try { const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); if (j && j.body) return j; } catch (_) {}
  return null;
}

async function apiReady() {
  try { const { chatReady, getConfig } = await import('../api.js?v=20261226135000'); return chatReady(await getConfig()); } catch (_) { return false; }
}

async function timeBlockFor(roleId, name, who) {
  try {
    const RL = await import('../apps/chat/reply-lean.js?v=20261226135000');
    const z = await RL.personaTz(roleId);
    return RL.buildTimeBlock({ charName: name || 'TA', userName: who, charTz: z.tz, charCity: z.city }) + '\n';
  } catch (_) { return ''; }
}
async function writeReply(letter) {
  const { generateForApp } = await import('./app-engine.js?v=20261226135000');
  const me = store.kvGet('namecard', {}) || {};
  const who = me.name || '你';
  const thread = list().filter(x => x.roleId === letter.roleId && x.id !== letter.id).sort((a, b) => a.sentAt - b.sentAt).slice(-4)
    .map(x => `${x.from === 'me' ? who : '你'}（${fmt(x.sentAt)}）：${String(x.body).slice(0, 160)}`).join('\n');
  const tb = await timeBlockFor(letter.roleId, letter.roleName, who);
  const system = tb + `这是一个「慢递信」功能：信要在路上走一段时间才会送到。你刚收到 ${who} 寄给你的一封信。
信是 ${fmt(letter.sentAt)} 寄出的，路上走了 ${spanText(letter.deliverAt - letter.sentAt)}，${fmt(letter.deliverAt)} 送到你手上。
请用手写信的样子回一封信：有称呼、有落款，150 到 400 字。用你自己的口吻和说话习惯，具体回应信里写的事和情绪，可以讲讲你这几天在做什么、想到了什么。
不要写成聊天消息，不要用括号写动作，不要用表情符号。
${thread ? '你们之前的信（节选）：\n' + thread + '\n' : ''}只输出 JSON：{"title":"信封上写的一句话，12 字以内","body":"正文，可以分段","sign":"落款","ps":"附言，可以留空"}`;
  const userText = `${who} 的来信：\n${letter.title ? '《' + letter.title + '》\n' : ''}${letter.body}\n${letter.sign ? '—— ' + letter.sign : ''}`;
  const r = await generateForApp({ system, userText, roleId: letter.roleId, expect: 'text' });
  return parse(r.raw);
}

async function writeProactive(role) {
  const { generateForApp } = await import('./app-engine.js?v=20261226135000');
  const me = store.kvGet('namecard', {}) || {};
  const who = me.name || '对方';
  const tb = await timeBlockFor(role.id, role.name, who);
  const system = tb + `这是一个「慢递信」功能：信要在路上走一两天才会送到。现在是 ${fmt(Date.now())}，你想主动给 ${who} 写一封信，不是回信。
写你最近真实想说、但在聊天里没说出口的话，可以从你们最近聊过的事、季节和天气、你今天的一件小事说起。
手写信的样子：有称呼、有落款，150 到 350 字，用你自己的口吻。不要用括号写动作，不要用表情符号。
只输出 JSON：{"title":"信封上写的一句话，12 字以内","body":"正文","sign":"落款","ps":"附言，可以留空"}`;
  const r = await generateForApp({ system, userText: '（写信）', roleId: role.id, expect: 'text' });
  return parse(r.raw);
}

function announce(l) {
  window.dispatchEvent(new CustomEvent('yyk-letter-arrive', { detail: { roleId: l.roleId, name: l.roleName, title: l.title, reply: !!l.replyTo } }));
}

export async function check() {
  if (busy) return; busy = true;
  try {
    const now = Date.now();
    let arr = list(); let dirty = false;
    // 1) 你的信到了 TA 手里
    for (const l of arr) if (l.from === 'me' && l.status === 'transit' && l.deliverAt <= now) { l.status = 'delivered'; dirty = true; }
    // 2) TA 的回信送到你的信箱
    for (const l of arr) if (l.from === 'ta' && l.status === 'transit' && l.deliverAt <= now) { l.status = 'arrived'; l.read = false; dirty = true; announce(l); }
    if (dirty) save(arr);
    // 3) TA 读完写回信（要接口；没接口就等下次）
    const pending = list().filter(l => l.from === 'me' && l.status === 'delivered' && !l.replyId);
    if (pending.length && await apiReady()) {
      for (const l of pending.slice(0, 2)) {
        let j = null; try { j = await writeReply(l); } catch (_) {}
        if (!j) continue;
        const t = Date.now();
        const rep = { id: uid(), roleId: l.roleId, roleName: l.roleName, from: 'ta', title: String(j.title || '').slice(0, 24), body: String(j.body).trim(),
          sign: String(j.sign || l.roleName || ''), ps: String(j.ps || '').trim(), sentAt: t, deliverAt: t + replyDelay(l.duration), status: 'transit', read: false, replyTo: l.id };
        arr = list(); arr.push(rep);
        const i = arr.findIndex(x => x.id === l.id); if (i >= 0) arr[i] = { ...arr[i], status: 'replied', replyId: rep.id };
        save(arr);
      }
    }
    // 4) TA 主动写信：每个角色每天最多一次掷骰，概率低；要接口
    if (prefs().proactive && await apiReady()) await maybeProactive();
  } finally { busy = false; }
}

async function maybeProactive() {
  const { listRoster } = await import('./app-engine.js?v=20261226135000');
  const roster = await listRoster(); if (!roster.length) return;
  const day = new Date().toLocaleDateString('sv-SE');
  const rolled = store.kvGet('letterRoll', {}) || {};
  const hour = new Date().getHours(); if (hour < 9 || hour > 22) return;
  for (const r of roster) {
    if (rolled[r.id] === day) continue;
    rolled[r.id] = day; store.kvSet('letterRoll', rolled);
    const mine = list().filter(x => x.roleId === r.id);
    const lastTa = Math.max(0, ...mine.filter(x => x.from === 'ta').map(x => x.sentAt));
    if (Date.now() - lastTa < 3 * D) continue;            // 三天内写过就不再主动
    if (mine.some(x => x.from === 'ta' && x.status === 'transit')) continue;
    if (Math.random() > 0.12) continue;
    let j = null; try { j = await writeProactive(r); } catch (_) {}
    if (!j) continue;
    const t = Date.now();
    const rec = { id: uid(), roleId: r.id, roleName: r.name, from: 'ta', title: String(j.title || '').slice(0, 24), body: String(j.body).trim(),
      sign: String(j.sign || r.name || ''), ps: String(j.ps || '').trim(), sentAt: t, deliverAt: t + Math.round(D * (0.7 + Math.random() * 0.8)), status: 'transit', read: false, proactive: true };
    const arr = list(); arr.push(rec); save(arr);
    break;   // 一次检查最多一封
  }
}

export function startLetters() {
  if (timer) return;
  setTimeout(() => check().catch(() => {}), 4000);
  timer = setInterval(() => check().catch(() => {}), TICK);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check().catch(() => {}); });
}
