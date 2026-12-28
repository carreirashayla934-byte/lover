// 动效手势（2026-12-27，参考用户发的「苹果丝滑转场」四条）：
// ① 共享元素转场：点小组件打开 App 时，窗口从那张卡片的位置和大小放大出来（不是从图标）
// ③ 空间景深弹层：抽屉弹起时，后面的桌面 / App 同步缩到 0.92× 并压暗 34%；下拉抽屉时 1:1 联动回弹
// ④ 视差侧滑返回：从左边缘往右滑，当前页 1:1 跟手，底下那层以 0.3× 视差跟着走、从暗变亮；
//    App 里有子页面（有「返回」按钮）就退回上一页，没有就回桌面
// ② 卡片 3D 翻转在 chat.js / css 里（cc-flip-in）。只动 transform / opacity / filter，尊重「减少动态效果」。
import { closeApp } from './router.js?v=20261228174849';

const phone = () => document.getElementById('phone');
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// ---------- ③ 景深 ----------
let depthN = 0;
/** p: 0..1；drag=true 时不带过渡（跟手） */
export function depth(p, { drag = false } = {}) {
  const ph = phone(); if (!ph) return;
  ph.classList.toggle('depth-drag', !!drag);
  ph.style.setProperty('--depth', String(Math.max(0, Math.min(1, p))));
  ph.classList.toggle('has-depth', p > 0.001);
}
export function depthOpen() { depthN++; depth(1); }
const OPEN_SHEETS = '.dwg-mask:not(.is-out), .dw-mask.is-in, .qs-mask:not(.is-out)';
export function depthClose() {
  depthN = Math.max(0, depthN - 1);
  // 计数可能被别处直接删掉的弹层打乱：以屏幕上还剩不剩打开的抽屉为准
  if (!depthN || !document.querySelector(OPEN_SHEETS)) { depthN = 0; depth(0); }
}
// 弹层被直接 remove（没走 close）时也要恢复
new MutationObserver(() => { if (depthN && !document.querySelector(OPEN_SHEETS)) { depthN = 0; depth(0); } }).observe(document.getElementById('screen') || document.body, { childList: true });   // 只看 #screen 直接子节点，别监听整棵树（会卡）

// ---------- ① 共享元素：下一次 openApp 从这个元素放大 ----------
let origin = null;
export function launchFrom(el) { if (el) origin = { el, at: Date.now() }; }
export function takeOrigin() { const o = origin; origin = null; return o && Date.now() - o.at < 800 && o.el.isConnected ? o.el : null; }

// ---------- ④ 侧滑返回 ----------
const BACK_SEL = '[data-act="back"], [data-r="back"], [data-back], [aria-label="返回"], [title="返回"], .ph-back';
function visibleBack(win) {
  const pr = win.getBoundingClientRect();
  const cands = [...win.querySelectorAll(BACK_SEL)].filter(b => {
    if (b.closest('.appbar') || !b.offsetParent) return false;
    const r = b.getBoundingClientRect();
    if (!r.width || r.bottom < pr.top || r.top > pr.bottom || r.right < pr.left || r.left > pr.right) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit && (hit === b || b.contains(hit));
  });
  if (cands.length) return cands[cands.length - 1];
  // 统一顶栏：小房子藏起来时，右上角的「返回」就是子页返回
  const bar = win.querySelector('.appbar');
  const home = bar?.querySelector('[data-act="home"]');
  if (home?.hasAttribute('data-subback')) return home;   // App 自己把左上角换成了「返回」（例：记忆子页）
  const back = bar?.querySelector('.appbar__actions [title="返回"], .appbar__actions [aria-label="返回"]');
  return home && home.style.display === 'none' && back ? back : null;
}
function setT(el, v) { if (el) el.style.setProperty('transform', v, 'important'); }
function clearT(el) { if (el) { el.style.removeProperty('transform'); el.style.removeProperty('transition'); el.style.removeProperty('filter'); el.style.removeProperty('opacity'); el.style.removeProperty('visibility'); } }

export function initEdgeBack() {
  const wins = document.getElementById('windows'); if (!wins) return;
  let g = null;
  wins.addEventListener('pointerdown', (e) => {
    const win = e.target.closest('.window.is-open:not(.is-closing)'); if (!win) return;
    const wr = win.getBoundingClientRect();
    if (e.clientX - wr.left > 24) return;
    if (document.querySelector('.dwg-mask, .dw-mask, .qs-mask')) return;
    g = { win, x: e.clientX, y: e.clientY, t: performance.now(), w: wr.width, id: e.pointerId, on: false, dx: 0 };
  }, true);
  wins.addEventListener('pointermove', (e) => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
      if (dx < 10) return;
      g.on = true;
      g.back = visibleBack(g.win);
      // 底下那层：子页面用一层暗幕代替；回桌面用桌面；上一个 App 就用那个窗口
      const others = [...wins.querySelectorAll('.window.is-open:not(.is-closing)')].filter(w => w !== g.win).sort((a, b) => (+b.style.zIndex || 0) - (+a.style.zIndex || 0));
      g.under = g.back ? null : (others[0] || document.querySelector('.desktop'));
      if (g.under?.classList.contains('desktop')) phone()?.classList.add('edge-swiping');
      g.shade = document.createElement('div'); g.shade.className = 'edge-shade';
      g.win.before(g.shade);
      g.win.classList.add('is-edge');
      g.win.style.setProperty('transition', 'none', 'important');
      if (g.under) g.under.style.setProperty('transition', 'none', 'important');
      try { wins.setPointerCapture(g.id); } catch (_) {}
    }
    e.preventDefault();
    g.dx = Math.max(0, dx);
    const p = g.dx / g.w;
    setT(g.win, `translate3d(${g.dx}px,0,0)`);
    g.shade.style.opacity = String(0.34 * (1 - p));
    if (g.under) {
      setT(g.under, `translate3d(${(-0.3 * g.w * (1 - p)).toFixed(1)}px,0,0)`);
      g.under.style.setProperty('filter', `brightness(${(0.66 + 0.34 * p).toFixed(3)})`, 'important');
      g.under.style.setProperty('opacity', '1', 'important');
      g.under.style.setProperty('visibility', 'visible', 'important');
    }
  }, { passive: false });
  const end = () => {
    if (!g) return; const s = g; g = null; if (!s.on) return;
    const v = s.dx / Math.max(1, performance.now() - s.t);
    const go = s.dx > s.w * 0.33 || v > 0.55;
    const ease = 'transform .32s cubic-bezier(.2,.9,.25,1), filter .32s linear';
    s.win.style.setProperty('transition', ease, 'important');
    if (s.under) s.under.style.setProperty('transition', ease, 'important');
    s.shade.style.transition = 'opacity .32s linear';
    requestAnimationFrame(() => {
      if (go) {
        setT(s.win, `translate3d(${s.w}px,0,0)`); s.shade.style.opacity = '0';
        if (s.under) { setT(s.under, 'translate3d(0,0,0)'); s.under.style.setProperty('filter', 'brightness(1)', 'important'); }
      } else {
        setT(s.win, 'translate3d(0,0,0)'); s.shade.style.opacity = '0.34';
        if (s.under) { setT(s.under, `translate3d(${-0.3 * s.w}px,0,0)`); s.under.style.setProperty('filter', 'brightness(.66)', 'important'); }
      }
    });
    setTimeout(() => {
      s.shade.remove();
      if (go) {
        navigator.vibrate?.(6);
        if (s.back) {
          s.back.click();
          // 子页已经换掉：当前页从右边轻轻回到原位
          s.win.style.setProperty('transition', 'none', 'important'); setT(s.win, 'translate3d(24%,0,0)'); s.win.style.setProperty('opacity', '.6', 'important');
          requestAnimationFrame(() => requestAnimationFrame(() => { s.win.style.setProperty('transition', 'transform .3s cubic-bezier(.2,.9,.25,1), opacity .2s linear', 'important'); setT(s.win, 'translate3d(0,0,0)'); s.win.style.setProperty('opacity', '1', 'important');
            setTimeout(() => { clearT(s.win); s.win.classList.remove('is-edge'); }, 320); }));
        } else {
          s.win.style.setProperty('opacity', '0', 'important');
          closeApp(s.win.dataset.app);
          setTimeout(() => { clearT(s.win); s.win.classList.remove('is-edge'); }, 450);
        }
      } else { clearT(s.win); s.win.classList.remove('is-edge'); }
      if (s.under) clearT(s.under);
      phone()?.classList.remove('edge-swiping');
    }, reduced() ? 0 : 330);
  };
  wins.addEventListener('pointerup', end); wins.addEventListener('pointercancel', end);
}

window.pbMotion = { depth, depthOpen, depthClose, launchFrom, takeOrigin };
