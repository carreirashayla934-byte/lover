// 液态玻璃动效（照用户给的提示词 01 底部导航 / 04 玻璃开关）
// 三段式：往哪拖 → 停住什么样 → 松手怎么收。美化 › 液态玻璃动效 可关（kv lgMotion，默认开）。
// 只做表现层：真正切换仍然交给原元素的 click，所有 app 原有逻辑不动。
import { kvGet } from './store.js?v=20261229040116';
import { glassSvg } from './glass-icons.js?v=20261229040116';

const on = () => kvGet('lgMotion', true) !== false;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ================= 04 玻璃开关 ================= */
const SW_SEL = 'label.switch, input.switch, .ui-toggle, .dm-switch, .rg-switch, .mini-switch';
let swBlockUntil = 0, swBypass = false;

function swParts(hit) {
  const host = hit.closest(SW_SEL);
  if (!host) return null;
  const input = host.matches('input') ? host : host.querySelector('input[type=checkbox]');
  const track = host.matches('label.switch') ? (host.querySelector('.track') || host)
    : host.matches('.rg-switch') ? (host.querySelector('span') || host) : host;
  const isOn = () => input ? input.checked : (host.hasAttribute('data-checked') || host.classList.contains('is-on'));
  return { host, input, track, isOn, clickEl: host };
}

function swStart(e) {
  if (!on() || e.button > 0) return;
  const p = swParts(e.target); if (!p) return;
  if (p.input && p.input.disabled) return;
  const box = p.host.closest('.window') || document.body;
  const br = box.getBoundingClientRect(), k = (br.width / (box.offsetWidth || br.width)) || 1;
  const R0 = p.track.getBoundingClientRect();
  if (R0.width < 20 || R0.height < 12) return;
  // 换算到 box 自己的坐标系（舞台可能被整体缩放/平移），叠层挂在窗口里而不是 body
  const r = { left: (R0.left - br.left) / k + box.scrollLeft, top: (R0.top - br.top) / k + box.scrollTop, width: R0.width / k, height: R0.height / k };
  r.right = r.left + r.width;
  const pad = Math.max(2, r.height * 0.1), d = r.height - pad * 2;
  const minX = r.left + pad + d / 2, maxX = r.right - pad - d / 2;
  const startOn = p.isOn();
  let cx = startOn ? maxX : minX;
  const onColor = startOn ? getComputedStyle(p.track).backgroundColor : '#34c759';

  const fill = document.createElement('div');
  fill.className = 'lg-sw-fill';
  Object.assign(fill.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: r.height / 2 + 'px' });
  fill.style.setProperty('--lg-on', onColor);
  const knob = document.createElement('div');
  knob.className = 'lg-sw-knob';
  Object.assign(knob.style, { width: d + 'px', height: d + 'px', top: (r.top + pad) + 'px', left: '0px' });
  box.append(fill, knob);
  p.track.classList.add('lg-sw-hide');
  const paint = () => {
    knob.style.translate = `${(cx - d / 2).toFixed(1)}px 0`;
    fill.style.setProperty('--lg-p', ((cx - r.left) / r.width * 100).toFixed(1) + '%');
  };
  paint();
  requestAnimationFrame(() => knob.classList.add('is-press'));   // 原地鼓起变透明

  const x0 = e.clientX; let moved = false;
  const move = (ev) => {
    if (Math.abs(ev.clientX - x0) > 4) moved = true;
    if (!moved) return;
    cx = clamp((startOn ? maxX : minX) + (ev.clientX - x0) / k, minX, maxX);
    paint();
  };
  const end = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    const want = moved ? cx > (minX + maxX) / 2 : !startOn;    // 轻点也能来回切；拖动看圆心过没过中点
    cx = want ? maxX : minX;
    knob.classList.add('is-settle'); fill.classList.add('is-settle');
    paint();
    knob.classList.remove('is-press');                          // 轻弹收圆恢复白色
    swBlockUntil = performance.now() + 700;                     // 吞掉随后浏览器自己的 click
    if (want !== startOn) {
      swBypass = true;
      try { p.clickEl.click(); } finally { swBypass = false; }
    }
    setTimeout(() => { p.track.classList.remove('lg-sw-hide'); knob.remove(); fill.remove(); }, 380);
  };
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

document.addEventListener('click', (e) => {
  if (swBypass || performance.now() > swBlockUntil) return;
  if (e.target.closest && e.target.closest(SW_SEL)) { e.preventDefault(); e.stopPropagation(); swBlockUntil = 0; }
}, true);

/* ================= 01 导航栏 / 分段：玻璃镜片 ================= */
const NAV_SEL = '.tabs, .mseg, .sy-tabs, .lt-nav, .dm-seg, .yyk-tabs, .tts-seg, .th-snav, .th-seg, .th-nav, .seg, .ph-seg, .lt-seg, .lm-seg, .jr-tabs, .ia-tabs, .gc-seg, .cs-fav-tabs, .lm-nav';
const ACT = /(^|\s)(active|is-active|is-on|on|sel|is-sel|selected|cur|current)(\s|$)/;
const items = (c) => [...c.children].filter(x => !x.classList.contains('lg-lens') && x.offsetWidth > 0);
const activeOf = (c) => items(c).find(x => ACT.test(x.className) || x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-current'));

function ensureLens(c) {
  let l = c.querySelector(':scope > .lg-lens');
  if (!l) {
    if (getComputedStyle(c).position === 'static') c.style.position = 'relative';
    c.classList.add('lg-nav');
    l = document.createElement('i'); l.className = 'lg-lens'; l.setAttribute('aria-hidden', 'true');
    c.prepend(l);
  }
  return l;
}
function placeLens(c, el, stretch) {
  const l = ensureLens(c);
  const cr = c.getBoundingClientRect(), r = el.getBoundingClientRect();
  const x = r.left - cr.left + c.scrollLeft, w = r.width;
  if (stretch) {                                                   // 点其他项：拉长滑过去
    const ox = parseFloat(l.dataset.x || x), ow = parseFloat(l.dataset.w || w);
    const L = Math.min(ox, x), R = Math.max(ox + ow, x + w);
    l.classList.add('is-move');
    l.style.cssText += `;width:${R - L}px;translate:${L}px 0`;
    setTimeout(() => { l.style.cssText += `;width:${w}px;translate:${x}px 0`; }, 140);
    setTimeout(() => l.classList.remove('is-move'), 560);
  } else {
    l.style.cssText += `;width:${w}px;translate:${x}px 0`;
  }
  l.style.top = (r.top - cr.top) + 'px'; l.style.height = r.height + 'px';
  l.dataset.x = x; l.dataset.w = w;
}
let dragging = null;
function scan() {
  if (!on()) { document.querySelectorAll('.lg-lens').forEach(l => l.remove()); return; }
  document.querySelectorAll(NAV_SEL).forEach(c => {
    if (c === dragging || !c.offsetParent || items(c).length < 2) return;
    const a = activeOf(c); if (!a) return;
    const l = c.querySelector(':scope > .lg-lens');
    const moved = l && Math.abs(parseFloat(l.dataset.x) - (a.getBoundingClientRect().left - c.getBoundingClientRect().left + c.scrollLeft)) > 2;
    placeLens(c, a, !!moved);
  });
}
const soon = () => { setTimeout(scan, 60); setTimeout(scan, 420); };

function navStart(e) {
  if (!on() || e.button > 0) return;
  const c = e.target.closest(NAV_SEL); if (!c || items(c).length < 2 || !activeOf(c)) return;
  const l = ensureLens(c);
  const cr = c.getBoundingClientRect();
  const its = items(c);
  let lastX = e.clientX, lastT = performance.now(), vel = 0, started = false, raf = 0;
  const w0 = parseFloat(l.dataset.w) || its[0].offsetWidth;
  const hot = (cx) => its.forEach(it => { const r = it.getBoundingClientRect(); it.classList.toggle('lg-hot', cx > r.left && cx < r.right); });
  const tick = () => {                                            // 停手：镜片留在指下并收窄
    vel *= 0.86;
    const s = clamp(Math.abs(vel) * 0.9, 0, 0.55);
    l.style.setProperty('--lg-sx', (1 + s).toFixed(3));
    l.style.setProperty('--lg-sy', (1 - s * 0.35).toFixed(3));
    l.style.setProperty('--lg-hl', clamp(vel * 40, -30, 30).toFixed(1) + '%');
    raf = requestAnimationFrame(tick);
  };
  const move = (ev) => {
    if (!started && Math.abs(ev.clientX - e.clientX) < 7) return;
    if (!started) { started = true; dragging = c; c.classList.add('lg-dragging'); l.classList.add('is-drag'); raf = requestAnimationFrame(tick); }
    const now = performance.now(), dt = Math.max(8, now - lastT);
    vel = vel * 0.5 + ((ev.clientX - lastX) / dt) * 0.5; lastX = ev.clientX; lastT = now;
    const x = clamp(ev.clientX - cr.left - w0 / 2 + c.scrollLeft, 0, c.scrollWidth - w0);
    l.style.cssText += `;width:${w0}px;translate:${x}px 0`;
    l.dataset.x = x;
    hot(ev.clientX);
  };
  const end = (ev) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    if (!started) { soon(); return; }
    cancelAnimationFrame(raf); dragging = null;
    c.classList.remove('lg-dragging'); l.classList.remove('is-drag');
    l.style.setProperty('--lg-sx', 1); l.style.setProperty('--lg-sy', 1); l.style.setProperty('--lg-hl', '0%');
    its.forEach(it => it.classList.remove('lg-hot'));
    const lx = parseFloat(l.dataset.x) + w0 / 2 + cr.left - c.scrollLeft;   // 松手才切页：吸向最近一项，稍越过再弹回
    let best = its[0], bd = 1e9;
    its.forEach(it => { const r = it.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - lx); if (d < bd) { bd = d; best = it; } });
    l.classList.add('is-snap');
    placeLens(c, best, false);
    setTimeout(() => l.classList.remove('is-snap'), 520);
    const block = (ce) => { ce.preventDefault(); ce.stopPropagation(); };
    c.addEventListener('click', block, { capture: true, once: true });     // 拖动结束那一下不算点击
    setTimeout(() => { c.removeEventListener('click', block, true); if (best !== activeOf(c)) best.click(); soon(); }, 40);
  };
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest) return;
  if (e.target.closest(SW_SEL)) swStart(e);
  else if (e.target.closest(NAV_SEL)) navStart(e);
}, true);
document.addEventListener('click', soon, true);
window.addEventListener('lg-motion-changed', scan);
setTimeout(scan, 800);

/* ================= 02 聊天 + 菜单：苹果信息式玻璃列表 ================= */
// 图标是自己画的彩色圆形 SVG（仿 iOS 信息 + 菜单的配色/造型，不搬苹果原图）
const PI = (bg, inner) => `<span class="ipm-ico ipm-draw${bg === 'transparent' ? ' ipm-bare' : ''}" style="background:${bg}"><svg viewBox="0 0 40 40" width="40" height="40">${inner}</svg></span>`;
const PLUS_ICONS = {
  image: PI('#fff', [0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => `<ellipse cx="20" cy="12" rx="4.2" ry="7.2" fill="${['#f5b335', '#f78d2e', '#ef4f5a', '#c35dbb', '#7b62d6', '#3f8de0', '#3cb8c4', '#78c74a'][i]}" opacity=".88" transform="rotate(${a} 20 20)"/>`).join('')),
  transfer: PI('linear-gradient(#5fd068,#2fb64a)', '<text x="20" y="27" text-anchor="middle" font-size="20" font-weight="700" fill="#fff" font-family="-apple-system,system-ui">¥</text>'),
  credp: PI('linear-gradient(#ff6b5e,#e7392d)', '<rect x="12" y="9" width="16" height="22" rx="3" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M12 15c4 3.5 12 3.5 16 0" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="20" cy="18.5" r="2.4" fill="#ffd34d"/>'),
  sticker: PI('transparent', '<defs><linearGradient id="ipmSt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9b6f5"/><stop offset="1" stop-color="#8fb4f2"/></linearGradient></defs><path d="M27 6a15 15 0 1 0 8 17A13 13 0 0 1 27 6z" fill="url(#ipmSt)"/><path d="M27 6c-3 7 0 15 8 17-6 1-11-4-8-17z" fill="#fff" opacity=".55"/>'),
  cvoice: PI('linear-gradient(#ff7a59,#ee4b36)', [10, 14, 18, 22, 26, 30].map((x, i) => { const h = [6, 12, 18, 14, 9, 5][i]; return `<rect x="${x - 1}" y="${20 - h / 2}" width="2.2" height="${h}" rx="1.1" fill="#fff"/>`; }).join('')),
  cmusic: PI('linear-gradient(#ff6f91,#f2365e)', '<path d="M17 27V12l11-2.5V24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><circle cx="14.5" cy="27" r="3.2" fill="#fff"/><circle cx="25.5" cy="24" r="3.2" fill="#fff"/>'),
  cloc: PI('linear-gradient(#5fd068,#2fb64a)', '<circle cx="20" cy="20" r="9" fill="#fff"/><circle cx="20" cy="20" r="5.2" fill="#2f7cf6"/>'),
  cfam: PI('linear-gradient(#ffb13b,#f78a1d)', '<rect x="9" y="12" width="22" height="16" rx="3" fill="#fff"/><rect x="9" y="16" width="22" height="3" fill="#f78a1d"/><path d="M16 25.5c-1.5-1-3-2-3-3.3a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 1.3-1.5 2.3-3 3.3z" fill="#f2365e"/>'),
  callvoice: PI('linear-gradient(#5fd068,#2fb64a)', '<path d="M14 10.5c1-.6 2.2-.3 2.8.7l1.6 2.8c.5.9.3 2-.5 2.6l-1.3 1c.9 2 2.6 3.7 4.6 4.6l1-1.3c.6-.8 1.7-1 2.6-.5l2.8 1.6c1 .6 1.3 1.8.7 2.8l-1 1.6c-.8 1.3-2.4 1.9-3.9 1.4-5.2-1.8-9.3-5.9-11.1-11.1-.5-1.5.1-3.1 1.4-3.9z" fill="#fff"/>'),
  callvideo: PI('linear-gradient(#5fd068,#2fb64a)', '<rect x="9" y="13" width="15" height="14" rx="3" fill="#fff"/><path d="M25 18l6-3.5v11L25 22z" fill="#fff"/>'),
  bg: PI('linear-gradient(135deg,#7cc6ff,#4f7df5 55%,#9b6cf0)', '<path d="M10 28l7-8 5 5 3-3 5 6z" fill="#fff" opacity=".95"/><circle cx="26" cy="14" r="3" fill="#fff"/>'),
  bgreset: PI('linear-gradient(#b8b8be,#8e8e93)', '<path d="M27 15a8 8 0 1 0 1 7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M28 9v6h-6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
};

// 换成 macOS 26 图标那套（github.com/zagnut531/macOS-26-Icons，和桌面原生图标同一套），红包苹果没有，保留自绘
const PIMG = (n) => `<span class="ipm-ico ipm-img"><img src="./assets/plus-icons/${n}.webp?v=2" alt="" draggable="false"></span>`;
Object.assign(PLUS_ICONS, { image: PIMG('photos'), transfer: PIMG('pass'), sticker: PIMG('sticker'), cvoice: PIMG('voice'), cmusic: PIMG('music'), cloc: PIMG('maps'), cfam: `<span class="ipm-ico ipm-img ipm-gl">${glassSvg('creditcards')}</span>`, callvoice: PIMG('phone'), callvideo: PIMG('facetime'), bg: PIMG('wallpaper'), bgreset: PIMG('settings') });

window.lgPlusMenu = function (mask, sheet, btn) {
  mask.classList.add('ipm-mask');
  sheet.classList.add('ipm');
  const list = sheet.querySelector('.menu-list');
  const its = [...sheet.querySelectorAll('.menu-item')];
  its.forEach((b, i) => {
    const ic = PLUS_ICONS[b.dataset.act];
    const old = b.querySelector(':scope > svg'); const label = b.querySelector('span:not(.ipm-ico)');
    if (ic) { if (old) old.remove(); b.insertAdjacentHTML('afterbegin', ic); }
    else if (old) { const w = document.createElement('span'); w.className = 'ipm-ico'; w.style.background = 'linear-gradient(#9fa3ab,#7d828c)'; old.replaceWith(w); w.append(old); }
    if (label) label.classList.add('ipm-label');
    b.style.setProperty('--i', its.length - 1 - i);        // 从下往上依次浮现
  });
  // 从 + 按钮的位置撑开
  const host = mask.getBoundingClientRect();
  if (btn) {
    const b = btn.getBoundingClientRect();
    sheet.style.setProperty('--ox', (b.left + b.width / 2 - host.left) + 'px');
    sheet.style.setProperty('--by', (host.bottom - b.top + 8) + 'px');
  }
  requestAnimationFrame(() => requestAnimationFrame(() => mask.classList.add('is-in')));
  // 关闭：沿原路缩回按钮
  const rawRemove = Element.prototype.remove;
  mask.remove = function () {
    if (mask.classList.contains('is-out')) return;
    mask.classList.remove('is-in'); mask.classList.add('is-out');
    setTimeout(() => rawRemove.call(mask), 300);
  };
  // 按住上下滑：亮条跟手，松开才选
  let hot = null, sy = 0, dragged = false;
  const at = (y) => its.find(b => { const r = b.getBoundingClientRect(); return y >= r.top && y <= r.bottom; });
  const set = (b) => { if (hot === b) return; hot?.classList.remove('is-hot'); hot = b; hot?.classList.add('is-hot'); if (b) navigator.vibrate?.(4); };
  list.addEventListener('pointerdown', (e) => { sy = e.clientY; dragged = false; set(at(e.clientY)); });
  list.addEventListener('pointermove', (e) => {
    if (!hot && !dragged) return;
    if (Math.abs(e.clientY - sy) > 6 && !dragged) {
      // 列表能滚时先滚：超出时只做亮条不拦滚动
      dragged = true;
    }
    if (dragged && list.scrollHeight <= list.clientHeight + 2) set(at(e.clientY));
    else if (dragged) set(null);
  });
  const up = () => {
    const b = hot; set(null);
    if (!(dragged && b)) return;
    b.click();
    const block = (ev) => { ev.stopPropagation(); ev.preventDefault(); };   // 吞掉随后的原生 click，免得触发两次
    sheet.addEventListener('click', block, true); setTimeout(() => sheet.removeEventListener('click', block, true), 80);
  };
  list.addEventListener('pointerup', up);
  list.addEventListener('pointercancel', () => set(null));
  list.addEventListener('pointerleave', () => { if (dragged) set(null); });
};
