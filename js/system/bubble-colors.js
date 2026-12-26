// js/system/bubble-colors.js —— 对方 chat-bubble-colors + chat-bubble-color-store 口径
// 头像取色/混色/对比色/透明度 + 作用域(全局/会话/角色) + 取色历史。
import { uid, now, kvGet, kvSet, put, all, del, emit } from './base.js?v=20261226124500';
export const BUBBLE_COLORS_EVENT = 'chat-bubble-colors-updated';
export const validColor = (v) => v && /^#[\da-f]{6}$/i.test(v) ? v : undefined;
export function rgb(color) {
  return String(color || '').startsWith('rgb') ? (String(color).match(/[\d.]+/g) || []).slice(0, 3).map(Number) : [1, 3, 5].map(i => parseInt(String(color || '#000000').slice(i, i + 2), 16) || 0);
}
export const hex = (cs) => '#' + cs.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
export const mix = (base, color, w) => hex(rgb(base).map((n, i) => n * (1 - w) + rgb(color)[i] * w));
export function ink(bg) {
  const [r, g, b] = rgb(bg).map(n => { const c = n / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b > .179 ? '#101012' : '#ffffff';
}
export function alpha(color, opacity = 1) {
  const a = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
  return a === 1 ? color : `rgba(${rgb(color).join(', ')}, ${a})`;
}
/** 保留头像色相而非曝光：白天取柔和粉彩，深色降明度。 */
export function avatarBubblePalette(sample, dark = false) {
  const [r, g, b] = rgb(sample).map(c => c / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = d === 0 ? 0 : (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  const s = d === 0 ? 0 : d / (1 - Math.abs(max + min - 1));
  const L = dark ? .32 : .88, S = Math.min(.62, Math.max(.12, s * .55));
  const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs((h * 6) % 2 - 1)), m = L - C / 2;
  const seg = Math.floor(h * 6) % 6;
  const arr = [[C,X,0],[X,C,0],[0,C,X],[0,X,C],[X,0,C],[C,0,X]][seg].map(v => (v + m) * 255);
  const bg = hex(arr);
  return { user: bg, char: mix(bg, dark ? '#000000' : '#ffffff', .18), ink: ink(bg) };
}
const SKEY = 'ai_phone_bubble_color_store_v1';
export function readColorStore() {
  return kvGet(SKEY, null) || { scope: 'global', history: [], global: {}, chats: {}, roles: {} };
}
export function updateColorStore(patch) { const s = { ...readColorStore(), ...patch }; kvSet(SKEY, s); return s; }
export function effectiveColors(scope, chatId = '', roleId = '') {
  const s = readColorStore();
  const base = { user: '', userOpacity: 1, userText: '', charMode: 'classic', char: '', charOpacity: 1, charText: '' };
  const g = s.global || {}, c = (s.chats || {})[chatId] || {}, r = (s.roles || {})[roleId] || {};
  if (scope === 'chat') return { ...base, ...g, ...c };
  if (scope === 'role') return { ...base, ...g, ...r };
  return { ...base, ...g };
}
export async function loadBubbleColors(scope = 'global', chatId = '', roleId = '') {
  const s = readColorStore();
  return effectiveColors(scope || s.scope || 'global', chatId, roleId);
}
export async function saveBubbleColors(colors, scope = 'global', chatId = '', roleId = '') {
  const s = readColorStore(); s.scope = scope;
  const target = scope === 'chat' ? (s.chats[chatId] ||= {}) : scope === 'role' ? (s.roles[roleId] ||= {}) : (s.global ||= {});
  Object.assign(target, colors);
  kvSet(SKEY, s);
  const h = { id: uid('bch'), colors: { ...colors }, scope, createdAt: now() };
  try { await put('bubbleColorHistory', h); } catch (_) {}
  emit(BUBBLE_COLORS_EVENT, { colors, scope, chatId, roleId });
  return h;
}
export async function deleteColorHistory(id) { await del('bubbleColorHistory', id); }
export async function renameColorHistory(id, name) { const rows = await all('bubbleColorHistory') || []; const r = rows.find(x => x.id === id); if (r) await put('bubbleColorHistory', { ...r, name }); }
/** CSS 变量挂到聊天页，不侵入已有 .msg-bubble-* 规则。 */
export function applyBubbleColors(page, colors) {
  if (!page) return;
  const set = (k, v) => v ? page.style.setProperty(k, alpha(v, colors[k.replace('--yyk-', '') + 'Opacity'] ?? 1)) : page.style.removeProperty(k);
  set('--yyk-user', colors.user); set('--yyk-char', colors.char);
  set('--yyk-userText', colors.userText); set('--yyk-charText', colors.charText);
  page.dataset.bubbleColors = colors.user || colors.char ? '1' : '0';
}
