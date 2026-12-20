// 全局悬浮小唱片：只要有歌在放（或暂停中），桌面和每个 App 上都浮着；
// 一起听时带上 TA 的头像；可拖到左右两边；点一下回到音乐（一起听中直接回房间）；
// 音乐 App 自己在最上层时隐藏（它有自己的小唱片）；停止播放就收起。
import { P, subscribe } from './system/music-player.js?v=20261220175500';
import { kvGet, kvSet } from './store.js?v=20261220175500';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function topWindow() {
  let top = null, z = -1;
  document.querySelectorAll('.window:not(.is-closing)').forEach(w => { const v = Number(w.style.zIndex) || 0; if (v >= z) { z = v; top = w; } });
  return top;
}

export function initMusicFloat(openApp) {
  const host = document.getElementById('screen') || document.body;
  const btn = document.createElement('button');
  btn.className = 'pb-mdisc';
  btn.setAttribute('aria-label', '正在播放');
  host.append(btn);

  let pos = kvGet('musicFloatPos', null) || { side: 'right', y: 0.62 };
  let lastKey = '';
  function place() {
    const H = host.clientHeight || window.innerHeight;
    const y = Math.min(H - 150, Math.max(70, pos.y * H));
    btn.style.top = y + 'px';
    btn.classList.toggle('is-left', pos.side === 'left');
  }
  function paint() {
    const n = P.now;
    const top = topWindow();
    const musicOnTop = !!top && top.dataset.app === 'music';
    const show = !!n && !musicOnTop;
    btn.classList.toggle('on', show);
    btn.classList.toggle('spin', !!n && !n.paused);
    if (!n) { lastKey = ''; return; }
    const key = n.key + '|' + (P.room ? P.room.characterId : '');
    if (key !== lastKey) {
      lastKey = key;
      const R = P.room;
      const lab = n.cover ? `<img src="${esc(n.cover)}" alt="">` : `<span>${esc((n.title || '♪').slice(0, 6))}</span>`;
      const who = R ? `<i class="pb-mdisc__who">${R.avatar ? `<img src="${esc(R.avatar)}" alt="">` : esc((R.name || '?').slice(0, 1))}</i>` : '';
      btn.innerHTML = `<b class="pb-mdisc__lab">${lab}</b>${who}`;
      btn.title = R ? `和 ${R.name} 一起听《${n.title}》` : `正在放《${n.title}》`;
    }
  }

  // 拖动：松手吸到最近的一边
  let drag = null;
  btn.addEventListener('pointerdown', e => {
    drag = { x0: e.clientX, y0: e.clientY, moved: false, rect: host.getBoundingClientRect() };
    btn.setPointerCapture(e.pointerId);
  });
  btn.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true; btn.classList.add('is-drag');
    btn.style.left = (e.clientX - drag.rect.left - 29) + 'px'; btn.style.right = 'auto';
    btn.style.top = (e.clientY - drag.rect.top - 29) + 'px';
  });
  const end = e => {
    if (!drag) return;
    const d = drag; drag = null;
    btn.classList.remove('is-drag');
    if (!d.moved) { openApp('music'); return; }
    const x = e.clientX - d.rect.left, y = e.clientY - d.rect.top;
    pos = { side: x < d.rect.width / 2 ? 'left' : 'right', y: y / d.rect.height };
    kvSet('musicFloatPos', pos);
    btn.style.left = ''; btn.style.right = '';
    place();
  };
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);

  subscribe(paint);
  window.addEventListener('resize', place);
  // 开关 App 会换最上层窗口
  const wins = document.getElementById('windows') || host;
  new MutationObserver(() => paint()).observe(wins, { childList: true, subtree: false, attributes: true, attributeFilter: ['style', 'class'] });
  window.pbMusicFloat = { paint };
  place(); paint();
}
