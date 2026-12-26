// 轻量视图路由：打开 / 关闭 App，返回桌面，管理窗口栈。
import { getApp } from './registry.js?v=20261227030814';
import { $ } from './ui.js?v=20261227030814';

const windows = () => $('#windows');
const desktop = () => $('#desktop');
const stack = [];

// 开/关 App 的落点：桌面上这个 App 的图标（找不到就用屏幕中下方）
function aimAtIcon(win, id) {
  try {
    const phone = document.getElementById('phone') || document.body;
    const pr = phone.getBoundingClientRect();
    // 共享元素转场：点小组件打开时从那张卡片放大（motion-gestures.js launchFrom）
    const card = win.classList.contains('is-closing') || win.classList.contains('is-open') ? null : window.pbMotion?.takeOrigin?.();
    if (card) {
      const r = card.getBoundingClientRect();
      win.style.setProperty('--ox', (r.left + r.width / 2 - pr.left) + 'px');
      win.style.setProperty('--oy', (r.top + r.height / 2 - pr.top) + 'px');
      win.style.setProperty('--s0', Math.max(.2, Math.min(.9, r.width / pr.width)).toFixed(3));
      win.classList.add('from-card');
      setTimeout(() => win.classList.remove('from-card'), 700);
      return;
    }
    const box = [...document.querySelectorAll(`.app-icon[data-badge-id="${id}"] .app-icon__box`)].find(b => b.offsetParent && b.getBoundingClientRect().width);
    if (box) {
      const r = box.getBoundingClientRect();
      win.style.setProperty('--ox', (r.left + r.width / 2 - pr.left) + 'px');
      win.style.setProperty('--oy', (r.top + r.height / 2 - pr.top) + 'px');
      win.style.setProperty('--s0', Math.max(.12, Math.min(.4, r.width / pr.width)).toFixed(3));
    } else { win.style.removeProperty('--ox'); win.style.removeProperty('--oy'); win.style.setProperty('--s0', '.86'); }
  } catch (_) {}
}
function launch(win, first) {
  win.classList.remove('is-landed');
  win.classList.add('is-moving');
  if (first) win.classList.add('is-entering');
  clearTimeout(win._landT);
  requestAnimationFrame(() => requestAnimationFrame(() => win.classList.add('is-open')));
  win._landT = setTimeout(() => { win.classList.remove('is-moving'); win.classList.add('is-landed'); }, 520);
  if (first) setTimeout(() => win.classList.remove('is-entering'), 1200);
}

function makeWindow(app, ctx) {
  const win = document.createElement('div');
  win.className = 'window';
  win.dataset.app = app.id;
  win.innerHTML = `
    <div class="appbar">
      <button class="appbar__home" data-act="home" aria-label="回到桌面"></button>
      <div class="appbar__title">${app.name}</div>
      <div class="appbar__actions"></div>
    </div>
    <div class="app-body"></div>
  `;
  // 图标注入（避免 XSS，app.name 来自内部注册表）
  win.querySelector('[data-act="home"]').innerHTML = ctx.icon('home');
  win.querySelector('[data-act="home"]').addEventListener('click', () => ctx.goHome());
  // 统一退出（2026-12-26）：左上角「‹ 标题」点文字退出。主页回桌面；子页（小房子被藏起来时）点它等于右上角的「返回」
  win.querySelector('.appbar__title').addEventListener('click', () => {
    const bar = win.querySelector('.appbar');
    const home = bar.querySelector('[data-act="home"]');
    const back = bar.querySelector('.appbar__actions [title="返回"], .appbar__actions [aria-label="返回"]');
    if (home && home.style.display === 'none' && back) back.click(); else ctx.goHome();
  });

  const body = win.querySelector('.app-body');
  try {
    const result = app.render(body, ctx);
    if (result && typeof result.then === 'function') {
      result.catch(err => {
        body.innerHTML = `<div class="empty"><div class="empty__title">加载失败</div><div class="empty__sub">${String(err.message || err)}</div></div>`;
      });
    }
  } catch (err) {
    body.innerHTML = `<div class="empty"><div class="empty__title">加载失败</div><div class="empty__sub">${String(err.message || err)}</div></div>`;
  }
  return win;
}

export function openApp(id, ctx) {
  const app = getApp(id);
  if (!app) return;
  // 已打开则置顶
  const existing = windows().querySelector(`.window[data-app="${id}"]`);
  if (existing) {
    existing.style.zIndex = String(Date.now() % 100000);
    if (existing.classList.contains('is-parked') || existing.classList.contains('is-closing')) {
      // 后台保活的窗口：直接拿回来，不重新渲染（2026-12-22：打开应用不再每次重新加载）
      clearTimeout(existing._parkT);
      existing.classList.remove('is-parked', 'is-closing');
      { const pi = parked.indexOf(id); if (pi >= 0) parked.splice(pi, 1); }
      stack.push(id);
      desktop().classList.add('is-hidden');
      aimAtIcon(existing, id);
      launch(existing, false);
      existing.dispatchEvent(new CustomEvent('app:resume', { bubbles: true }));
    }
    return;
  }
  const win = makeWindow(app, ctx);
  win.style.zIndex = String(Date.now() % 100000);
  aimAtIcon(win, id);
  windows().append(win);
  stack.push(id);
  desktop().classList.add('is-hidden');
  launch(win, true);
}

const parked = [];          // 最近关掉、还留在后台的 App（最多 KEEP 个）
const KEEP = 8;
export function closeApp(id, opts = {}) {
  const win = windows().querySelector(`.window[data-app="${id}"]`);
  const idx = stack.lastIndexOf(id);
  if (idx >= 0) stack.splice(idx, 1);
  if (!win) return;
  clearTimeout(win._landT);
  win.classList.remove('is-landed', 'is-moving', 'is-entering');
  if (stack.length === 0) desktop().classList.remove('is-hidden');
  aimAtIcon(win, id);
  win.classList.remove('is-open');
  win.classList.add('is-closing');
  if (opts.destroy) {
    setTimeout(() => win.remove(), 400);
  } else {
    // 不销毁，停到后台；再打开时秒开，保留滚动位置和页面状态
    win._parkT = setTimeout(() => { win.classList.remove('is-closing'); win.classList.add('is-parked'); }, 400);
    const pi = parked.indexOf(id); if (pi >= 0) parked.splice(pi, 1);
    parked.push(id);
    while (parked.length > KEEP) {
      const old = parked.shift();
      windows().querySelector(`.window[data-app="${old}"]`)?.remove();
    }
  }
  if (stack.length === 0) desktop().classList.remove('is-hidden');
}

export function goHome() {
  [...stack].reverse().forEach(id => closeApp(id));
  stack.length = 0;
  desktop().classList.remove('is-hidden');
}

export function currentApps() { return [...stack]; }
