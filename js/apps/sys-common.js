// js/apps/sys-common.js —— 体系层新增 App 的公共壳
// 沿用现有 appbar / app-body / 圆角令牌语汇，不重画已有界面。
import { el, icon, escapeHtml, toast } from '../ui.js?v=20261220033714';

export const V = '20261220033714';
export const fmt = t => { const d = new Date(Number(t) || Date.now()); return `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; };
export const dayKey = t => { const d = new Date(Number(t) || Date.now()); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
export const esc = escapeHtml || (s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
export const bar = root => root.parentElement.querySelector('.appbar');
export function actions(root, html = '') {
  const a = bar(root).querySelector('.appbar__actions');
  a.innerHTML = html; return a;
}
export function addBtn(root, name, title, cb) {
  const b = el('button', { class: 'icon-btn', title });
  b.innerHTML = icon(name);
  b.addEventListener('click', cb);
  bar(root).querySelector('.appbar__actions').append(b);
  return b;
}
export function empty(root, ico, title, sub) {
  root.innerHTML = `<div class="empty"><div class="empty__ico">${icon(ico)}</div><div class="empty__title">${esc(title)}</div><div class="empty__sub">${esc(sub)}</div></div>`;
}
export const sec = (t, s = '') => `<div class="sy-sec"><div class="sy-sec__t">${esc(t)}</div>${s ? `<p class="sy-sec__s">${esc(s)}</p>` : ''}</div>`;
export const chip = t => `<span class="sy-chip">${esc(t)}</span>`;
export const line = (k, v) => `<div class="sy-line"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
export const SYS = () => window.pbSystem;
export { toast };
