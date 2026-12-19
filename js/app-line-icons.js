// 四件套 UI 图标 · 最终修复版：世界书 / 相册 / 通话 / 音乐。
// 形状按用户给的 SVG 原样保留；颜色不写死，交给 css/app-line-icons.css 的 .k/.g/.kf 与变量控制。
// 这四枚走内联 SVG（CSS 上色），其余 App 仍是雪碧截切，互不影响。

const WORLD = `<svg viewBox="0 0 24 24">
  <path class="g" d="M5 6.8C5 5.6 6 4.6 7.2 4.6h9.6c1.2 0 2.2 1 2.2 2.2v9.4c0 1.6-1.3 2.8-2.8 2.8H7.2C6 19 5 18 5 16.8V6.8z"/>
  <path class="k" d="M9 4.8v7.5l2.2-1.5 2.2 1.5V4.8"/>
  <path class="g" d="M8 17h8"/>
</svg>`;

const ALBUM = `<svg viewBox="0 0 24 24">
  <rect class="g" x="4.8" y="5.4" width="14.4" height="13.4" rx="3.6"/>
  <path class="g" d="M6.6 15.6l3.6-3.8 2.6 2.4"/>
  <path class="k star-thin" d="M15 9.2l.8 1.6 1.7.2-1.2 1.2.3 1.7-1.6-.8-1.6.8.3-1.7-1.2-1.2 1.7-.2.8-1.6z"/>
</svg>`;

const CALL = `<svg viewBox="0 0 24 24">
  <path class="g" d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" transform="translate(1.5 1.5) scale(0.83)"/>
  <path class="k" d="M15.2 6.2a4.6 4.6 0 0 1 2.6 2.6"/>
  <circle class="kf" cx="14.2" cy="9.2" r="1.2"/>
</svg>`;

// 用户贴的「音乐：耳机声波」在 M5 11a7 7 0 0 1 14 0v2.5a2.5 2.5 0 0 1 处截断，
// 按同一语汇补完：开口头梁 + 对称圆润耳罩（灰），中间三条声波（黑）。
const MUSIC = `<svg viewBox="0 0 24 24">
  <path class="g" d="M5 11a7 7 0 0 1 14 0"/>
  <rect class="g" x="4" y="11.2" width="3.4" height="7" rx="1.7"/>
  <rect class="g" x="16.6" y="11.2" width="3.4" height="7" rx="1.7"/>
  <path class="k" d="M9.7 14.2v2.4M12 13.2v4.4M14.3 14.2v2.4"/>
</svg>`;

const LINE_ICONS = { world: WORLD, worldbook: WORLD, album: ALBUM, call: CALL, music: MUSIC };

export function appLineIcon(id) {
  return LINE_ICONS[id] || null;
}
