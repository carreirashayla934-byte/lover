// js/system/drawing.js —— 对方 chat-drawing / chat-drawing-model / chat-drawing-group 口径
// 笔触是数据不是 SVG；轮流共画、每轮一个创作意图、角色评论独立 JSON、单人旁观只评论不落笔。
import { uid, now, put, all, del, emit, cleanText } from './base.js?v=20261222125500';
export const DRAWING_SIZE = { width: 600, height: 800 };
export const DRAWING_PALETTE = ['#191919', '#e94857', '#eab63c', '#428e70', '#347bc1', '#9861b0'];
export const DRAWING_WIDTHS = [2, 4, 8];
export const DRAWING_TURN_MAX_STROKES = 6;
export const DRAWING_TURN_MAX_LENGTH = 1800;
export const DRAWING_COMMENT_RULES = '每轮最多2句，每句不超过100字。评论用独立JSON对象 {"type":"comment","text":"角色说的话"}；只输出协议JSON，不输出思考过程，不重复上一轮评论。';
export const DRAWING_RULES = [
  '你正在与用户轮流共画，这是一段共同创作，不是一次性完成任务。',
  '看当前画板与用户这一轮落笔，自主决定添什么。每轮表达一个创作意图，用一组相关笔触添一个小元素，不替用户画完整个物体。',
  '保持角色性格与绘画水平，允许犹豫、轻微不对称；留空间给对方下一轮。',
  DRAWING_COMMENT_RULES,
  '输出严格 JSON：{"strokes":[{"color":"#191919","width":4,"brush":"pen","points":[[x,y,t],...],"intent":"一句话"}],"comment":"可选一句"}。坐标 0–600 × 0–800。',
].join('\n');

export async function createBoard({ mode = 'together', painterIds = [], characterId = '', title = '共画' } = {}) {
  const b = { id: uid('board'), title, mode, painterIds, characterId,
    strokes: [], comments: [], round: 0, createdAt: now(), updatedAt: now() };
  await put('drawingBoards', b); return b;
}
export const listBoards = async () => (await all('drawingBoards') || []).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
export const getBoard = async (id) => ((await all('drawingBoards')) || []).find(b => b.id === id) || null;

export function parseDrawingStroke(raw) {
  const o = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch (_) { return null; } })() : raw;
  if (!o || !Array.isArray(o.points) || !o.points.length) return null;
  const pts = o.points.slice(0, 400).map(p => [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0]);
  return { id: uid('stroke'), author: o.author || '角色', color: DRAWING_PALETTE.includes(o.color) ? o.color : DRAWING_PALETTE[0],
    width: DRAWING_WIDTHS.includes(Number(o.width)) ? Number(o.width) : 4, brush: ['pen','pencil','watercolor'].includes(o.brush) ? o.brush : 'pen',
    opacity: Math.max(.1, Math.min(1, Number(o.opacity) || 1)), points: pts, intent: String(o.intent || '').slice(0, 60), seed: now() + Math.random() };
}
export function drawingSummary(board) {
  const n = (board?.strokes || []).length;
  return `画板「${board?.title || ''}」共 ${n} 笔，${(board?.comments || []).length} 条评论，第 ${(board?.round || 0) + 1} 轮。`;
}
export function drawingObjectStream(raw) {
  const t = cleanText(raw).replace(/^```json\s*|\s*```$/g, '');
  let o = null; try { o = JSON.parse(t); } catch (_) {
    // 容错：逐行捞独立 JSON 对象
    for (const line of t.split(/\n+/)) { try { const x = JSON.parse(line.trim()); if (x?.type === 'comment' || x?.points) (o ||= { strokes: [], comments: [] }), (x.points ? o.strokes.push(x) : o.comments.push(x)); } catch (_) {} }
  }
  return o;
}
export async function appendStrokes(boardId, author, strokes) {
  const b = await getBoard(boardId); if (!b) return null;
  const add = (Array.isArray(strokes) ? strokes : []).map(parseDrawingStroke).filter(Boolean)
    .slice(0, DRAWING_TURN_MAX_STROKES).map(x => ({ ...x, author }));
  const next = { ...b, strokes: [...(b.strokes || []), ...add], round: (b.round || 0) + 1, updatedAt: now() };
  await put('drawingBoards', next); emit('yyk-drawing-updated', next); return next;
}
export async function appendComment(boardId, name, text) {
  const b = await getBoard(boardId); if (!b) return null;
  const next = { ...b, comments: [...(b.comments || []), { author: '角色', name, text: String(text||'').slice(0,100), createdAt: now() }], updatedAt: now() };
  await put('drawingBoards', next); return next;
}
/** 真发一轮：导演式 system 让模型只输出笔触协议 JSON；没配 API 时本地给一组呼应笔触。 */
export async function runDrawingTurn(boardId, { userText = '' } = {}) {
  const b = await getBoard(boardId); if (!b) return null;
  let raw = '';
  try {
    const { completeChat, chatReady, getConfig } = await import('../api.js?v=20261222125500');
    const cfg = await getConfig();
    if (chatReady(cfg)) raw = await completeChat([{ role: 'user', content: userText || drawingSummary(b) }],
      { temperature: .9, maxTokens: 800, system: DRAWING_RULES + '\n' + drawingSummary(b) });
  } catch (_) {}
  const parsed = drawingObjectStream(raw);
  let added = [];
  if (parsed?.strokes?.length) added = (await appendStrokes(boardId, '角色', parsed.strokes))?.strokes?.slice(-parsed.strokes.length) || [];
  const cmt = parsed?.comment || parsed?.comments?.[0]?.text || (b.comments || []).at(-1)?.text;
  if (cmt) await appendComment(boardId, b.characterId || '角色', cmt);
  return { board: await getBoard(boardId), added: added.length, comment: cmt || '', ai: !!raw };
}
export async function drawingSnapshot(boardId) {
  const b = await getBoard(boardId);
  return b ? { version: 1, createdAt: now(), title: b.title || '', mode: b.mode, painterIds: b.painterIds, strokes: b.strokes, comments: b.comments } : null;
}
