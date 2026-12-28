// TA 自己过日子（2026-12-26）：没人聊天时，角色也在过自己的一天。
// 每隔几小时（随机 2–5 小时，TA 睡觉时段不写）按人设 + 当下时间生成一件刚经历的小事，存 lifeEvents。
// 回复、主动消息都会读到最近的几件，TA 会自然地提起（"今天食堂的糖醋排骨居然没了"）。
// 没配 API 不写任何东西；每段对话可在聊天设置里关（soloSet:<chatId>:charLife，默认开）。
import * as store from '../store.js?v=20261228124506';
import { completeChat, getConfig, chatReady } from '../api.js?v=20261228124506';

const MIN_GAP = 2 * 3600e3, MAX_GAP = 5 * 3600e3;
let busy = false;

export const isOn = (chatId) => !!store.kvGet('soloSet:' + chatId + ':charLife', 1);
const nextKey = (roleId) => 'charLifeNext:' + roleId;

export async function listEvents(roleId, n = 20) {
  const rows = (await store.getByIndex('lifeEvents', 'roleId', roleId).catch(() => [])) || [];
  return rows.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, n);
}
export const removeEvent = (id) => store.del('lifeEvents', id);

function hhmm(t) { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function dayWord(t) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  return t >= d0.getTime() ? '今天' : t >= d0.getTime() - 864e5 ? '昨天' : (new Date(t).getMonth() + 1) + '/' + new Date(t).getDate();
}

/** 注入用：最近 36 小时内最多 3 件；聊天里 TA 最后一次说话之后发生的，标「还没跟对方说过」 */
export async function lifeBlock(roleId, chatId = '') {
  const evs = (await listEvents(roleId, 6)).filter(e => Date.now() - e.at < 36 * 3600e3).slice(0, 3);
  if (!evs.length) return '';
  let lastSaid = 0;
  try {
    if (!chatId) chatId = (((await store.getAll('chats')) || []).filter(c => c.personaId === roleId).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || {}).id || '';
    if (chatId) {
      const ms = (await store.getByIndex('messages', 'chatId', chatId)) || [];
      for (const m of ms) if (m.role === 'assistant' && (m.createdAt || 0) > lastSaid) lastSaid = m.createdAt;
    }
  } catch (_) {}
  return '【你自己这阵子的生活】（不是和对方一起的事）\n' + evs.reverse().map(e => `- ${dayWord(e.at)} ${hhmm(e.at)} ${e.text}${e.at > lastSaid ? '（还没跟对方说过）' : ''}`).join('\n')
    + '\n（像真人一样，聊到相关的或者想分享时自然提一句；别一次全倒出来，也别每次都提。）';
}

async function generateFor(chat, persona) {
  const roleId = persona.id;
  const name = persona.name || chat.title || 'TA';
  let desc = '';
  try { const { buildPersonaBlock } = await import('../apps/persona.js?v=20261228124506'); desc = buildPersonaBlock(persona).slice(0, 2500); } catch (_) {}
  let timeBlock = '';
  try {
    const RL = await import('../apps/chat/reply-lean.js?v=20261228124506');
    const p = (store.kvGet('chatPrefs', {}) || {})[chat.id] || {};
    timeBlock = RL.buildTimeBlock({ charName: name, userName: await RL.userDisplayName(), charTz: p.charTz || '', charCity: p.charCity || '' });
  } catch (_) {}
  const prev = (await listEvents(roleId, 5)).map(e => '- ' + dayWord(e.at) + ' ' + hhmm(e.at) + ' ' + e.text).join('\n');
  const ms = ((await store.getByIndex('messages', 'chatId', chat.id)) || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).slice(-8)
    .map(m => (m.role === 'user' ? '对方' : '你') + '：' + String(m.content || '').slice(0, 80)).join('\n');
  const prompt = `${timeBlock}

你是「${name}」。现在没有人在跟你聊天，你在过自己的生活。
写一件你此刻或刚刚（一两个小时内）亲身经历的小事：要符合你的人设、身份、作息和现在的时间，有具体细节（地点、东西、人、一个小感受），20–50 字，第一人称。
不要写和对方一起的事，不要写在想对方、在等对方消息；也别跟前面几件重复。
只输出 JSON：{"text":"…","mood":"一个词"}${prev ? '\n\n你前面经历过的：\n' + prev : ''}${ms ? '\n\n最近和对方聊到（只作背景）：\n' + ms : ''}`;
  let wbText = ''; try { const W = await import('../worldbook-engine.js?v=20261228124506'); wbText = await W.worldTextFor(persona?.id || chat?.personaId || '', []); } catch (_) {}
  const raw = await completeChat([{ role: 'user', content: prompt }], { system: [wbText, desc ? '角色人设：\n' + desc : ''].filter(Boolean).join('\n\n'), temperature: 0.95, maxTokens: 200 });
  let text = '', mood = '';
  try { const j = JSON.parse(String(raw).match(/\{[\s\S]*\}/)[0]); text = String(j.text || '').trim(); mood = String(j.mood || '').trim(); }
  catch (_) { text = String(raw || '').replace(/^["「]|["」]$/g, '').trim(); }
  if (!text || text.length > 120) return null;
  const rec = { id: store.uid(), roleId, chatId: chat.id, text, mood, at: Date.now() };
  await store.put('lifeEvents', rec);
  try { window.dispatchEvent(new CustomEvent('char-life-changed', { detail: rec })); } catch (_) {}
  return rec;
}

/** 生成一件（设置页里「现在让 TA 过一下」按钮也用这个） */
export async function generateNow(chat) {
  const persona = chat?.personaId ? await store.get('personas', chat.personaId).catch(() => null) : null;
  if (!persona) return null;
  if (!chatReady(await getConfig())) return null;
  return generateFor(chat, persona);
}

/** 定时检查：proactive 每分钟调一次 */
export async function tick({ isSleep = () => false } = {}) {
  if (busy) return;
  if (!chatReady(await getConfig())) return;
  busy = true;
  try {
    const chats = ((await store.getAll('chats')) || []).filter(c => c.personaId && isOn(c.id));
    const seen = new Set();
    for (const chat of chats) {
      if (seen.has(chat.personaId)) continue; seen.add(chat.personaId);
      const due = Number(store.kvGet(nextKey(chat.personaId), 0)) || 0;
      if (!due) { store.kvSet(nextKey(chat.personaId), Date.now() + MIN_GAP * Math.random()); continue; }
      if (Date.now() < due) continue;
      store.kvSet(nextKey(chat.personaId), Date.now() + MIN_GAP + Math.random() * (MAX_GAP - MIN_GAP));
      if (isSleep(chat.personaId)) continue;
      if (((store.kvGet('chatPrefs', {}) || {})[chat.id] || {}).offlineMode) continue;   // 线下模式：人在一起，不另写 TA 自己的生活事件
      const persona = await store.get('personas', chat.personaId).catch(() => null);
      if (persona) { try { await generateFor(chat, persona); } catch (_) {} }
      break; // 一分钟最多写一件
    }
  } finally { busy = false; }
}
