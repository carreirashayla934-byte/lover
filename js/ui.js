// DOM 工具 + SVG 图标库 + toast / dialog
// ICONS 是 App 桌面图标专用旧表（legacyIcon），其余界面图标统一走 64 Icons 去重库。
import { icon64 } from './ui-icons-64.js?v=20261226132427';
import { icon58 } from './ui-icons-58.js?v=20261226132427';

export const $  = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  (Array.isArray(children) ? children : [children]).forEach(c => {
    if (c == null) return;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  });
  return node;
}

export function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}

// ---------- SVG 图标库 ----------
const P = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const ICONS = {
  chat:     P('<path d="M21 11.5a8.4 8.4 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.4 8.4 0 01-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.4 8.4 0 013.8-.9h.5a8.5 8.5 0 018 8v.5z"/>'),
  settings: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.34 1.88l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.7 1.7 0 00-1.88-.34 1.7 1.7 0 00-1 1.55V21a2 2 0 01-4 0v-.09a1.7 1.7 0 00-1.1-1.55 1.7 1.7 0 00-1.88.34l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.7 1.7 0 004.6 15a1.7 1.7 0 00-1.55-1H3a2 2 0 010-4h.09A1.7 1.7 0 004.6 8.9a1.7 1.7 0 00-.34-1.88l-.06-.06a2 2 0 012.83-2.83l.06.06A1.7 1.7 0 008.97 4.6 1.7 1.7 0 0010 3.05V3a2 2 0 014 0v.09a1.7 1.7 0 001 1.55 1.7 1.7 0 001.88-.34l.06-.06a2 2 0 012.83 2.83l-.06.06a1.7 1.7 0 00-.34 1.88V9a1.7 1.7 0 001.55 1H21a2 2 0 010 4h-.09a1.7 1.7 0 00-1.51 1z"/>'),
  notes:    P('<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>'),
  memory:   P('<path d="M12 2a5 5 0 015 5v1a4 4 0 011 7.9V18a3 3 0 01-3 3H9a3 3 0 01-3-3v-2.1A4 4 0 017 8V7a5 5 0 015-5z"/><path d="M9 21v-3M15 21v-3"/>'),
  backup:   P('<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>'),
  calendar: P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>'),
  camera:   P('<path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/>'),
  send:     P('<path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>'),
  plus:     P('<path d="M12 5v14M5 12h14"/>'),
  back:     P('<path d="M19 12H5M12 19l-7-7 7-7"/>'),
  home:     P('<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>'),
  chevron:  P('<path d="M9 18l6-6-6-6"/>'),
  search:   P('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
  bell:     P('<path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M13.7 21a2 2 0 01-3.4 0"/>'),
  user:     P('<path d="M20 21a8 8 0 00-16 0"/><circle cx="12" cy="7" r="4"/>'),
  clock:    P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  trash:    P('<path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>'),
  check:    P('<path d="M20 6L9 17l-5-5"/>'),
  close:    P('<path d="M18 6L6 18M6 6l12 12"/>'),
  edit:     P('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>'),
  sun:      P('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  info:     P('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  link:     P('<path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/>'),
  sparkle:  P('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.7 1.3L21 19l-1.3.7L19 21l-.7-1.3L17 19l1.3-.7z"/>'),
  phone:    P('<path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 2 .7 2.9a2 2 0 01-.5 2.1L8.1 9.9a16 16 0 006 6l1.2-1.2a2 2 0 012.1-.5c.9.3 1.9.6 2.9.7a2 2 0 012 2z"/>'),
  play:     P('<polygon points="6 3 20 12 6 21 6 3"/>'),
  pause:    P('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>'),
  music:    P('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
  download: P('<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>'),
  upload:   P('<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>'),
  doc:      P('<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>'),
  pin:      P('<path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>'),
  refresh:  P('<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0115-6.7L21 8M3 22v-6h6"/><path d="M21 12a9 9 0 01-15 6.7L3 16"/>'),
  heart:    P('<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 00-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 000-7.8z"/>'),
  bolt:     P('<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>'),
  hash:     P('<path d="M4 9h16M4 15h16M10 3L8 21M16 3l-2 18"/>'),
  smile:    P('<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>'),
  star:     P('<path d="M12 2l3 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8 5.9 21l1.2-6.9-5-4.9 6.9-1z"/>'),
  refreshx: P('<path d="M20 11a8 8 0 10-2.3 5.7M20 5v6h-6"/>'),
  moon:     P('<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>'),
  logout:   P('<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>'),
  shield:   P('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
  dots:     P('<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>'),
  checklist:P('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 9l1.5 1.5L12 8M8 15h8"/>'),
  mask:     P('<path d="M4 5h16v6a8 8 0 01-16 0z"/><path d="M9 11h.01M15 11h.01M9 15s1 1.5 3 1.5 3-1.5 3-1.5"/>'),
};
// 界面 UI 图标：58 Icons 反着来版，旧调用名保持不变
export const icon = (name) => icon58(name);
// 设置 App 专用：双色线条（Solar Line Duotone）
import { DUO as __DUO } from './ui-icons-line.js?v=20261226132427';
export const iconDuo = (name) => __DUO[name] || icon58(name);
// 讯息 App 专用：继续用 64 Icons 去重库，外观一格都不变
export { icon64 };
// App 桌面图标专用：保持原样，不随 UI 图标重绘
export const legacyIcon = (name) => ICONS[name] || ICONS.info;

// ---------- 数字跳入（transitions.dev number pop-in）----------
// el 的文字换成 text，逐位弹入；末两位依次错开。值没变就只写文字不动。
export function popDigits(target, text) {
  if (!target) return;
  text = String(text);
  if (target.dataset.digits === text) return;
  const first = target.dataset.digits === undefined;
  target.dataset.digits = text;
  if (first) { target.textContent = text; return; }
  const g = document.createElement('span'); g.className = 't-digit-group';
  const cs = [...text];
  cs.forEach((ch, i) => { const s = document.createElement('span'); s.className = 't-digit'; s.textContent = ch;
    if (i === cs.length - 2) s.dataset.stagger = '1'; else if (i === cs.length - 1) s.dataset.stagger = '2'; g.append(s); });
  target.replaceChildren(g); void g.offsetHeight; g.classList.add('is-animating');
}

// ---------- Toast ----------
// kind 可选：'error' 抖动提示 / 'success' 对勾弹入。不传则完全保持原样（向后兼容）。
export function toast(message, ms = 2200, kind = '') {
  // 「成功」这一刻交给 sakuga-vfx 的 Toast（美化里可关）；加载失败就走下面原样的提示条
  const sk = window.pbSakuga;
  if (kind === 'success' && sk?.sakugaOn()) { sk.sakugaToast(message, Math.max(1.6, ms / 1000)).catch(() => plainToast(message, ms, kind)); return; }
  plainToast(message, ms, kind);
}
function plainToast(message, ms, kind) {
  const layer = $('#toast-layer');
  if (!layer) return;
  const t = el('div', { class: kind ? `toast toast--${kind}` : 'toast' });
  if (kind === 'error') {
    // 错误：内容包一层 span，抖动只作用内层，避免与容器 toast-in 的 transform 冲突
    const s = el('span', { class: 'toast__shake', text: message });
    t.append(s);
  } else {
    t.textContent = message; // 成功/普通：纯文本，成功对勾由 ::before 绘制
  }
  // 连点时只留最新一条，不叠成一摞
  layer.querySelectorAll('.toast').forEach(o => o.remove());
  layer.append(t);
  setTimeout(() => {
    t.classList.add('is-out');
    setTimeout(() => t.remove(), 240);
  }, ms);
}

// ---------- Dialog ----------
export function confirmDialog({ title, body, confirmText = '确认', cancelText = '取消', extraText = null, danger = false }) {
  // 普通确认（非删除类、无第三个按钮）用 sakuga-vfx 的弹窗；删除类保持原来的安静弹窗
  const sk = window.pbSakuga;
  if (!danger && !extraText && sk?.sakugaOn()) return sk.sakugaConfirm({ title, body, confirmText, cancelText }).catch(() => plainConfirm({ title, body, confirmText, cancelText }));
  return plainConfirm({ title, body, confirmText, cancelText, extraText, danger });
}
function plainConfirm({ title, body, confirmText = '确认', cancelText = '取消', extraText = null, danger = false }) {
  return new Promise(resolve => {
    const layer = $('#dialog-layer');
    layer.innerHTML = '';
    const mask = el('div', { class: 'dialog-mask' });
    const bodyNode = el('div');
    bodyNode.innerHTML = body;
    const box = el('div', { class: 'dialog' }, [
      el('div', { class: 'dialog__title', text: title }),
      el('div', { class: 'dialog__body' }, bodyNode),
    ]);
    const actions = el('div', { class: 'dialog__actions' });
    // transitions.dev modal：先播缩回淡出（150ms）再清空
    let closed = false;
    const done = (val) => {
      if (closed) return; closed = true; resolve(val);
      layer.classList.remove('is-open'); layer.classList.add('is-closing');
      setTimeout(() => { layer.classList.remove('is-closing'); if (!layer.classList.contains('is-open')) layer.innerHTML = ''; }, 160);
    };
    const cancel = el('button', { class: 'btn btn--ghost', text: cancelText, onclick: () => done(false) });
    const ok = el('button', { class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`, text: confirmText, onclick: () => done(true) });
    actions.append(cancel, ok);
    if (extraText) {
      const extra = el('button', { class: 'btn btn--soft', text: extraText, onclick: () => done('extra') });
      actions.append(extra);
    }
    box.append(actions);
    layer.append(mask, box);
    layer.classList.add('is-open');
    mask.addEventListener('click', () => done(false));
  });
}
