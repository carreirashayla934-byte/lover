// 群聊 UI 小件：头像、群头像拼接、底部弹层、细线图标。
import { escapeHtml } from '../../../ui.js?v=20261222233000';

export const esc = escapeHtml;
const tone = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 'g' + (h % 5 + 1); };

export function avatar(m, size = 36, shape = 'circle') {
  const nm = m?.name || '?';
  const inner = m?.avatar ? `<img src="${esc(m.avatar)}" alt="">` : esc(nm.slice(0, 1));
  return `<span class="gc-av gc-av--${shape} ${m?.avatar ? '' : tone(nm)}" style="--s:${size}px">${inner}</span>`;
}

/** 群头像：自定义整图，否则前 4 位成员 2×2 拼接 */
export function groupAvatar(g, members = [], size = 44) {
  if (g?.avatar) return `<span class="gc-gav" style="--s:${size}px"><img src="${esc(g.avatar)}" alt=""></span>`;
  const cells = Array.from({ length: 4 }, (_, i) => members[i]).map(m => !m ? '<i></i>'
    : m.avatar ? `<i><img src="${esc(m.avatar)}" alt=""></i>` : `<i class="${tone(m.name)}">${esc((m.name || '?').slice(0, 1))}</i>`).join('');
  return `<span class="gc-gav gc-gav--grid" style="--s:${size}px">${cells}</span>`;
}

/** 底部弹层：返回 { el, close }；inner 是 HTML，wire(el, close) 接线 */
export function sheet(host, title, inner, wire) {
  const mask = document.createElement('div');
  mask.className = 'gc-mask';
  mask.innerHTML = `<div class="gc-sheet" role="dialog" aria-modal="true">
    <div class="gc-sheet__bar"><b>${esc(title)}</b><button class="gc-x" data-gc-close aria-label="关闭">${IC.x}</button></div>
    <div class="gc-sheet__body">${inner}</div></div>`;
  host.append(mask);
  requestAnimationFrame(() => mask.classList.add('on'));
  const close = () => { mask.classList.remove('on'); setTimeout(() => mask.remove(), 220); };
  mask.addEventListener('click', (e) => { if (e.target === mask || e.target.closest('[data-gc-close]')) close(); });
  try { wire?.(mask.querySelector('.gc-sheet'), close); } catch (err) { console.error(err); }
  return { el: mask, close };
}

const sv = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const IC = {
  back: sv('<path d="M15 5l-7 7 7 7"/>'),
  more: sv('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  plus: sv('<path d="M12 5v14M5 12h14"/>'),
  send: sv('<path d="M4 12l16-8-6 16-2-7z"/>'),
  x: sv('<path d="M6 6l12 12M18 6L6 18"/>'),
  smile: sv('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c1 1.3 2.1 2 3.5 2s2.5-.7 3.5-2M9 9.5h.01M15 9.5h.01"/>'),
  mic: sv('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  image: sv('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8 8"/>'),
  pin: sv('<path d="M12 21s-6.5-6.1-6.5-11A6.5 6.5 0 0 1 18.5 10c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
  transfer: sv('<path d="M5 9h13l-3.5-3.5M19 15H6l3.5 3.5"/>'),
  packet: sv('<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M5 8.5c2.2 1.6 4.5 2.4 7 2.4s4.8-.8 7-2.4"/><circle cx="12" cy="11" r="1.6"/>'),
  vote: sv('<path d="M4 20h16M7 20V11M12 20V6M17 20v-6"/>'),
  relay: sv('<path d="M5 6h14M5 12h10M5 18h6"/><path d="M17 16l2 2 3-4"/>'),
  ooc: sv('<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4 3v-3h0A2 2 0 0 1 4 15z"/><path d="M9 9.5h6M9 12.5h3.5"/>'),
  push: sv('<path d="M5 12h12M13 6l6 6-6 6"/>'),
  idea: sv('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/>'),
  play: sv('<path d="M8 5.5v13l10-6.5z"/>'),
  lock: sv('<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
  edit: sv('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  trash: sv('<path d="M5 7h14M10 11v6M14 11v6M7 7l1 12h8l1-12M9.5 7V4.5h5V7"/>'),
  search: sv('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'),
  chev: sv('<path d="M9 5l7 7-7 7"/>'),
  users: sv('<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3 2.6-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M15.5 14.6c2.8-.1 4.4 1.3 5 4"/>'),
};

export const fmtListTime = (t) => {
  if (!t) return '';
  const d = new Date(t), n = new Date();
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  return (d.getMonth() + 1) + '/' + d.getDate();
};
export const fmtMsgTime = (t) => new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });

/** 读一张图片 → 压缩成 dataURL（群头像用） */
export function readImageAsDataUrl(file, max = 360) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => resolve(String(r.result || ''));
      img.src = String(r.result || '');
    };
    r.onerror = () => resolve('');
    r.readAsDataURL(file);
  });
}
export function compressToBlob(file, max = 1280, q = 0.82) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => { URL.revokeObjectURL(url); resolve(b || file); }, 'image/jpeg', q);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}
export function pickFile(accept = 'image/*') {
  return new Promise((resolve) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.style.display = 'none';
    document.body.append(i);
    i.addEventListener('change', () => { const f = i.files?.[0] || null; i.remove(); resolve(f); });
    i.click();
  });
}
