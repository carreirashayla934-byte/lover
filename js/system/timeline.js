// js/system/timeline.js —— 对方 short-term-assembler 口径
// 原生 App 数据统一投影成一条时间轴，替代旧的 ShortTermEvent 表；记忆摘要与提示词共用。
import { all, byIndex, cleanText, kvGet } from './base.js?v=20261220134000';
export const TIMELINE_SOURCES = [
  'chat', 'moments', 'journal', 'phoneinspect', 'presence', 'drawing', 'blackmarket', 'game', 'calendar', 'stickywall', 'group',
];
export function filterTimelineByAllowedSources(rows, allowed = null) {
  const a = allowed || kvGet('ai_phone_timeline_sources', null) || TIMELINE_SOURCES;
  return rows.filter(r => a.includes(r.source));
}
export async function loadNativeTimeline({ limit = 400, chatId = '' } = {}) {
  const out = [];
  const push = (source, rows, map) => { for (const r of rows || []) { const e = map(r); if (e && e.text) out.push({ source, ...e }); } };
  try {
    let ms = (await all('messages')) || [];
    if (chatId) ms = ms.filter(m => m.chatId === chatId);
    push('chat', ms, m => ({ id: m.id, text: cleanText(m.content || ''), at: m.createdAt || 0, role: m.role, author: m.role === 'user' ? '我' : '角色' }));
  } catch (_) {}
  try { push('moments', await all('moments'), m => ({ id: m.id, text: cleanText(m.content || ''), at: m.createdAt || 0, author: m.author || '朋友圈' })); } catch (_) {}
  try { push('journal', await all('notes'), n => ({ id: n.id, text: cleanText(n.title || n.content || ''), at: n.updatedAt || n.createdAt || 0, author: '手记' })); } catch (_) {}
  try { push('phoneinspect', await all('phonePages'), p => ({ id: p.id, text: cleanText(p.innerThought || p.title || ''), at: p.updatedAt || p.createdAt || 0, author: '查手机·' + (p.page || '') })); } catch (_) {}
  try { push('presence', await all('callSessions'), c => ({ id: c.id, text: cleanText(c.innerMonologue || '通话'), at: c.createdAt || 0, author: '通话' })); } catch (_) {}
  try { push('drawing', await all('drawingBoards'), b => ({ id: b.id, text: `共画「${b.title || ''}」第 ${b.round || 0} 轮，${(b.strokes||[]).length} 笔`, at: b.updatedAt || 0, author: '共画' })); } catch (_) {}
  try { push('blackmarket', await all('blackMarketScenes'), s => ({ id: s.id, text: cleanText(s.summary || '剧场一幕'), at: s.createdAt || 0, author: '黑市剧场' })); } catch (_) {}
  try { push('game', await all('gameHallComments'), c => ({ id: c.id, text: cleanText(c.text || ''), at: c.createdAt || 0, author: '游戏大厅' })); } catch (_) {}
  try { push('calendar', await all('calendarItems'), c => ({ id: c.id, text: cleanText(c.title || ''), at: c.createdAt || 0, author: '日历' })); } catch (_) {}
  try { push('stickywall', await all('stickyNotes'), s => ({ id: s.id, text: cleanText(s.content || ''), at: s.createdAt || 0, author: '便签墙' })); } catch (_) {}
  try { push('group', await all('groupMessages'), g => ({ id: g.id, text: cleanText(g.content || ''), at: g.createdAt || 0, author: g.speaker || '群聊' })); } catch (_) {}
  return filterTimelineByAllowedSources(out).sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-limit);
}
export function formatTimelineForSummarization(rows, { maxChars = 6000 } = {}) {
  const s = rows.map(r => {
    const d = new Date(r.at || Date.now());
    const hh = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
    return `[${r.source}/${hh}] ${r.author || ''}：${cleanText(r.text).slice(0, 220)}`;
  }).join('\n');
  return s.length > maxChars ? s.slice(-maxChars) : s;
}
export async function buildTimelineContext({ chatId = '', maxChars = 3000 } = {}) {
  const rows = await loadNativeTimeline({ chatId });
  return { rows, text: formatTimelineForSummarization(rows, { maxChars }), count: rows.length };
}
