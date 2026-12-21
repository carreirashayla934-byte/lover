// js/system/screenshot.js —— 对方 chat-screenshot / chat-screenshot-view 口径
// 渲染投影：说话人、正文、时间与原始角色不可变；canvas 自绘长图，无需第三方库。
import { uid, now, put, all, emit } from './base.js?v=20261221222000';
export const SCREENSHOT_PERSPECTIVES = [
  { id: 'self', label: '以我为右侧' }, { id: 'other', label: '以对方为右侧' },
];
export const screenshotTitle = (p) => p === 'other' ? '聊天记录（对方视角）' : '聊天记录';
export function projectChatScreenshot(messages = [], perspective = 'self') {
  const flip = perspective === 'other';
  return messages.map(m => ({ speaker: m.speaker || (m.role === 'user' ? '我' : 'TA'),
    text: String(m.content || ''), time: m.createdAt || now(),
    right: flip ? m.role !== 'user' : m.role === 'user', role: m.role }));
}
/** canvas 自绘气泡长图，返回 dataURL。 */
export async function renderChatScreenshot(records, perspective = 'self') {
  const rows = projectChatScreenshot(records, perspective);
  const W = 750, PAD = 28, TOP = 110, GAP = 22, FS = 26;
  const lines = rows.map(r => {
    const max = Math.floor((W * .72 - 36) / FS);
    const out = []; let cur = '';
    for (const ch of String(r.text)) { cur += ch; if (cur.length >= max) { out.push(cur); cur = ''; } }
    if (cur) out.push(cur);
    return { ...r, lines: out.length ? out : [''] };
  });
  const H = TOP + lines.reduce((a, r) => a + Math.max(72, r.lines.length * 38 + 34) + GAP, 0) + 60;
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
  const x = c.getContext('2d'); x.scale(2, 2);
  x.fillStyle = '#ededf2'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#f7f7fa'; x.fillRect(0, 0, W, TOP - 12);
  x.fillStyle = '#161618'; x.font = '600 30px -apple-system,sans-serif';
  x.fillText(screenshotTitle(perspective), PAD, 60);
  x.fillStyle = '#8e8e93'; x.font = '20px -apple-system,sans-serif';
  x.fillText(new Date().toLocaleString('zh-CN'), PAD, 90);
  let y = TOP;
  const round = (cx, cy, w, h, r) => { x.beginPath(); x.moveTo(cx + r, cy); x.arcTo(cx + w, cy, cx + w, cy + h, r); x.arcTo(cx + w, cy + h, cx, cy + h, r); x.arcTo(cx, cy + h, cx, cy, r); x.arcTo(cx, cy, cx + w, cy, r); x.closePath(); };
  for (const r of lines) {
    const h = Math.max(72, r.lines.length * 38 + 34), w = Math.min(W * .72, Math.max(120, Math.max(...r.lines.map(s => s.length)) * FS + 36));
    const cx = r.right ? W - PAD - w : PAD;
    x.fillStyle = r.right ? '#95d46a' : '#ffffff';
    round(cx, y, w, h, 18); x.fill();
    x.fillStyle = '#161618'; x.font = '26px -apple-system,sans-serif';
    r.lines.forEach((s, i) => x.fillText(s, cx + 18, y + 30 + i * 38));
    if (!r.right) { x.fillStyle = '#8e8e93'; x.font = '20px -apple-system,sans-serif'; x.fillText(r.speaker, PAD, y - 6); }
    y += h + GAP;
  }
  const dataUrl = c.toDataURL('image/png');
  return { dataUrl, width: W, height: H, perspective, rows: rows.length };
}
export async function createChatScreenshot(records, perspective = 'self') {
  const shot = await renderChatScreenshot(records, perspective);
  const rec = { id: uid('shot'), ...shot, createdAt: now() };
  try { await put('forwardedChats', { id: rec.id, kind: 'screenshot', perspective, createdAt: rec.createdAt }); } catch (_) {}
  emit('yyk-screenshot-created', rec); return rec;
}
