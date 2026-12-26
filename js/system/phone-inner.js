// js/system/phone-inner.js —— ⑥ 全 App 第一人称心声（对方「查手机」逐页版）
// 对方：购物车/收藏 [详情]、订单 [备注]、外卖 [心声]、帖子 [内心想法]、
// 音乐 [内心]、通话挂断后 [内心]、小红书 [感受] / NOTE；每页 innerThought 强制非空。
import { validateInnerThought, similarity, cleanText, put, byIndex, all, uid, now, emit, esc } from './base.js?v=20261226162609';

export const PAGE_FIELDS = {
  cart:    { label: '购物车', field: '[详情]',      hint: '加到购物车却没下单的东西' },
  fav:     { label: '收藏',   field: '[详情]',      hint: '悄悄存下的东西' },
  order:   { label: '订单',   field: '[备注]',      hint: '给谁买的、为什么买' },
  takeout: { label: '外卖',   field: '[心声]',      hint: '点这份时的念头' },
  post:    { label: '帖子',   field: '[内心想法]',  hint: '发帖时没写出来的话' },
  music:   { label: '音乐',   field: '[内心]',      hint: '循环这首歌时的心情' },
  call:    { label: '通话',   field: '[内心]',      hint: '挂断之后的一句' },
  note:    { label: '小红书', field: '[感受]/NOTE', hint: '种草或吐槽后的碎碎念' },
};
export const PAGE_KEYS = Object.keys(PAGE_FIELDS);

/** 从任意页面文本里抽 7 种心声标记。 */
export function extractPageThought(src, page = '') {
  const t = cleanText(src);
  const tags = '[详情]|\\[备注\\]|\\[心声\\]|\\[内心想法\\]|\\[内心\\]|\\[感受\\]|NOTE:';
  const re = new RegExp(`(${tags})\\s*([^\\n]{2,120})`, 'g');
  const out = []; let m;
  while ((m = re.exec(t))) {
    const v = validateInnerThought(m[2], { max: 80 });
    if (v.ok) out.push({ field: m[1], text: v.text });
  }
  return out;
}

/** 页面级数据写入：innerThought 强制非空，校验不过则用本地模板折一句。 */
const TEMPLATES = {
  cart: '放进购物车那会儿，我是真的想过要用它。',
  fav: '存下来没别的意思，就是舍不得划走。',
  order: '收货人写的是我，其实是想有人问一句。',
  takeout: '点了两人份，又默默删掉了一份。',
  post: '发是发了，最想让她看见的那句没写。',
  music: '这首歌循环到第三遍，我才承认在想她。',
  call: '挂断之后，屋里安静得有点过分。',
  note: '收藏了好多地方，其实只等一个人说去。',
};
export function localThought(page, content = '') {
  const base = TEMPLATES[page] || '这一页我留了很久，没告诉她为什么。';
  const c = cleanText(content).slice(0, 18);
  return c && !/^[\[【]/.test(c) ? base : base;
}

/**
 * 写一页「查手机」数据。返回 { page, innerThought, field, source }。
 * source: ai（AI 输出带标记） / local（本地模板，保证非空）。
 */
export async function writePage(roleId, page, content = '', meta = {}) {
  if (!PAGE_FIELDS[page]) return null;
  const ai = extractPageThought(content, page)[0];
  const cfg = PAGE_FIELDS[page];
  const innerThought = ai?.text || localThought(page, content);
  const field = ai?.field || cfg.field;
  const rec = {
    id: uid('page'), roleId, page, field, content: cleanText(content).slice(0, 500),
    innerThought, source: ai ? 'ai' : 'local', meta, createdAt: now(), updatedAt: now(),
  };
  await put('phonePages', rec);
  // 汇进现有心声流（UI 一行不改）
  try {
    const hook = window.pbAddThought;
    if (hook) hook(page === 'note' ? 'moments' : (page === 'cart' || page === 'order' ? 'namecard' : page === 'music' ? 'music' : page === 'call' ? 'call' : 'notes'),
      innerThought, roleId, { field, kind: 'phone-page', page });
  } catch (_) {}
  emit('sys-phone-page', rec);
  return rec;
}

export async function listPages(roleId = '', page = '') {
  let rows = roleId ? await byIndex('phonePages', 'roleId', roleId) : await all('phonePages');
  if (page) rows = rows.filter(r => r.page === page);
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

/** 校验器：连续两页不能相似句式。 */
export function checkNoRepeat(rows) {
  for (let i = 1; i < rows.length; i++) {
    if (similarity(rows[i].innerThought, rows[i - 1].innerThought) > 0.6) return { ok: false, index: i };
  }
  return { ok: true };
}

/** 一次性播种示例页面数据，让体系可见（幂等）。 */
export async function seedPages(roleId) {
  if (!roleId) return 0;
  const cur = await byIndex('phonePages', 'roleId', roleId);
  if (cur.length) return 0;
  const samples = [['cart', '一对杯子，加购三天了'], ['music', '深夜循环：慢慢喜欢你'], ['call', '00:27 挂断']];
  for (const [p, c] of samples) await writePage(roleId, p, c);
  return samples.length;
}
