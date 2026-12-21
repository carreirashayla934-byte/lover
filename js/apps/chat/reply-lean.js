// 精简回复引擎（2026-12-21 重写）
// 目标：① 省 token —— 不再把同一段聊天记录在「短期记忆 / 时间轴 / 插件片段」里重复塞好几遍，
//        不额外调用「语气推导」「心声补提」等第二次 API；
//       ② 上下文分清谁是谁 —— 聊天记录写成带名字的剧本体（「沈砚：…」「小雪：…」），
//        模型不会再把角色自己说过的话当成用户说的（心声串人就是这么来的）。
import * as store from '../../store.js?v=20261222031500';

const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };

/** 一条消息 → 一行剧本 */
function lineOf(m, charName, userName) {
  const who = m.role === 'user' ? userName : charName;
  let t = String(m.content || '');
  if (m.type === 'image') t = '［发了一张图片' + (m.extra?.caption ? '：' + m.extra.caption : '') + '］';
  else if (m.type === 'transfer') t = `［转账 ¥${Number(m.extra?.amount || 0).toFixed(2)}${m.extra?.note ? '，备注：' + m.extra.note : ''}${m.extra?.returned ? '，已被退还' : m.extra?.status === 'received' ? '，已被收下' : '，对方还没收'}］`;
  else if (m.type === 'sticker') t = '［表情包' + (m.extra?.name ? '：' + m.extra.name : '') + '］';
  else if (m.type === 'voice') t = '［语音］' + t;
  else if (m.type === 'music' || m.type === 'location' || m.type === 'familycard') t = String(m.content || '');
  else if (m.type === 'call' && m.extra?.dir === 'in' && !m.extra?.duration) {
    t = m.extra?.missed ? `［${charName}打来电话，${userName}没接］` : `［${charName}打来电话，被${userName}拒接了］`;
  }
  else if (m.type === 'call') {
    const tr = (m.extra?.transcript || []).slice(-6).map(x => (x.who === 'me' ? userName : charName) + '：' + x.text).join(' / ');
    t = `［打了${m.extra?.kind === 'video' ? '视频' : '语音'}电话 ${String(m.content || '').replace(/^\S+\s*/, '')}${tr ? '，聊到：' + tr : ''}］`;
  }
  if (m.extra?.quote?.content) t = `（引用「${cut(m.extra.quote.content, 24)}」）` + t;
  return `${who}：${cut(t, 400)}`;
}

/**
 * 组装请求消息：前面的记录一段剧本体 + 最后一段「对方刚发来的」。
 * @returns {Array<{role,content}>}
 */
export function buildLeanMessages(msgs, { charName, userName, ctxN = 20 }) {
  const list = msgs.filter(m => m.role === 'user' || m.role === 'assistant')
    .filter(m => m.type !== 'narration').slice(-ctxN);
  // 末尾连续的 user 消息 = 这一轮要回的内容
  let k = list.length;
  while (k > 0 && list[k - 1].role === 'user') k--;
  const before = list.slice(0, k), pending = list.slice(k);
  const out = [];
  if (before.length) {
    out.push({ role: 'user', content: `【之前的聊天记录】（「${charName}」= 你自己；「${userName}」= 对方）\n` + before.map(m => lineOf(m, charName, userName)).join('\n') });
    out.push({ role: 'assistant', content: '（记住了，谁说的哪句我分得清。）' });
  }
  const now = pending.length ? pending.map(m => lineOf(m, charName, userName)).join('\n') : `（${userName}没有新消息，你可以自然地接着说。）`;
  out.push({ role: 'user', content: `【${userName}刚发来】\n${now}\n\n请以「${charName}」的身份回复，按格式输出 JSON。` });
  return out;
}

/** 输出格式 + 身份规则（短） */
export function leanRule(charName, userName, maxSeg = 0) {
  return [
    '【输出格式·最高优先级】只输出一个严格 JSON，不要代码块：{"thought":"…","messages":["…","…"]}',
    '- messages：你真正发出去的聊天消息，按真人聊天节奏拆成 1–5 条短气泡，一条一句话；不写旁白、动作描写、括号心理。' + (maxSeg > 0 ? `最多 ${maxSeg} 条。` : ''),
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
