// 轻量视图路由：打开 / 关闭 App，返回桌面，管理窗口栈。
import { getApp } from './registry.js?v=20261220033714';
import { $ } from './ui.js?v=20261220033714';

const windows = () => $('#windows');
const desktop = () => $('#desktop');
const stack = [];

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
    return;
  }
  const win = makeWindow(app, ctx);
  win.style.zIndex = String(Date.now() % 100000);
  windows().append(win);
  stack.push(id);
  desktop().classList.add('is-hidden');
  requestAnimationFrame(() => requestAnimationFrame(() => win.classList.add('is-open')));
}

export function closeApp(id) {
  const win = windows().querySelector(`.window[data-app="${id}"]`);
  const idx = stack.lastIndexOf(id);
  if (idx >= 0) stack.splice(idx, 1);
  if (!win) return;
  win.classList.remove('is-open');
  win.classList.add('is-closing');
  setTimeout(() => win.remove(), 340);
  if (stack.length === 0) desktop().classList.remove('is-hidden');
}

export function goHome() {
  [...stack].reverse().forEach(id => closeApp(id));
  stack.length = 0;
  desktop().classList.remove('is-hidden');
}

export function currentApps() { return [...stack]; }
