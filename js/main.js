// 启动入口：初始化数据层、锁屏、桌面、液态玻璃、全局交互。
import { APPS, DOCK_IDS, getApp, EXTRA_APPS } from './registry.js?v=20261227145938';
import { openApp, goHome, currentApps } from './router.js?v=20261227145938';
import { $, el, icon, legacyIcon, toast, confirmDialog } from './ui.js?v=20261227145938';
import { kvGet, kvSet, openDB, getAll, put, getMedia } from './store.js?v=20261227145938';
import { getConfig, chatReady } from './api.js?v=20261227145938';
import { createOptics, refreshAll } from './optics.js?v=20261227145938';
import { applyGlass } from './glass.js?v=20261227145938';
import { startReminderLoop, nextOccurrence } from './notify.js?v=20261227145938';
import { initLockscreen } from './lockscreen.js?v=20261227145938';
import { initChrome } from './chrome.js?v=20261227145938';
import { startProactive } from './proactive.js?v=20261227145938';
import { initMsgPopup } from './msg-popup.js?v=20261227145938';
import { initEventBridge } from './event-bridge.js?v=20261227145938';
import * as sound from './sound.js?v=20261227145938';
import { primeAnxiety, allStates, decayStates } from './character-state.js?v=20261227145938';
import { applyIconSize } from './icon-size.js?v=20261227145938';
import { appIcon } from './app-icons.js?v=20261227145938';
import { appLineIcon } from './app-line-icons.js?v=20261227145938';
import { appIcon58, appGlass } from './app-icons-58.js?v=20261227145938';
import { initInnerLogic } from './inner-logic.js?v=20261227145938';
import { initInnerArchiveUI } from './inner-archive-ui.js?v=20261227145938';
import { initStateRound } from './state-round.js?v=20261227145938';
import { initAppThoughtBridge } from './app-thought-bridge.js?v=20261227145938';
import { initStatusSandbox } from './status-sandbox.js?v=20261227145938';
import { initGroupEngine } from './group-engine.js?v=20261227145938';
import { initMessageEffects } from './message-effects.js?v=20261227145938';
import { initRegexScopes } from './regex-scopes.js?v=20261227145938';
import { initPushService } from './push-service.js?v=20261227145938';
import { initSakuga } from './sakuga.js?v=20261227145938';
import { APP_LINE } from './app-icons-line.js?v=20261227145938';
import * as DW from './desk-widgets.js?v=20261227145938';

const QUOTES = [
  '今天也要好好生活呀。',
  '记得住、像不像，才是真本事。',
  '慢一点，也是一种抵达。',
  '你回来的样子，很好看。',
  '所有相遇，都是久别重逢。',
];

const ctx = {
  icon,
  toast,
  openApp: (id) => openApp(id, ctx),
  goHome,
  currentApps,
  applyWallpaper,
  applyDeskWp,
  applyGlass,
  confirm: (title, body, opts = {}) => confirmDialog({
    title, body,
    confirmText: opts.okText || '确认',
    cancelText: opts.cancelText || '取消',
    extraText: opts.extraText || null,
    danger: !!opts.danger,
  }),
  emit: (evt) => {
    if (evt === 'config-changed') refreshStatus();
    if (evt === 'persona-changed') {
      refreshStatus();
      // 角色可能绑定了另一张面具，讯息头像需即时跟随
      window.dispatchEvent(new Event('mask-changed'));
    }
    if (evt === 'mask-changed') window.dispatchEvent(new Event('mask-changed'));
  },
};

function applyWallpaper(name = 'light') {
  const wp = $('#wallpaper');
  wp.classList.toggle('wallpaper--dark', name === 'dark');
  wp.classList.toggle('wallpaper--warm', name === 'warm');
  $('#phone').classList.toggle('theme-dark', name === 'dark');
  // 背景变了，刷新所有玻璃采样
  requestAnimationFrame(() => refreshAll());
}

// 自定义桌面壁纸：kv deskWpId → media Blob → objectURL 铺满 #wallpaper。
// 图片盖在主题渐变之上（cover），未上传/恢复默认时清空 inline 样式回落到主题渐变。
async function applyDeskWp() {
  const wp = $('#wallpaper');
  if (!wp) return;
  wp.style.backgroundImage = '';
  wp.classList.remove('wallpaper--custom');
  const id = kvGet('deskWpId', '');
  if (!id) { requestAnimationFrame(() => refreshAll()); return; }
  try {
    const rec = await getMedia(id);
    if (!rec?.blob) return;
    const url = URL.createObjectURL(rec.blob);
    wp.style.backgroundImage = `url("${url}")`;
    wp.classList.add('wallpaper--custom');
    requestAnimationFrame(() => refreshAll());
    window.pbLock?.applyWp?.();
  } catch (_) {}
}

const NATIVE_ICONS = new Set(['album', 'appmarket', 'beautify', 'blackmarket', 'calendar', 'call', 'chat', 'cocreate', 'drawing', 'featurecenter', 'featurehub', 'gamehall', 'groups', 'interview', 'journal', 'letters', 'mapapp', 'memory', 'mixology', 'music', 'namecard', 'notes', 'outbox', 'persona', 'phoneinspect', 'plugins', 'presence', 'reading', 'realitybridge', 'reminder', 'resourcehub', 'screenfx', 'settings', 'shop', 'stickywall', 'storyapp', 'vnapp', 'wallet', 'world', 'xiaohongshu']);
const iconStyle = () => { const v = kvGet('iconStyle', 'native'); return v === 'line' ? 'line' : 'native'; };   // 2026-12-26：只留 原生 / 线条 两套，玻璃不要了
const nativeIconsOn = () => iconStyle() === 'native';
window.addEventListener('icon-style-changed', () => { try { renderPage(currentPage); const dock = $('#dock'); [...dock.querySelectorAll('.app-icon')].forEach(n => n.remove()); DOCK_IDS.forEach(id => { const a = getApp(id); if (a) dock.append(renderIcon(a)); }); } catch (_) {} });

function renderIcon(app, size = '', { inGrid = false } = {}) {
  const btn = el('button', { class: 'app-icon', title: app.name });
  btn.dataset.appId = inGrid ? app.id : '';
  btn.dataset.badgeId = app.id;   // 角标用（Dock 也要显示）
  const box = el('div', { class: `app-icon__box ${size}` });
  if (app.iconImage) {
    box.classList.add('app-icon__box--img');
    box.style.backgroundImage = `url("${app.iconImage}")`;
  } else if (iconStyle() === 'line' && APP_LINE[app.id]) {
    // 线条那套（iconsax Linear）：白底圆角块 + 黑色单线
    box.classList.add('app-icon__box--ln');
    box.innerHTML = APP_LINE[app.id];
  } else if (nativeIconsOn() && NATIVE_ICONS.has(app.id)) {
    // 2026-12-26 小雪：桌面图标换苹果原生风（图源 github.com/zagnut531/macOS-26-Icons，裁成方块 144px）
    box.classList.add('app-icon__box--native');
    if (app.id === 'calendar') {
      const d = new Date();
      box.classList.add('app-icon__box--cal');
      box.innerHTML = `<span class="nc-wk">${['周日','周一','周二','周三','周四','周五','周六'][d.getDay()]}</span><span class="nc-d">${d.getDate()}</span>`;
    } else box.innerHTML = `<img src="./assets/app-icons-native/${app.id}.png" alt="" draggable="false" decoding="async">`;
  } else if (appGlass(app.id)) {
    // 2026-12-24 全局换 Nucleo Glass 图标
    box.classList.add('app-icon__box--i58', 'app-icon__box--gi');
    box.innerHTML = appGlass(app.id);
  } else if (appIcon58(app.id)) {
    // 新加 App：按用户给的 58 Icons 反着来版出图（currentColor 跟随桌面主题）
    box.classList.add('app-icon__box--i58');
    box.innerHTML = appIcon58(app.id);
  } else if (appLineIcon(app.id)) {
    // 四件套线稿图标：CSS 变量上色，深色自动反色
    box.classList.add('app-icon__box--line');
    box.innerHTML = appLineIcon(app.id);
  } else {
    // 功能图标集运用到桌面与 Dock；自定义图片图标优先，未收录的 App 回退原线性图标
    const ai = appIcon(app.id);
    if (ai) {
      box.classList.add('app-icon__box--glyph');
      if (ai.extra) box.classList.add('app-icon__box--glyph-extra');
      box.style.setProperty('--gx', ai.gx);
      box.style.setProperty('--gy', ai.gy);
    } else {
      box.innerHTML = legacyIcon(app.iconName || app.id);
    }
  }
  btn.append(box, el('div', { class: 'app-icon__name', text: app.name }));
  btn.addEventListener('click', () => openApp(app.id, ctx));
  if (inGrid) bindGridIconDrag(btn);
  return btn;
}

// ===== 桌面编辑模式：长按图标进入抖动，拖动排序（持久化），小组件入口占位 =====
const ORDER_KEY = 'desktopOrder';
let editing = false;
let dragEl = null;

// 应用市场：移除的 App 不上桌面（数据不删）；放到桌面的自定义 App 排在后面
function deskApps() {
  const hid = new Set(kvGet('hiddenApps', []) || []);
  return [...APPS.filter(a => !hid.has(a.id)), ...EXTRA_APPS];
}
async function loadCustomDesk() {
  try {
    const rows = ((await getAll('customApps')) || []).filter(a => a.onDesk && a.enabled !== false).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const { deskEntry } = await import('./apps/appmarket.js?v=20261227145938');
    EXTRA_APPS.splice(0, EXTRA_APPS.length, ...rows.map(deskEntry));
  } catch (_) {}
}
function getOrderedApps() {
  const order = kvGet(ORDER_KEY, null);
  if (!Array.isArray(order)) return deskApps();
  const sorted = deskApps().sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  return sorted;
}

function saveGridOrder() {
  // 当前页的图标顺序（拖动后）写回全局有序列表的对应位置，避免丢失其它页的 App
  const pageIds = [...$('#app-grid').querySelectorAll('.app-icon')].map(n => n.dataset.appId).filter(Boolean);
  const global = getOrderedApps().map(a => a.id);
  const start = appIndexOf(currentPage) * APPS_PER_PAGE;
  pageIds.forEach((id, i) => { if (start + i < global.length) global[start + i] = id; });
  kvSet(ORDER_KEY, global);
}

function enterEditMode() {
  if (editing) return;
  editing = true;
  $('#desktop').classList.add('is-editing');
}

function exitEditMode() {
  editing = false;
  dragEl = null;
  $('#desktop').classList.remove('is-editing');
}

function bindGridIconDrag(btn) {
  // 长按 0.5 秒进入编辑态并直接拿起；图标跟手走，经过别的图标时实时让位（像 iOS），松手存顺序
  let timer = null;
  let startX = 0, startY = 0, grabX = 0, grabY = 0, lastTarget = null;
  const cancelTimer = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const follow = (x, y) => {
    btn.style.transform = '';
    const r = btn.getBoundingClientRect();
    btn.style.transform = `translate(${x - grabX - r.left}px, ${y - grabY - r.top}px)`;
  };
  const pickUp = (e) => {
    const r = btn.getBoundingClientRect();
    grabX = e.clientX - r.left; grabY = e.clientY - r.top;
    dragEl = btn; lastTarget = null;
    btn.classList.add('is-dragging');
    try { btn.setPointerCapture(e.pointerId); } catch (_) {}
    try { navigator.vibrate?.(10); } catch (_) {}
  };
  const onDown = (e) => {
    if (e.button != null && e.button !== 0) return;
    startX = e.clientX; startY = e.clientY;
    if (editing) { pickUp(e); return; }
    timer = setTimeout(() => { timer = null; enterEditMode(); pickUp(e); }, 500);
  };
  const onMove = (e) => {
    if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) cancelTimer();
    if (!editing || dragEl !== btn) return;
    e.preventDefault?.();
    const grid = $('#app-grid');
    btn.style.visibility = 'hidden';
    const under = document.elementFromPoint(e.clientX, e.clientY);
    btn.style.visibility = '';
    const target = under && under.closest('.app-icon');
    if (target && target !== btn && target.parentElement === grid && target !== lastTarget) {
      lastTarget = target;
      const kids = [...grid.children];
      if (kids.indexOf(btn) < kids.indexOf(target)) target.after(btn); else target.before(btn);
    } else if (!target) lastTarget = null;
    follow(e.clientX, e.clientY);
  };
  const onUp = () => {
    cancelTimer();
    if (dragEl !== btn) return;
    btn.classList.remove('is-dragging');
    btn.style.transform = '';
    dragEl = null; lastTarget = null;
    saveGridOrder();
  };
  btn.addEventListener('pointerdown', onDown);
  btn.addEventListener('pointermove', onMove);
  btn.addEventListener('pointerup', onUp);
  btn.addEventListener('pointercancel', onUp);
  btn.addEventListener('touchmove', (e) => { if (dragEl === btn) e.preventDefault(); }, { passive: false });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  // 编辑态下点击图标不打开 App
  btn.addEventListener('click', (e) => { if (editing) e.stopPropagation(); }, true);
}

function bindEditBar() {
  const done = $('#edit-done');
  const add = $('#edit-addwidget');
  if (done) done.addEventListener('click', (e) => { e.stopPropagation(); exitEditMode(); });
  if (add) add.addEventListener('click', async (e) => {
    e.stopPropagation();
    // 长按桌面的「添加小组件」也走小组件库抽屉（2026-12-27）；加好后跳到小组件页，看它弹出来
    exitEditMode();
    try {
      // 在 App 页长按：小组件就放进当前这一页（放得下的话）；在小组件页：放进小组件页
      const onW = currentPage === widgetPageIndex(), here = currentPage;
      await DW.openAddSheet(document.getElementById('screen') || document.body, () => {
        if (onW) { if (!DW.widgetsOn()) DW.setCfg({ on: true }); renderPage(widgetPageIndex()); }
        else renderPage(here);
      }, { page: onW ? null : appIndexOf(here) });
    }
    catch (_) { toast('小组件暂不可用'); }
  });
  // 退出编辑态只有「完成」一个入口（遵守单一退出键规则）
}

// ===== 桌面真分页：每页 12 个 App（3 行 × 4 列），超出自动翻页 =====
const APPS_PER_PAGE = 12;
let currentPage = 0;
// 混排（2026-12-27）：某页放了小组件，这页能放的图标就少几个（小的占 4 格、整行的占 8 格）
const capOf = (p) => Math.max(0, APPS_PER_PAGE - DW.placedOn(p).reduce((n, it) => n + DW.cellsOf(it), 0));
function appPageCount() {
  let left = deskApps().length, p = 0;
  const lastW = Math.max(-1, ...DW.getCfg().items.filter(x => x.page != null).map(x => x.page));
  while ((left > 0 || p <= lastW) && p < 30) { left -= capOf(p); p++; }
  return Math.max(1, p);
}
const startOf = (ap) => { let n = 0; for (let i = 0; i < ap; i++) n += capOf(i); return n; };
// 小组件页：放最后一页（默认）或第一页（2026-12-26 可选）
function pageCount() { return appPageCount() + (DW.widgetsOn() ? 1 : 0); }
const widgetPageIndex = () => DW.widgetsOn() ? (DW.widgetsFirst() ? 0 : appPageCount()) : -1;
const appIndexOf = (p) => DW.widgetsFirst() ? p - 1 : p;   // 桌面页号 → App 页号
async function renderWidgetPage(grid) {
  grid.classList.add('is-widgets');
  let html = '';
  try { html = await DW.widgetPageHtml(); } catch (_) { html = '<div class="dw-page"></div>'; }
  if (currentPage !== widgetPageIndex()) return;
  const wasEdit = grid.querySelector('.dw-page.is-edit');
  grid.innerHTML = html;
  DW.bindWidgetPage(grid, {
    openApp: (id) => { if (!editing) openApp(id, ctx); },
    rerender: (keepEdit) => { const ed = keepEdit && grid.querySelector('.dw-page.is-edit'); renderPage(Math.min(currentPage, pageCount() - 1)); if (ed) setTimeout(() => grid.querySelector('.dw-page')?.classList.add('is-edit'), 60); },
    host: document.getElementById('screen') || document.body,
  });
  if (wasEdit) grid.querySelector('.dw-page')?.classList.add('is-edit');
}

function renderPage(pageIndex) {
  const total = pageCount();
  currentPage = Math.max(0, Math.min(pageIndex, total - 1));
  const grid = $('#app-grid');
  const pages = $('#pages');
  const isW = currentPage === widgetPageIndex();
  if (!isW || !grid.classList.contains('is-widgets')) grid.innerHTML = '';
  grid.classList.toggle('is-widgets', isW);
  if (isW) renderWidgetPage(grid);
  const ordered = isW ? [] : getOrderedApps();
  const ap = appIndexOf(currentPage);
  if (!isW) {
    const st = startOf(ap);
    ordered.slice(st, st + capOf(ap)).forEach(app => grid.append(renderIcon(app, '', { inGrid: true })));
    renderPlacedWidgets(grid, ap);
  }
  // 分页点按真实页数生成，点击切页
  pages.innerHTML = '';
  for (let i = 0; i < total; i++) {
    const dot = el('i', { class: i === currentPage ? 'active' : '' });
    dot.addEventListener('click', () => renderPage(i));
    pages.append(dot);
  }
}

// 放在 App 页里的小组件：固定在自己的格子上，图标自动绕开；编辑时能拖动换位置、点 × 移除
function renderPlacedWidgets(grid, ap) {
  for (const it of DW.placedOn(ap)) {
    const span = DW.spanOf(it);
    const w = el('div', { class: `dg-w dw-w dw-w--${span === 4 ? 'wide' : 'small'}` });
    w.dataset.wid = it.id;
    w.style.gridColumn = `${it.col} / span ${span}`;
    w.style.gridRow = `${it.row} / span 2`;
    w.innerHTML = `<span class="dw-del" data-del aria-label="移除">×</span>`;
    DW.itemHtml(it).then(h => { w.insertAdjacentHTML('afterbegin', h); });
    w.addEventListener('click', (e) => {
      if (e.target.closest('[data-del]')) { e.stopPropagation(); w.classList.add('is-gone'); window.fhBeep?.('widgetDel'); setTimeout(() => { DW.removeItem(it.id); renderPage(currentPage); }, 230); return; }
      if (editing || w._moved) { w._moved = false; return; }
      const t = DW.tapTarget(it.type); if (t) { window.pbMotion?.launchFrom?.(w.querySelector('.dw-card')); openApp(t, ctx); }
    });
    // 长按进编辑；编辑中拖动：松手时按左上角对齐到最近的格子，放得下就挪过去
    let lp = 0, d = null;
    w.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-del]')) return;
      if (!editing) { lp = setTimeout(() => { navigator.vibrate?.(10); enterEditMode(); }, 480); return; }
      const r = w.getBoundingClientRect(); d = { x: e.clientX, y: e.clientY, r, id: e.pointerId, on: false };
    });
    w.addEventListener('pointermove', (e) => {
      if (lp && Math.abs(e.movementX) + Math.abs(e.movementY) > 6) { clearTimeout(lp); lp = 0; }
      if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.on && Math.hypot(dx, dy) < 6) return;
      if (!d.on) { d.on = true; w.classList.add('is-drag'); try { w.setPointerCapture(d.id); } catch (_) {} }
      e.preventDefault(); w.style.transform = `translate(${dx}px,${dy}px) scale(1.04)`; d.dx = dx; d.dy = dy;
    });
    const up = () => {
      clearTimeout(lp); lp = 0; if (!d) return; const g = d; d = null; if (!g.on) return;
      w._moved = true; w.classList.remove('is-drag'); w.style.transform = '';
      const gr = grid.getBoundingClientRect(), cs = getComputedStyle(grid);
      const gapX = parseFloat(cs.columnGap) || 8, gapY = parseFloat(cs.rowGap) || 22;
      const colW = (gr.width + gapX) / 4;
      const icon = grid.querySelector('.app-icon'); const rowH = (icon ? icon.offsetHeight : g.r.height / 2) + gapY;
      // 拖出左右边缘：挪到上一页 / 下一页（有空位就放进去），跟着翻过去
      const cx = g.r.left + g.dx + g.r.width / 2;
      if (cx < gr.left + 6 || cx > gr.right - 6) {
        const to = ap + (cx < gr.left + 6 ? -1 : 1);
        const spot = to >= 0 ? DW.freeSpot(to, it, it.id) : null;
        if (spot && DW.moveTo(it.id, to, spot.row, spot.col)) { window.fhBeep?.('widgetAdd'); renderPage(DW.widgetsFirst() ? to + 1 : to); }
        else { window.fhBeep?.('key'); renderPage(currentPage); }
        return;
      }
      const col = Math.max(1, Math.min(4 - span + 1, Math.round((g.r.left + g.dx - gr.left) / colW) + 1));
      const row = Math.max(1, Math.min(DW.ROWS - 1, Math.round((g.r.top + g.dy - gr.top) / rowH) + 1));
      if (!DW.moveTo(it.id, ap, row, col)) window.fhBeep?.('key');
      renderPage(currentPage);
    };
    w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
    grid.append(w);
  }
}

function bindDesktopSwipe() {
  const surface = $('#desktop');
  let x0 = null, y0 = null;
  surface.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || editing || document.querySelector('.dw-page.is-edit')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  surface.addEventListener('touchend', (e) => {
    if (x0 == null || editing) return;
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    x0 = y0 = null;
    if (Math.abs(dx) < 50 || Math.abs(dy) > 40) return; // 只认明显的横向滑动
    renderPage(currentPage + (dx < 0 ? 1 : -1));
  }, { passive: true });
}

function renderDesktop() {
  const grid = $('#app-grid');
  const dock = $('#dock');
  renderPage(currentPage);
  dock.innerHTML = '';
  DOCK_IDS.forEach(id => {
    const app = getApp(id);
    if (app) dock.append(renderIcon(app));
  });

  // Dock 挂液态玻璃（当前态部件）
  dock.classList.add('learning-liquid');
  requestAnimationFrame(() => {
    try { createOptics(dock, { refract: 22, edge: 24, shine: 12, wobble: 14, radius: 26 }); } catch (_) {}
  });

  // 桌面小组件
  const widget = $('#widget');
  const card = el('div', { class: 'widget-card learning-liquid' });
  const content = el('div', { class: 'widget-card__content' });
  card.append(content);  // 内容单独放一层，避免刷新 innerHTML 时删掉玻璃 canvas
  widget.append(card);
  // 挂液态玻璃：等壁纸背景就绪后
  requestAnimationFrame(() => {
    try { createOptics(card, { refract: 20, edge: 20, shine: 12, wobble: 12 }); } catch (_) {}
  });
  // 顶部卡片可以挪进小组件页 / 隐藏（2026-12-26）：长按它弹出选项
  const syncHero = () => { widget.hidden = DW.heroInPage() || DW.heroHidden(); };
  syncHero();
  window.addEventListener('desk-widgets-changed', syncHero);
  {
    let lp = 0, sx = 0, sy = 0;
    card.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; clearTimeout(lp); lp = setTimeout(() => { navigator.vibrate?.(10); DW.openHeroSheet(document.getElementById('screen') || document.body, (w) => { if (w === 'page') renderPage(widgetPageIndex()); }); }, 520); });
    card.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 8) { clearTimeout(lp); lp = 0; } });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => card.addEventListener(ev, () => { clearTimeout(lp); lp = 0; }));
    card.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  function dateHtml() {
    const now = new Date();
    const h = now.getHours();
    const greet = h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
    return `
      <div class="widget-card__row">
        <div>
          <div class="widget-card__date">${now.getMonth()+1}月${now.getDate()}日 · ${['周日','周一','周二','周三','周四','周五','周六'][now.getDay()]}</div>
          <div class="widget-card__time">${String(h).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}</div>
          <div class="widget-card__hi">${greet}</div>
        </div>
        <div class="badge badge--dark"><span id="wp-status">检查连接…</span></div>
      </div>`;
  }
  async function update() {
    const mode = window.pbExtras?.getWidgetMode?.() || 'date';
    let html = dateHtml();
    if (mode !== 'date' && window.pbExtras?.widgetHtml) {
      try { html = await window.pbExtras.widgetHtml(mode); } catch (_) { /* 回退日期态 */ }
    }
    content.innerHTML = html;
    refreshStatus();
  }
  update();
  setInterval(update, 30_000);
  window.addEventListener('widget-mode-changed', () => update());
  const reWidgets = () => { if (currentPage === widgetPageIndex()) renderPage(currentPage); };
  window.addEventListener('desk-widgets-changed', () => renderPage(Math.min(currentPage, pageCount() - 1)));
  window.addEventListener('desktop-apps-changed', async () => { await loadCustomDesk(); renderPage(Math.min(currentPage, pageCount() - 1)); });
  loadCustomDesk().then(() => { if (EXTRA_APPS.length) renderPage(currentPage); });
  window.addEventListener('character-state-changed', reWidgets);
}

async function refreshStatus() {
  const node = $('#wp-status');
  if (!node) return;
  try {
    const ready = chatReady(await getConfig());
    node.textContent = ready ? '模型已就绪' : '待配置';
  } catch (_) { node.textContent = '待配置'; }
}

function startClock() {
  const lockTime = $('#lock-time');
  const lockDate = $('#lock-date');
  const tick = () => {
    const n = new Date();
    const hh = String(n.getHours()).padStart(2, '0');
    const mm = String(n.getMinutes()).padStart(2, '0');
    lockTime.textContent = `${hh}:${mm}`;
    lockDate.textContent = `${n.getFullYear()}年${n.getMonth()+1}月${n.getDate()}日 · ${['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][n.getDay()]}`;
  };
  tick();
  setInterval(tick, 10_000);
}

function setupLockscreen() {
  const ls = $('#lockscreen');
  $('#lock-quote').textContent = kvGet('lockQuote', QUOTES[Math.floor(Math.random() * QUOTES.length)]);
  const unlock = () => {
    if (ls.classList.contains('is-unlocked')) return;
    ls.classList.add('is-unlocked');
    setTimeout(() => { ls.style.display = 'none'; }, 520);
  };
  ls.addEventListener('click', unlock);
  // 允许点击屏幕任意处解锁（锁屏覆盖层本身已铺满）
}

function bindGlobal() {
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') goHome(); });
  // 尺寸变化时刷新玻璃
  window.addEventListener('resize', () => requestAnimationFrame(() => refreshAll()));
}

function startReminders() {
  startReminderLoop(
    () => getAll('reminders'),
    async (r, next) => { await put('reminders', { ...r, nextDue: next, updatedAt: Date.now() }); }
  );
}

async function boot() {
  try {
    await openDB();
    applyWallpaper(kvGet('wallpaper', 'light'));
    applyGlass();
    await applyDeskWp();
    applyIconSize();   // 还原美化页设置的图标大小（桌面 + Dock）
    renderDesktop();
    bindEditBar();
    bindDesktopSwipe();
    initLockscreen();
    window.pbLock.openCamera = () => openApp('album', ctx);
    bindGlobal();
    startReminders();
    window.fhBeep = (kind) => sound.play(kind);   // 全局提示音（支持上传，聊天发送/接收调用）
    import('./system/letters.js?v=20261227145938').then(m => m.startLetters()).catch(() => {}); // 慢递：到点送信 / TA 回信
    // iOS Safari 需要有 touchstart 监听，:active 才会在手指按下时立刻生效（press feedback, css/press.css）
    document.addEventListener('touchstart', () => {}, { passive: true });
    import('./liquid-glass.js?v=20261227145938').catch(() => {}); // 液态玻璃：开关 + 导航镜片
    import('./motion-gestures.js?v=20261227145938').then(m => m.initEdgeBack()).catch(() => {}); // 侧滑返回 / 景深弹层 / 共享元素转场
    import('./system/quick-setup.js?v=20261227145938').then(m => m.maybeAutoOpen(ctx)).catch(() => {}); // 首次引导：三步配好接口
    import('./system/push-client.js?v=20261227145938').then(m => m.initPush()).catch(() => {}); // 后台推送：取回 Worker 写的消息 + 定时同步
    startProactive();   // 角色主动发信息：每分钟检查一次（不连酒馆）
    import('./apps/chat/call-incoming.js?v=20261227145938').then(m => m.startCallbackReminders()).catch(() => {}); // 「提醒我」回电横幅
    initMsgPopup((id) => openApp(id, ctx));  // 消息弹窗：AI 来信时若不在该聊天页，弹玻璃横幅
    import('./music-float.js?v=20261227145938').then(m => m.initMusicFloat((id) => openApp(id, ctx))).catch(() => {});
    initEventBridge((id) => openApp(id, ctx)); // 角色动态（朋友圈/日记/日程）→ 横幅 + 桌面角标
    initInnerLogic();       // 内心逻辑引擎：契约 / 容错解析 / 状态链 / 状态区 / 补提 / 心声档案
    initInnerArchiveUI();   // 内心档案弹层（自创 UI，不改已有界面）
    import('./system/qqmusic.js?v=20261227145938').then(m => m.loggedIn() && m.refreshSession()).catch(() => {}); // QQ 音乐 sealed 会话续期
    import('./push-nav.js?v=20261227145938').then(m => m.initPushNav()).catch(() => {}); // App 推入过渡
    initSakuga();           // sakuga-vfx：成功 Toast / 普通确认弹窗 / 好感升级
    initStateRound();       // 每轮状态面板：后台任务 + 数值规则 + 档位 + 防重复 + 时间规则
    initAppThoughtBridge(); // 全 App 第一人称心声：标记扫描 + 本地折句 + 保存钩子
    initStatusSandbox();    // 状态区 custom 档的 HTML 沙盒 iframe
    initGroupEngine();      // 群聊 / @成员 / 导演提示 / 对话流调度
    initMessageEffects();   // Tapback / 转发 / 屏幕特效 / 重试版本
    initRegexScopes();      // 正则按 [1]输入 [2]输出 [5]世界书 [6]思维链 分派
    initPushService();      // 推送服务 / 发件箱 / 预览拆分
    // 状态面板：把已存焦虑值预热进内存，供概率翻倍判定同步读取
    primeAnxiety(await allStates());
    // 状态面板：长时间不互动的被动衰减（每天 -2~-5，开机算一次）
    decayStates().catch(() => {});
    // 开机动画：每次打开都播，点击进入后露出锁屏
    initChrome();
  } catch (err) {
    console.error(err);
    toast('初始化失败：' + err.message, 5000);
  }
}

boot();

// transitions.dev toggle：用户拨过的开关才加 is-init，播回弹（首屏不抖）
document.addEventListener('change', (e) => { const sw = e.target?.closest?.('.switch'); if (sw) sw.classList.add('is-init'); }, true);
