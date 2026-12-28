// 全局液态玻璃（2026-12-27，用户发来 yanceydaisy/liquid-glass-note 的技术指南 PDF）。
// 按指南的思路，用我们已有的开源库 js/vendor/liquid-glass（MIT，WebGL2）实现，不抄指南仓库的代码（它没给授权）：
//  - CSS 定义形（圆角/尺寸/层级照旧），WebGL 定义光（折射、高光、边缘）
//  - 所有玻璃共用同一张背景：桌面壁纸图片，按元素在屏幕上的位置裁切（库的 backdrop.anchor）
//  - 重点才上玻璃：Dock + 桌面小组件；低 tint、零 blur，让背景自己说话；高光左上强右下弱
//  - 生命周期：壁纸 / 小组件 / 翻页 / 尺寸 / 主题变了就 refresh；没壁纸、不支持 WebGL2、关掉开关 → 保留原来的 CSS 玻璃
// 开关 kv optics（默认开，美化 › 全局液态玻璃）。
import { kvGet } from '../store.js?v=20261228175308';

const MATERIAL = { refraction: 58, edgeReach: 0.16, edgeWidth: 0.22, dispersion: 1.6, frost: 0, backdropBlur: 0,
  body: 0.6, absorption: 0.4, tint: 0, rim: 0.26, reflection: 0.3, highlight: 0.4, lightAngle: 135, echo: 0.22, hairline: 0.85, hairWidth: 0.5, roundness: 0.47 };
let lg = null, seq = 0, deskUrl = '';

function wpUrl() {
  const bg = document.getElementById('wallpaper')?.style.backgroundImage || '';
  const m = bg.match(/url\("?(.*?)"?\)/); return m ? m[1] : '';
}

export async function mount() {
  const my = ++seq;
  const desk = document.getElementById('desktop'); if (!desk) return;
  try { lg?.destroy(); } catch (_) {} lg = null; desk.classList.remove('gg-on');
  const url = wpUrl(); deskUrl = url;
  if ((kvGet('optics', true) === false && !isDeep()) || !url) return;
  try {
    const { LiquidGlass } = await import('../vendor/liquid-glass/dom.js?v=20261228175308');
    if (my !== seq || !LiquidGlass.isSupported()) return;
    const img = new Image(); img.src = url; await img.decode().catch(() => {});
    if (my !== seq || !img.naturalWidth) return;
    lg = new LiquidGlass(desk, {
      targets: '#dock, .dw-card',
      backdrop: { source: img, fit: 'cover', anchor: document.getElementById('wallpaper') || desk },
      material: MATERIAL, tint: 0, tintTone: 'light', fallback: 'none', maxDpr: 1.5,
    });
    await lg.ready;
    if (my !== seq) return;
    if (desk.getAttribute('data-liquid-glass') === 'webgl') desk.classList.add('gg-on');
  } catch (e) { console.warn('[glass] off', e); try { lg?.destroy(); } catch (_) {} lg = null; }
}

let t = 0;
export function refresh() { clearTimeout(t); t = setTimeout(() => { try { lg ? lg.refresh() : mount(); } catch (_) {} }, 60); }

export function init() {
  mount(); setTimeout(initDeep, 300);
  window.pbGlass = { mount, refresh };
  window.addEventListener('desk-widgets-changed', () => setTimeout(mount, 120));
  window.addEventListener('resize', refresh);
  const desk = document.getElementById('desktop');
  // 翻页 / 拖动结束后，元素位置变了，重新对齐背景
  desk?.addEventListener('transitionend', refresh, true);
  desk?.addEventListener('pointerup', () => setTimeout(refresh, 380), true);
  // 2026-12-28 用户：更换图片的时候玻璃也要跟上 → 壁纸图片 url 变了就重挂（mount 本身不改 #wallpaper 的 style，不会自触发）
  const wp = document.getElementById('wallpaper');
  if (wp) { let tw = 0; new MutationObserver(() => { clearTimeout(tw); tw = setTimeout(() => { if (wpUrl() !== deskUrl) mount(); }, 150); }).observe(wp, { attributes: true, attributeFilter: ['style'] }); }
}

// ---- 聊天气泡（2026-12-27 用户：好 聊天气泡）----
// 背景源 = 聊天背景图（+ 菜单 › 换背景，kv chatBgId），气泡按自己在屏幕上的位置从同一张图里裁切再折射。
// 只给带子范围内的文字气泡上玻璃（打 .gg-b），卡片类（转账/音乐/图片）不动。
const CHAT_MATERIAL = { ...MATERIAL, refraction: 46, tint: 0.6, body: 0.9, highlight: 0.42 };
// 背景亮度：暗图 → 烟灰玻璃 + 白字；亮图 → 透明玻璃 + 深字（指南里的「随亮度变」）
function luma(im) { try { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; return t / (d.length / 4) / 255; } catch (_) { return .6; } }
let chatBand = null, chatLg = null, chatSeq = 0, chatMO = null, chatBgMO = null, chatAbort = null, chatUrl = '';
const bgUrl = (el) => ((el?.style.backgroundImage || '').match(/url\("?(.*?)"?\)/) || [])[1] || '';
export function unmountChat(wrap) {
  chatSeq++;
  if (wrap) wrap.classList.remove('gg-chat', 'gg-dark');
  document.querySelectorAll('.gg-b').forEach(b => b.classList.remove('gg-b'));
  document.querySelectorAll('.msg-bubble-self, .msg-bubble-other').forEach(b => { b.__gg = 0; });
  try { chatLg?.destroy(); } catch (_) {} chatLg = null; chatBand?.remove(); chatBand = null;
  try { chatMO?.disconnect(); chatBgMO?.disconnect(); chatAbort?.abort(); } catch (_) {} chatMO = chatBgMO = chatAbort = null; chatUrl = '';
}
export async function mountChat(wrap) {
  unmountChat(); const my = chatSeq;
  if (!wrap) return;
  wrap.classList.remove('gg-chat');
  const url = bgUrl(wrap);
  if (kvGet('chatGlass', true) === false || !url) return;   // 聊天设置 › 玻璃气泡
  chatUrl = url;
  // 2026-12-28 用户：更换图片的时候玻璃也要跟上 → 背景 url 变了重挂，没图就拆（只比 url，库改 wrap 其它样式不触发）
  let tb = 0; chatBgMO = new MutationObserver(() => { clearTimeout(tb); tb = setTimeout(() => { if (my !== chatSeq) return; const u = bgUrl(wrap); if (u === chatUrl) return; u ? mountChat(wrap) : unmountChat(wrap); }, 150); });
  chatBgMO.observe(wrap, { attributes: true, attributeFilter: ['style'] });
  try {
    const { LiquidGlass } = await import('../vendor/liquid-glass/dom.js?v=20261228175308');
    if (my !== chatSeq || !LiquidGlass.isSupported()) return;
    const im = new Image(); im.src = url; await im.decode().catch(() => {});
    if (my !== chatSeq || !im.naturalWidth) return;
    const dark = luma(im) < 0.45; wrap.classList.toggle('gg-dark', dark);
    const SEL = '.msg-bubble-self:not(.fh-special-bubble), .msg-bubble-other:not(.fh-special-bubble)';
    // v2（2026-12-28 用户：气泡玻璃不固定，滑动时飘）：画布不再每帧跟着 scrollTop 挪，
    // 而是一段约 3 屏高的「带子」放在滚动内容里，跟气泡一起原生滚动（形状永远贴着气泡）；
    // 滑出带子中间区域才整体挪一次；滚动时只刷新折射里的背景位置。
    if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
    const band = document.createElement('div'); band.className = 'gg-cband'; wrap.prepend(band);
    chatBand = band;
    let bTop = -1, bH = 0;
    const layout = () => {
      const H = wrap.clientHeight, st = wrap.scrollTop;
      const contentH = wrap.scrollHeight;                       // 带子始终在内容范围内，不会撑高
      bH = Math.min(contentH, H * 3); bTop = Math.max(0, Math.min(st - H, contentH - bH));
      band.style.top = bTop + 'px'; band.style.height = bH + 'px';
      const wr = wrap.getBoundingClientRect();
      const list = [...wrap.querySelectorAll(SEL)].filter(b => { const r = b.getBoundingClientRect(); const y = r.top - wr.top + st; return y + r.height > bTop && y < bTop + bH; });
      document.querySelectorAll('.gg-b').forEach(x => { if (!list.includes(x)) x.classList.remove('gg-b'); });
      list.forEach(x => x.classList.add('gg-b'));
      return list;
    };
    const targets = layout();
    chatLg = new LiquidGlass(band, {
      targets, zIndex: 0,
      backdrop: { source: im, fit: 'cover', anchor: wrap },
      bleed: 0, material: CHAT_MATERIAL, tint: 0.45, tintTone: dark ? 'dark' : 'light', fallback: 'none', maxDpr: 1.25,
    });
    await chatLg.ready;
    if (my !== chatSeq) return;
    if (band.getAttribute('data-liquid-glass') === 'webgl') wrap.classList.add('gg-chat');
    const relayout = () => { if (my !== chatSeq) return; const t = layout(); chatLg?.update({ targets: t }); chatLg?.refresh(); };
    let tm = 0; chatMO = new MutationObserver((recs) => {
      if (recs.every(r => [...r.addedNodes, ...r.removedNodes].every(n => n === band || n.tagName === 'CANVAS'))) return;
      clearTimeout(tm); tm = setTimeout(relayout, 120);
    });
    chatMO.observe(wrap, { childList: true, subtree: true });
    chatAbort = new AbortController();
    let raf = 0; wrap.addEventListener('scroll', () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0;
      const H = wrap.clientHeight, st = wrap.scrollTop;
      if ((st < bTop + H * 0.3 && bTop > 0) || st + H > bTop + bH - H * 0.3) relayout();
      else chatLg?.refresh({ backdrop: false });
    }); }, { passive: true, signal: chatAbort.signal });
    window.addEventListener('resize', relayout, { signal: chatAbort.signal });
  } catch (e) { console.warn('[glass] chat off', e); unmountChat(); }
}

// ---- 「深玻璃」（2026-12-27 用户：全局中的深玻璃就换这个）----
// 美化 › 玻璃质感 选「深玻璃」时：桌面强制开 WebGL 玻璃（见 mount 里的 isDeep），设置页卡片也折射桌面壁纸。
// 设置页 v4（2026-12-28 真机：一整张画布太高，iPhone 画不了下半截 → 白块）：
// 卡片按位置分成若干「段」，每段一张不超过 ~1600px 的画布，放在滚动内容里随内容原生滚动（不抖），
// 只给屏幕附近的段刷新；内容变了整体重排。
const isDeep = () => document.getElementById('phone')?.dataset.glassTex === 'deep';
const CARD_SEL = '.iset-idcard, .iset-card, .iset-row, .card, .list, .ios-form, .menu-group';
const BAND = 1600;
let setRec = null;
function unmountSettings() {
  if (!setRec) return;
  setRec.bands.forEach(b => { try { b.g.destroy(); } catch (_) {} b.el.remove(); });
  setRec.ac?.abort(); setRec.mo?.disconnect(); setRec.ro?.disconnect(); setRec.win?.classList.remove('gg-win');
  setRec = null;
}
async function buildBands(rec) {
  const { body, im, LiquidGlass } = rec;
  rec.bands.forEach(b => { try { b.g.destroy(); } catch (_) {} b.el.remove(); }); rec.bands = [];
  const br = body.getBoundingClientRect(), st = body.scrollTop;
  const cards = [...body.querySelectorAll(CARD_SEL)].filter(e => !e.parentElement.closest(CARD_SEL) && e.offsetHeight > 20)
    .map(e => { const r = e.getBoundingClientRect(); return { e, top: r.top - br.top + st, bot: r.bottom - br.top + st }; }).sort((a, b) => a.top - b.top);
  const groups = [];
  for (const c of cards) { const g = groups[groups.length - 1]; if (g && c.bot - g.top <= BAND) { g.cards.push(c.e); g.bot = Math.max(g.bot, c.bot); } else groups.push({ top: c.top, bot: c.bot, cards: [c.e] }); }
  const tone = (document.getElementById('phone')?.classList.contains('theme-dark') || document.getElementById('phone')?.dataset.wpTone === 'dark') ? 'dark' : 'light';
  for (const g of groups) {
    const el = document.createElement('div'); el.className = 'gg-band';
    const top = Math.max(0, g.top - 6); el.style.top = top + 'px'; el.style.height = (g.bot - top + 6) + 'px';
    body.prepend(el);
    const lg = new LiquidGlass(el, { bleed: 0, targets: g.cards, zIndex: 0,
      backdrop: { source: im, fit: 'cover', anchor: document.getElementById('wallpaper') || rec.win },
      material: { ...MATERIAL, tint: 0, body: 0.15, absorption: 0, frost: 0, backdropBlur: 0 }, tint: 0, tintTone: tone, fallback: 'none', maxDpr: 1 });
    rec.bands.push({ el, g: lg, top, bot: g.bot });
  }
  await Promise.all(rec.bands.map(b => b.g.ready.catch(() => {})));
  if (rec.bands.some(b => b.el.getAttribute('data-liquid-glass') === 'webgl')) rec.win.classList.add('gg-win');
}
async function mountSettings(win) {
  unmountSettings();
  const url = wpUrl(); const body = win.querySelector('.app-body');
  if (!isDeep() || !url || !body) return;
  const rec = setRec = { win, body, bands: [] };
  await new Promise(r => setTimeout(r, 450));       // 等打开动画走完再建，避免打开时卡
  if (setRec !== rec || !document.body.contains(win)) return;
  try {
    const { LiquidGlass } = await import('../vendor/liquid-glass/dom.js?v=20261228175308');
    if (!LiquidGlass.isSupported()) return;
    const im = new Image(); im.src = url; await im.decode().catch(() => {});
    if (setRec !== rec || !im.naturalWidth) return;
    Object.assign(rec, { im, LiquidGlass });
    await buildBands(rec);
    let t = 0; const re = (recs) => {
      if (recs && recs.every(r => [...r.addedNodes, ...r.removedNodes].every(n => n.classList?.contains('gg-band') || n.tagName === 'CANVAS'))) return;
      clearTimeout(t); t = setTimeout(() => { if (setRec === rec) buildBands(rec); }, 300);
    };
    rec.mo = new MutationObserver(re); rec.mo.observe(body, { childList: true, subtree: true });
    rec.ro = new ResizeObserver(() => re()); rec.ro.observe(body);
    rec.ac = new AbortController(); let raf = 0;
    body.addEventListener('scroll', () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0;
      const y = body.scrollTop, h = body.clientHeight;
      rec.bands.forEach(b => { if (b.bot > y - 200 && b.top < y + h + 200) b.g.refresh({ backdrop: false }); }); }); }, { passive: true, signal: rec.ac.signal });
  } catch (e) { console.warn('[glass] settings off', e); unmountSettings(); }
}
function syncSettings() {
  const w = document.querySelector('.window[data-app="settings"]');
  if (!w || !isDeep()) { unmountSettings(); return; }
  if (!setRec || setRec.win !== w) mountSettings(w);
}
export function initDeep() {
  const phone = document.getElementById('phone'); if (!phone) return;
  let last = phone.dataset.glassTex;
  new MutationObserver(() => { if (phone.dataset.glassTex !== last) { last = phone.dataset.glassTex; mount(); syncSettings(); } }).observe(phone, { attributes: true, attributeFilter: ['data-glass-tex'] });
  const wins = document.getElementById('windows') || phone;
  let t2 = 0; new MutationObserver(() => { clearTimeout(t2); t2 = setTimeout(syncSettings, 250); }).observe(wins, { childList: true });
  syncSettings();
}
