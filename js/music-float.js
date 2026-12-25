// 全局悬浮播放器（2026-12-22 用户：能收能开、整个屏幕随意放、切歌有动画）
// 收起 = 小唱片；点一下展开成迷你播放器（封面、歌名、上一首/播放/下一首、收起、打开音乐）。
// 两种形态都能拖到屏幕任意位置（不再只吸左右两边），位置和展开状态都记住。
// 一起听时带上 TA 的头像；音乐 App 在最上层时隐藏；停止播放就消失。
import { P, subscribe, toggle, next, prev, stop } from './system/music-player.js?v=20261226044500';
import { kvGet, kvSet } from './store.js?v=20261226044500';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SV = d => `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">${d}</svg>`;
const I = {
  play: SV('<path d="M8 5.5v13l11-6.5z"/>'),
  pause: SV('<rect x="6.5" y="5" width="3.6" height="14" rx="1"/><rect x="13.9" y="5" width="3.6" height="14" rx="1"/>'),
  next: SV('<path d="M4.5 6v12l8.5-6zM13 6v12l8.5-6z"/>'),
  prev: SV('<path d="M19.5 6v12L11 12zM11 6v12l-8.5-6z"/>'),
  min: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 12h12"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 7l10 10M17 7 7 17"/></svg>',
  open: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5h5v5M19 5l-7 7M10 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/></svg>',
};
function topWindow() {
  let top = null, z = -1;
  document.querySelectorAll('.window:not(.is-closing)').forEach(w => { const v = Number(w.style.zIndex) || 0; if (v >= z) { z = v; top = w; } });
  return top;
}

export function initMusicFloat(openApp) {
  const host = document.getElementById('screen') || document.body;
  const box = document.createElement('div');
  box.className = 'pb-mf';
  box.innerHTML = `<button class="pb-mdisc" aria-label="展开播放器"></button>
    <div class="pb-mini" role="group" aria-label="迷你播放器">
      <div class="pb-mini__art"></div>
      <div class="pb-mini__txt"><div class="pb-mini__in"><b></b><span></span></div></div>
      <div class="pb-mini__ctl"><button data-m="prev" aria-label="上一首">${I.prev}</button><button data-m="toggle" aria-label="播放/暂停"></button><button data-m="next" aria-label="下一首">${I.next}</button></div>
      <div class="pb-mini__side"><button data-m="min" aria-label="收起">${I.min}</button><button data-m="open" aria-label="打开音乐">${I.open}</button><button data-m="close" aria-label="关闭播放器">${I.x}</button></div>
    </div>`;
  host.append(box);
  const disc = box.querySelector('.pb-mdisc'), mini = box.querySelector('.pb-mini');

  // 旧版只存 {side, y}：换算成自由坐标
  let pos = kvGet('musicFloatPos', null) || {};
  if (pos.x == null) pos = { x: pos.side === 'left' ? 0.03 : 0.97, y: pos.y ?? 0.62 };
  let open = !!kvGet('musicFloatOpen', false);
  let lastKey = '';

  function place() {
    const W = host.clientWidth || window.innerWidth, H = host.clientHeight || window.innerHeight;
    const w = box.offsetWidth || 58, h = box.offsetHeight || 58;
    const left = Math.min(W - w - 6, Math.max(6, pos.x * W - w / 2));
    const top = Math.min(H - h - 24, Math.max(44, pos.y * H - h / 2));
    box.style.left = left + 'px'; box.style.top = top + 'px';
  }
  function setOpen(v) {
    open = v; kvSet('musicFloatOpen', v);
    box.classList.toggle('is-open', v);
    requestAnimationFrame(place);
  }

  function paint() {
    const n = P.now;
    const top = topWindow();
    const musicOnTop = !!top && top.dataset.app === 'music';
    const show = !!n && !musicOnTop;
    box.classList.toggle('on', show);
    box.classList.toggle('spin', !!n && !n.paused);
    if (!n) { lastKey = ''; return; }
    mini.querySelector('[data-m="toggle"]').innerHTML = n.paused ? I.play : I.pause;
    const key = n.key + '|' + (P.room ? P.room.characterId : '') + '|' + (n.cover || '');
    if (key === lastKey) return;
    const songChanged = lastKey && lastKey.split('|')[0] !== n.key;
    const dir = songChanged ? (box.dataset.dir || 'next') : '';
    lastKey = key;
    const R = P.room;
    const lab = n.cover ? `<img src="${esc(n.cover)}" alt="">` : `<span>${esc((n.title || '♪').slice(0, 6))}</span>`;
    const who = R ? `<i class="pb-mdisc__who">${R.avatar ? `<img src="${esc(R.avatar)}" alt="">` : esc((R.name || '?').slice(0, 1))}</i>` : '';
    disc.innerHTML = `<b class="pb-mdisc__lab">${lab}</b>${who}`;
    disc.title = R ? `和 ${R.name} 一起听《${n.title}》` : `正在放《${n.title}》`;
    const art = mini.querySelector('.pb-mini__art');
    art.innerHTML = n.cover ? `<img src="${esc(n.cover)}" alt="">` : `<span>${esc((n.title || '♪').slice(0, 2))}</span>`;
    const inner = mini.querySelector('.pb-mini__in');
    inner.querySelector('b').textContent = n.title || '';
    inner.querySelector('span').textContent = R ? `与 ${R.name} 一起听` : (n.artist || '');
    // 切歌动画：封面和歌名从切歌方向滑进来，唱片翻一下
    if (dir) {
      for (const elx of [art, inner, disc]) {
        elx.classList.remove('mf-in-next', 'mf-in-prev'); void elx.offsetWidth;
        elx.classList.add(dir === 'prev' ? 'mf-in-prev' : 'mf-in-next');
      }
    }
    box.dataset.dir = '';
  }

  mini.addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    e.stopPropagation();
    const a = b.dataset.m;
    if (a === 'toggle') toggle();
    else if (a === 'next') { box.dataset.dir = 'next'; next(1); }
    else if (a === 'prev') { box.dataset.dir = 'prev'; prev(); }
    else if (a === 'min') setOpen(false);
    else if (a === 'open') openApp('music');
    else if (a === 'close') { setOpen(false); stop(); } // 停止播放，播放器整个消失
  });

  // 拖动：整块拖，松手停在原地（不吸边）；没拖动 = 点击
  let drag = null;
  box.addEventListener('pointerdown', e => {
    if (e.target.closest('.pb-mini [data-m]')) return;
    const r = box.getBoundingClientRect();
    drag = { x0: e.clientX, y0: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false, rect: host.getBoundingClientRect() };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
    if (!drag.moved) { drag.moved = true; box.classList.add('is-drag'); drag.w = box.offsetWidth; drag.h = box.offsetHeight; drag.l0 = box.offsetLeft; drag.t0 = box.offsetTop; }
    // 拖动只改 transform（合成层），不改 left/top，不触发重排；松手再落位
    const W = drag.rect.width, H = drag.rect.height;
    const L = Math.min(W - drag.w - 6, Math.max(6, e.clientX - drag.rect.left - drag.ox));
    const T = Math.min(H - drag.h - 24, Math.max(44, e.clientY - drag.rect.top - drag.oy));
    drag.L = L; drag.T = T;
    if (!drag.raf) drag.raf = requestAnimationFrame(() => { if (drag) { drag.raf = 0; box.style.transform = `translate3d(${drag.L - drag.l0}px, ${drag.T - drag.t0}px, 0)`; } });
  });
  const end = e => {
    if (!drag) return;
    const d = drag; drag = null;
    box.classList.remove('is-drag');
    if (!d.moved) {
      // 点唱片 = 展开；点迷你播放器空白处 = 打开音乐
      if (!open) setOpen(true); else if (e.target.closest('.pb-mini__art, .pb-mini__txt')) openApp('music');
      return;
    }
    if (d.raf) cancelAnimationFrame(d.raf);
    box.style.transform = ''; box.style.left = d.L + 'px'; box.style.top = d.T + 'px';
    const r = box.getBoundingClientRect();
    pos = { x: (r.left - d.rect.left + r.width / 2) / d.rect.width, y: (r.top - d.rect.top + r.height / 2) / d.rect.height };
    kvSet('musicFloatPos', pos);
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);

  subscribe(paint);
  window.addEventListener('resize', place);
  const wins = document.getElementById('windows') || host;
  let pq = 0; new MutationObserver(() => { if (!pq) pq = requestAnimationFrame(() => { pq = 0; paint(); }); }).observe(wins, { childList: true, subtree: false, attributes: true, attributeFilter: ['class', 'style'] });
  window.pbMusicFloat = { paint, open: () => setOpen(true), close: () => setOpen(false) };
  box.classList.toggle('is-open', open);
  paint(); requestAnimationFrame(place);
}
