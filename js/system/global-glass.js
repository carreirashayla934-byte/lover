// 全局液态玻璃（2026-12-27，用户发来 yanceydaisy/liquid-glass-note 的技术指南 PDF）。
// 按指南的思路，用我们已有的开源库 js/vendor/liquid-glass（MIT，WebGL2）实现，不抄指南仓库的代码（它没给授权）：
//  - CSS 定义形（圆角/尺寸/层级照旧），WebGL 定义光（折射、高光、边缘）
//  - 所有玻璃共用同一张背景：桌面壁纸图片，按元素在屏幕上的位置裁切（库的 backdrop.anchor）
//  - 重点才上玻璃：Dock + 桌面小组件；低 tint、零 blur，让背景自己说话；高光左上强右下弱
//  - 生命周期：壁纸 / 小组件 / 翻页 / 尺寸 / 主题变了就 refresh；没壁纸、不支持 WebGL2、关掉开关 → 保留原来的 CSS 玻璃
// 开关 kv optics（默认开，美化 › 全局液态玻璃）。
import { kvGet } from '../store.js?v=20261227165922';

const MATERIAL = { refraction: 58, edgeReach: 0.16, edgeWidth: 0.22, dispersion: 1.6, frost: 0, backdropBlur: 0,
  body: 0.6, absorption: 0.4, tint: 0, rim: 0.26, reflection: 0.3, highlight: 0.4, lightAngle: 135, echo: 0.22, hairline: 0.85, hairWidth: 0.5, roundness: 0.47 };
let lg = null, seq = 0, img = null;

function wpUrl() {
  const bg = document.getElementById('wallpaper')?.style.backgroundImage || '';
  const m = bg.match(/url\("?(.*?)"?\)/); return m ? m[1] : '';
}

export async function mount() {
  const my = ++seq;
  const desk = document.getElementById('desktop'); if (!desk) return;
  try { lg?.destroy(); } catch (_) {} lg = null; desk.classList.remove('gg-on');
  const url = wpUrl();
  if (kvGet('optics', true) === false || !url) return;
  try {
    const { LiquidGlass } = await import('../vendor/liquid-glass/dom.js?v=20261227165922');
    if (my !== seq || !LiquidGlass.isSupported()) return;
    img = new Image(); img.src = url; await img.decode().catch(() => {});
    if (my !== seq || !img.naturalWidth) return;
    lg = new LiquidGlass(desk, {
      targets: '#dock, .dw-card',
      backdrop: { source: img, fit: 'cover', anchor: document.getElementById('wallpaper') || desk },
      material: MATERIAL, tint: 0, tintTone: 'light', fallback: 'none', maxDpr: 2,
    });
    await lg.ready;
    if (my !== seq) return;
    if (desk.getAttribute('data-liquid-glass') === 'webgl') desk.classList.add('gg-on');
  } catch (e) { console.warn('[glass] off', e); try { lg?.destroy(); } catch (_) {} lg = null; }
}

let t = 0;
export function refresh() { clearTimeout(t); t = setTimeout(() => { try { lg ? lg.refresh() : mount(); } catch (_) {} }, 60); }

export function init() {
  mount();
  window.pbGlass = { mount, refresh };
  window.addEventListener('desk-widgets-changed', () => setTimeout(mount, 120));
  window.addEventListener('resize', refresh);
  const desk = document.getElementById('desktop');
  // 翻页 / 拖动结束后，元素位置变了，重新对齐背景
  desk?.addEventListener('transitionend', refresh, true);
  desk?.addEventListener('pointerup', () => setTimeout(refresh, 380), true);
}
