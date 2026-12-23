// js/apps/sys-common.js —— 体系层新增 App 的公共壳
// 沿用现有 appbar / app-body / 圆角令牌语汇，不重画已有界面。
import { el, icon, escapeHtml, toast } from '../ui.js?v=20261224031500';

export const V = '20261224031500';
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

/** 多 AI：从 Chats 里的角色中选一个（只有一个就直接返回它）。 */
export async function pickRole(title = '选一个角色', host = null) {
  const { listRoster } = await import('../system/app-engine.js?v=20261224031500');
  const ppl = await listRoster();
  if (ppl.length <= 1) return ppl[0] || null;
  return new Promise(resolve => {
    const mask = el('div', { class: 'tac-sheet' });
    const card = el('div', { class: 'tac-sheet__card' });
    card.innerHTML = `<div class="tac-sheet__h">${esc(title)}</div>`;
    ppl.forEach(p => {
      const row = el('div', { class: 'tac-sheet__row' });
      row.innerHTML = `${icon('user')}<span>${esc(p.name || '未命名')}</span>`;
      row.addEventListener('click', () => { mask.remove(); resolve(p); });
      card.append(row);
    });
    const all = el('button', { class: 'tac-sheet__close', text: '每个人都来' });
    all.addEventListener('click', () => { mask.remove(); resolve('all'); });
    const cancel = el('button', { class: 'tac-sheet__close', text: '取消' });
    cancel.style.marginTop = '8px';
    cancel.addEventListener('click', () => { mask.remove(); resolve(null); });
    card.append(all, cancel);
    mask.append(card);
    mask.addEventListener('click', e => { if (e.target === mask) { mask.remove(); resolve(null); } });
    (host?.closest?.('.window') || document.getElementById('phone') || document.body).append(mask);
  });
}
export async function roster() { const { listRoster } = await import('../system/app-engine.js?v=20261224031500'); return listRoster(); }
