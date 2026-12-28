// 焦虑连发：角色刚回复完、用户没回，角色焦虑地连发 2-3 条短追问。
// 与主动发信息互斥（proactive.js 读 kv.anxietyRunningUntil / 'anxiety-state' 事件让路）；
// 焦虑值 >= 60 时触发概率翻倍（复用 character-state 的 anxietyBoost）。
import * as store from './store.js?v=20261228174849';
import { anxietyBoost } from './character-state.js?v=20261228174849';
import { completeChatOnce, getConfig, chatReady } from './api.js?v=20261228174849';
import { splitBubbleLines } from './bubble-reply.js?v=20261228174849';

const CFG_KEY = 'anxietyConfig';
const RUN_KEY = 'anxietyRunningUntil';
export const DEFAULTS = { enabled: true, baseProbability: 0.3, waitMs: 60000, checkMs: 15000 };

export function getSettings() { return { ...DEFAULTS, ...(store.kvGet(CFG_KEY, {}) || {}) }; }
export async function setSettings(patch) {
  const n = { ...getSettings(), ...patch };
  await store.kvSet(CFG_KEY, n);
  return n;
}
export function isRunning() {
  return (store.kvGet(RUN_KEY, 0) || 0) > Date.now();
}

let timer = null;
let armed = null;   // { chatId, personaId, since, checks }
let busy = false;

function setRunning(on, ms = 30000) {
  store.kvSet(RUN_KEY, on ? Date.now() + ms : 0);
  window.dispatchEvent(new CustomEvent('anxiety-state', { detail: { running: on } }));
}

// 角色回复完成后挂起观察；用户一回复就 disarm。
export function arm(chatId, personaId) {
  if (!getSettings().enabled || busy) return;
  if (((store.kvGet('chatPrefs', {}) || {})[chatId] || {}).offlineMode) return;   // 线下模式：面对面，不焦虑连发
  armed = { chatId, personaId: personaId || '', since: Date.now(), checks: 0 };
  if (timer) return;
  timer = setInterval(check, getSettings().checkMs);
}
export function disarm() {
  armed = null;
  if (timer) { clearInterval(timer); timer = null; }
}
export function stop() { disarm(); setRunning(false); }

async function check() {
  if (busy || !armed || !getSettings().enabled) return;
  if (proactiveBusy()) return;   // 主动发信息正在生成 → 让路
  const a = armed;
  if (Date.now() - a.since < getSettings().waitMs) return;
  // 用户在这段沉默窗口里回过消息 → 不再焦虑
  let recs = [];
  try { recs = await store.getByIndex('messages', 'chatId', a.chatId); } catch (_) { return; }
  const lastUser = recs.filter(m => m.role === 'user').sort((x, y) => y.createdAt - x.createdAt)[0];
  if (lastUser && lastUser.createdAt > a.since) { disarm(); return; }
  a.checks++;
  const boost = anxietyBoost(a.personaId || a.chatId).anxietyMultiplier;
  const prob = Math.min(0.9, (getSettings().baseProbability + 0.1 * (a.checks - 1)) * boost);
  if (Math.random() > prob) return;
  await burst(a);
}

const BURST_RULE = `角色刚回复完，用户一直没回，有点不安。请连发 2-3 条短追问消息，一条比一条更没底气或更随意，不要重复「在吗」「想你了」。每条一行，用 /// 分隔，只输出消息本身，不要解释。`;

async function burst(a) {
  busy = true;
  setRunning(true, 30000);
  const armedAt = a.since;
  try {
    if (!chatReady(await getConfig())) { disarm(); return; }
    const recent = (await store.getByIndex('messages', 'chatId', a.chatId))
      .sort((x, y) => x.createdAt - y.createdAt).slice(-12)
      .map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content }));
    let wb = { before: '', after: '' }; try { const W = await import('./worldbook-engine.js?v=20261228174849'); wb = await W.buildWorldSegments({ recentTexts: recent.slice(-6).map(m => String(m.content || '')), personaId: a.personaId || '' }) || wb; } catch (_) {}
    const raw = await completeChatOnce(recent, null, { before: wb.before || '', after: [wb.after, BURST_RULE].filter(Boolean).join('\n\n'), roleId: a.personaId || '' });
    const lines = splitBubbleLines(String(raw || '')).filter(Boolean).slice(0, 3);
    if (!lines.length) { disarm(); return; }
    for (let i = 0; i < lines.length; i++) {
      // 用户中途回了 → 立刻收手，不再连发
      const mid = (await store.getByIndex('messages', 'chatId', a.chatId))
        .filter(m => m.role === 'user' && m.createdAt > armedAt);
      if (mid.length) break;
      if (proactiveBusy()) break;   // 主动发信息抢到窗口 → 立即收手
      const rec = { id: store.uid(), chatId: a.chatId, role: 'assistant', content: lines[i], createdAt: Date.now(), type: 'dialogue' };
      await store.put('messages', rec);
      const c = (await store.getAll('chats')).find(x => x.id === a.chatId);
      if (c) await store.put('chats', { ...c, preview: lines[i].slice(0, 40), updatedAt: Date.now(), unread: (Number(c.unread) || 0) + 1 });
      window.dispatchEvent(new CustomEvent('anxiety-message', { detail: { chatId: a.chatId, rec } }));
      window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: a.chatId } }));
      await new Promise(r => setTimeout(r, 800 + Math.random() * 500));
    }
    disarm();
  } catch (_) {
    disarm();
  } finally {
    busy = false;
    setRunning(false);
  }
}
// 主动发信息若已抢到窗口，焦虑连发让路
function proactiveBusy() { return (store.kvGet('proactiveBusyUntil', 0) || 0) > Date.now(); }
