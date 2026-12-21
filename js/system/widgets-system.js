// js/system/widgets-system.js —— 对方 widget-storage / widget-types / desktop-config 口径
// 网格 4 列 × 6 行；实例有 size(2x4/1x4/3x4)、page、row、col；DIY 模板独立存。
import { uid, now, kvGet, kvSet, put, all, del, emit } from './base.js?v=20261222033000';
export const GRID_COLS = 4, GRID_ROWS = 6, WIDGET_SIZE_CELLS = { '1x4': [1,4], '2x4': [2,4], '3x4': [3,4] };
export const WIDGET_TYPES = [
  { id: 'largeTime', label: '大时钟', size: '2x4' },
  { id: 'moodPill', label: '心情气泡', size: '1x4' },
  { id: 'mySpace', label: '个人名片', size: '3x4' },
  { id: 'iosMenu', label: 'iOS 菜单', size: '1x4' },
  { id: 'freestyleFrame68', label: '天气卡', size: '2x4' },
  { id: 'innerState', label: '内心状态', size: '2x4' },
  { id: 'recentThought', label: '最近心声', size: '2x4' },
];
const KEY = 'ai_phone_widgets_v1', DIY_KEY = 'ai_phone_diy_templates_v1';
export const DEFAULT_WIDGETS = [
  { id: 'default_widget_large_time', type: 'largeTime', size: '2x4', page: 1, row: 1, col: 1 },
  { id: 'default_widget_mood_pill', type: 'moodPill', size: '1x4', page: 1, row: 3, col: 1 },
  { id: 'default_widget_my_space', type: 'mySpace', size: '3x4', page: 2, row: 1, col: 1 },
  { id: 'default_widget_ios_menu', type: 'iosMenu', size: '1x4', page: 2, row: 4, col: 1 },
  { id: 'default_widget_weather', type: 'freestyleFrame68', size: '2x4', page: 3, row: 2, col: 1 },
];
export function loadWidgets() {
  let w = kvGet(KEY, null);
  if (!w) { w = DEFAULT_WIDGETS.map(x => ({ ...x })); kvSet(KEY, w); }
  for (const x of w) { try { put('widgetInstances', x); } catch (_) {} }
  return w;
}
export function saveWidgets(list) { kvSet(KEY, list); emit('yyk-widgets-changed', { list }); return list; }
export function addWidget(type, page = 1) {
  const spec = WIDGET_TYPES.find(x => x.id === type) || WIDGET_TYPES[0];
  const list = loadWidgets(), used = new Set(list.filter(w => w.page === page).map(w => `${w.row}:${w.col}`));
  let row = 1, col = 1;
  for (let r = 1; r <= GRID_ROWS; r += 2) { let found = false; for (let c = 1; c <= GRID_COLS; c++) if (!used.has(`${r}:${c}`)) { row = r; col = c; found = true; break; } if (found) break; }
  const w = { id: uid('widget'), type, size: spec.size, page, row, col, createdAt: now() };
  saveWidgets([...list, w]); return w;
}
export function moveWidget(id, { page, row, col }) {
  const list = loadWidgets(), w = list.find(x => x.id === id); if (!w) return null;
  Object.assign(w, { ...(page != null ? { page } : {}), ...(row != null ? { row } : {}), ...(col != null ? { col } : {}) });
  saveWidgets(list); return w;
}
export function removeWidget(id) {
  const list = loadWidgets().filter(x => x.id !== id); saveWidgets(list);
  try { del('widgetInstances', id); } catch (_) {}
}
export function loadDiyTemplates() { return kvGet(DIY_KEY, []) || []; }
export function saveDiyTemplate(t) {
  const list = loadDiyTemplates(); const rec = { ...t, id: t.id || uid('diy'), createdAt: now() };
  const i = list.findIndex(x => x.id === rec.id); if (i >= 0) list[i] = rec; else list.push(rec);
  kvSet(DIY_KEY, list); emit('yyk-widgets-changed', {}); return rec;
}
export const widgetLabel = (type) => WIDGET_TYPES.find(x => x.id === type)?.label || type;
