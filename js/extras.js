// js/extras.js —— 收尾补齐（纯逻辑层，UI 只在既有容器里加一小块）
// 小组件三种形态 / 收藏导出 / 状态手动调试编辑 / 记忆页最近心声 / 一句话总览。
import * as store from './store.js?v=20261226124500';

const MODE_KEY = 'widgetMode';
export const WIDGET_MODES = ['date', 'state', 'thought'];
export const WIDGET_LABEL = { date: '日期时钟', state: '内心状态', thought: '最近心声' };

export const getWidgetMode = () => WIDGET_MODES.includes(store.kvGet(MODE_KEY, 'date')) ? store.kvGet(MODE_KEY, 'date') : 'date';
export function setWidgetMode(m) {
  const mode = WIDGET_MODES.includes(m) ? m : 'date';
  store.kvSet(MODE_KEY, mode);
  window.dispatchEvent(new CustomEvent('widget-mode-changed', { detail: { mode } }));
  return mode;
}
export function cycleWidgetMode() {
  const i = WIDGET_MODES.indexOf(getWidgetMode());
  return setWidgetMode(WIDGET_MODES[(i + 1) % WIDGET_MODES.length]);
}

/** 桌面小组件内容：日期态保持原样，另两态读真实状态/心声，沿用 widget-card 语汇。 */
export async function widgetHtml(mode = getWidgetMode()) {
  const now = new Date();
  const h = now.getHours();
  const greet = h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
  const date = `${now.getMonth() + 1}月${now.getDate()}日 · ${['周日','周一','周二','周三','周四','周五','周六'][now.getDay()]}`;
  const time = `${String(h).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const badge = await widgetBadge();
  let main = `<div class="widget-card__date">${date}</div><div class="widget-card__time">${time}</div><div class="widget-card__hi">${greet}</div>`;
  if (mode === 'state') {
    const st = await firstState();
    main = st ? `<div class="widget-card__date">${date} · 内心状态</div>
      <div class="widget-state"><span>好感 <b>${Math.round(st.affection ?? 30)}</b></span><span>焦虑 <b>${Math.round(st.anxiety ?? 10)}</b></span>
      <span>占有 <b>${Math.round(st.possession ?? 10)}</b></span><span>性欲 <b>${Math.round(st.desire ?? 15)}</b></span></div>
      <div class="widget-card__hi">${esc(st.currentEmotion || st.surfaceEmotion || '平静')}</div>`
      : `<div class="widget-card__date">${date}</div><div class="widget-card__hi">还没有状态记录</div>`;
  } else if (mode === 'thought') {
    const t = await latestThought('');
    main = `<div class="widget-card__date">${date} · 最近心声</div>
      <div class="widget-thought">${esc(t ? t.text : '还没有心声，聊一轮就有了')}</div>
      <div class="widget-card__hi">${greet}</div>`;
  }
  return `<div class="widget-card__row"><div>${main}</div><div class="badge badge--dark"><span id="wp-status">${esc(badge)}</span></div></div>`;
}
async function widgetBadge() {
  try {
    const { chatReady, getConfig } = await import('./api.js?v=20261226124500');
    return chatReady(await getConfig()) ? '模型已就绪' : '待配置';
  } catch (_) { return '待配置'; }
}
async function firstState() {
  try {
    const { allStates } = await import('./character-state.js?v=20261226124500');
    const list = await allStates();
    return list.find(x => x && x.roleId) || null;
  } catch (_) { return null; }
}

/** 最近一条第一人称心声（记忆页与小组件共用）。 */
export async function latestThought(roleId = '') {
  try {
    const list = window.__pbInner?.listAppThoughts?.({ roleId, limit: 1 }) || [];
    const r = list[0];
    return r ? { text: String(r.text || ''), app: r.app || '', at: r.createdAt || 0 } : null;
  } catch (_) { return null; }
}

/** 收藏导出：把收藏的消息写成可读 txt / 结构化 json，走浏览器下载。 */
export function exportFavorites(items = [], format = 'txt') {
  const rows = items.map(({ m, name, mine }) => ({
    id: m.id, chat: name || '对话', who: mine ? '我' : 'TA', at: m.createdAt,
    content: String(m.content || ''), quote: m.extra?.quote?.content || '',
  }));
  const stamp = new Date().toISOString().slice(0, 10);
  let blob, file;
  if (format === 'json') {
    blob = new Blob([JSON.stringify({ format: 'mini-phone-favorites', exportedAt: Date.now(), items: rows }, null, 2)], { type: 'application/json' });
    file = `收藏消息-${stamp}.json`;
  } else {
    const text = rows.map(r => `[${new Date(r.at || Date.now()).toLocaleString('zh-CN')}] ${r.chat} · ${r.who}\n${r.content}${r.quote ? `\n↩ ${r.quote}` : ''}`).join('\n\n———\n\n');
    blob = new Blob([`小手机 · 收藏的消息（${rows.length} 条）\n导出于 ${new Date().toLocaleString('zh-CN')}\n\n${text || '（空）'}`], { type: 'text/plain;charset=utf-8' });
    file = `收藏消息-${stamp}.txt`;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = file; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return { count: rows.length, file };
}

/** 状态手动调试编辑：钳 0~100，写回并触发统一实时渲染总线重画。 */
export async function manualAdjustState(roleId, patch = {}) {
  if (!roleId) return null;
  const { saveState, getState } = await import('./character-state.js?v=20261226124500');
  const clean = {};
  for (const k of ['affection', 'anxiety', 'desire', 'possession']) {
    if (patch[k] !== undefined && patch[k] !== '') clean[k] = Math.max(0, Math.min(100, Math.round(Number(patch[k]) || 0)));
  }
  for (const k of ['currentEmotion', 'surfaceEmotion', 'deepEmotion', 'monologue', 'changeNote']) {
    if (typeof patch[k] === 'string') clean[k] = patch[k].slice(0, 120);
  }
  if (!Object.keys(clean).length) return getState(roleId);
  const st = await saveState(roleId, { ...clean, manuallyAdjusted: true });
  try { window.pbLive?.signal?.('state', { roleId }); } catch (_) {}
  return st;
}

/** 一句话总览：给内心档案「联动」tab 与自检面板看收尾状态。 */
export function extrasOverview() {
  const C = window.pbCloudBackup, L = window.pbSystem?.links;
  return {
    widget: getWidgetMode(),
    cloud: C?.getStatus?.() || { state: 'idle', text: '未加载' },
    cloudCfg: C?.getCfg?.() || {},
    scopedRules: (L?.listScopedRules?.() || []).length,
    macros: (window.pbPromptAssembler?.MACROS || []).length,
    pushQueue: window.pbPush?.pendingCount?.() ?? 0,
  };
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function initExtras() {
  window.pbExtras = {
    WIDGET_MODES, WIDGET_LABEL, getWidgetMode, setWidgetMode, cycleWidgetMode,
    widgetHtml, latestThought, exportFavorites, manualAdjustState, extrasOverview,
  };
  return window.pbExtras;
}
initExtras();
