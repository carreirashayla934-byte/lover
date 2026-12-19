// 功能图标：参考图按 4×3 直接截切成 12 格；美化、音乐两枚按同一语汇自设计，追加为第 4 行。
// assets/glyphs-sheet.png 为透明雪碧（白底转 alpha，保留原图黑→灰的深浅层次），
// CSS 用 background-size:400% 400% + --gx/--gy 百分比定位取其中一格，即「直接截切」。
// 深色/黑底处用 filter:invert(1) 整体反色，灰阶层次原样保留。
// 相册/语音通话/世界书为用户给的形状示例，按渐变口径另出一张 extra 雪碧（4 列 1 行），
// 主雪碧定位保持不变，互不干扰。

// 14 格：key → [列, 行]（0 起）；前 12 格截切，末 2 格自设计
export const GLYPH_CELL = {
  pair:[0,0], unread:[1,0], lock:[2,0], lines:[3,0],
  double:[0,1], search:[1,1], person:[2,1], stylus:[3,1],
  smile:[0,2], plane:[1,2], download:[2,2], dots:[3,2],
  beautify:[0,3], music:[1,3],
};

// 百分比雪碧定位（4 列 4 行）
export function spritePos(cell) {
  const [c, r] = cell;
  return { gx: `${(c / 3) * 100}%`, gy: `${(r / 3) * 100}%` };
}

// 13 个 App → 格（美化、音乐为自设计专属形状，其余复用截切形状）
const APP_GLYPH = {
  chat:'dots', moments:'double', album:'smile', call:'stylus',
  music:'music', notes:'lines', namecard:'person', memory:'pair',
  persona:'smile', world:'lock', reminder:'unread',
  settings:'search', beautify:'beautify',
  // 体系层新增 App 复用同一套雪碧格（不重画图标语汇）
  journal:'lines', calendar:'unread', phoneinspect:'search', shop:'download',
  reading:'double', presence:'smile', groups:'pair', outbox:'plane',
  stickywall:'stylus',
};
// extra 雪碧：用户给出的三个形状示例，渐变上色（黑→灰 alpha 层次，深色反白）
const EXTRA_GLYPH = { album: 0, call: 1, world: 2, worldbook: 2 };
export function appIcon(id) {
  if (Object.prototype.hasOwnProperty.call(EXTRA_GLYPH, id)) {
    const c = EXTRA_GLYPH[id];
    return { gx: `${(c / 3) * 100}%`, gy: '0%', extra: true };
  }
  const k = APP_GLYPH[id];
  return k && GLYPH_CELL[k] ? spritePos(GLYPH_CELL[k]) : null;
}

// 三点设置页行图标名 → 截切格；没列出的回退站点原线性图标
const ROW_GLYPH = {
  settings:'search', user:'person', doc:'lines', hash:'dots',
  backup:'download', bolt:'plane', moon:'unread', sun:'smile',
  star:'plane', heart:'smile', chat:'dots', back:'stylus', dots:'dots',
};
export function glyphForIcon(name) {
  const k = ROW_GLYPH[name];
  return k && GLYPH_CELL[k] ? spritePos(GLYPH_CELL[k]) : null;
}
