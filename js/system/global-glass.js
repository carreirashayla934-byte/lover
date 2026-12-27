// 全局液态玻璃（2026-12-27，用户发来 yanceydaisy/liquid-glass-note 的技术指南 PDF）。
// 按指南的思路，用我们已有的开源库 js/vendor/liquid-glass（MIT，WebGL2）实现，不抄指南仓库的代码（它没给授权）：
//  - CSS 定义形（圆角/尺寸/层级照旧），WebGL 定义光（折射、高光、边缘）
//  - 所有玻璃共用同一张背景：桌面壁纸图片，按元素在屏幕上的位置裁切（库的 backdrop.anchor）
//  - 重点才上玻璃：Dock + 桌面小组件；低 tint、零 blur，让背景自己说话；高光左上强右下弱
//  - 生命周期：壁纸 / 小组件 / 翻页 / 尺寸 / 主题变了就 refresh；没壁纸、不支持 WebGL2、关掉开关 → 保留原来的 CSS 玻璃
// 开关 kv optics（默认开，美化 › 全局液态玻璃）。
import { kvGet } from '../store.js?v=20261228040552';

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
  if ((kvGet('optics', true) === false && !isDeep()) || !url) return;
  try {
    const { LiquidGlass } = await import('../vendor/liquid-glass/dom.js?v=20261228040552');
    if (my !== seq || !LiquidGlass.isSupported()) return;
    img = new Image(); img.src = url; await img.decode().catch(() => {});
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
}

// ---- 聊天气泡（2026-12-27 用户：好 聊天气泡）----
// 背景源 = 聊天背景图（+ 菜单 › 换背景，kv chatBgId），气泡按自己在屏幕上的位置从同一张图里裁切再折射。
// 只给屏幕里看得见的文字气泡上玻璃（IntersectionObserver 打 .gg-b），卡片类（转账/音乐/图片）不动；滚动时跟着刷新。
const CHAT_MATERIAL = { ...MATERIAL, refraction: 46, tint: 0.6, body: 0.9, highlight: 0.42 };
// 背景亮度：暗图 → 烟灰玻璃 + 白字；亮图 → 透明玻璃 + 深字（指南里的「随亮度变」）
function luma(im) { try { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; return t / (d.length / 4) / 255; } catch (_) { return .6; } }
let chatLg = null, chatSeq = 0, chatIO = null, chatMO = null;
export function unmountChat(wrap) {
  chatSeq++;
  if (wrap) wrap.classList.remove('gg-chat', 'gg-dark');
  document.querySelectorAll('.gg-b').forEach(b => b.classList.remove('gg-b'));
  document.querySelectorAll('.msg-bubble-self, .msg-bubble-other').forEach(b => { b.__gg = 0; });
  try { chatLg?.destroy(); } catch (_) {} chatLg = null;
  try { chatIO?.disconnect(); chatMO?.disconnect(); } catch (_) {} chatIO = chatMO = null;
}
export async function mountChat(wrap) {
  unmountChat(); const my = chatSeq;
  if (!wrap) return;
  wrap.classList.remove('gg-chat');
  const m = (wrap.style.backgroundImage || '').match(/url\("?(.*?)"?\)/);
  if (kvGet('chatGlass', true) === false || !m) return;   // 聊天设置 › 玻璃气泡
  try {
    const { LiquidGlass } = await import('../vendor/liquid-glass/dom.js?v=20261228040552');
    if (my !== chatSeq || !LiquidGlass.isSupported()) return;
    const im = new Image(); im.src = m[1]; await im.decode().catch(() => {});
    if (my !== chatSeq || !im.naturalWidth) return;
    const dark = luma(im) < 0.45; wrap.classList.toggle('gg-dark', dark);
    const SEL = '.msg-bubble-self:not(.fh-special-bubble), .msg-bubble-other:not(.fh-special-bubble)';
    chatIO = new IntersectionObserver((es) => { let ch = false; for (const e of es) { if (e.target.classList.toggle('gg-b', e.isIntersecting) !== undefined) ch = true; } if (ch) chatLg?.refresh(); }, { root: wrap, rootMargin: '80px 0px' });
    const watch = () => wrap.querySelectorAll(SEL).forEach(b => { if (!b.__gg) { b.__gg = 1; chatIO.observe(b); } });
    watch();
    chatMO = new MutationObserver(() => watch()); chatMO.observe(wrap, { childList: true, subtree: true });
    chatLg = new LiquidGlass(wrap, {
      targets: '.gg-b',
      backdrop: { source: im, fit: 'cover', anchor: wrap },
      bleed: 0, material: CHAT_MATERIAL, tint: 0.45, tintTone: dark ? 'dark' : 'light', fallback: 'none', maxDpr: 1.25,
    });
    await chatLg.ready;
    if (my !== chatSeq) return;
    if (wrap.getAttribute('data-liquid-glass') === 'webgl') wrap.classList.add('gg-chat');
    let raf = 0; wrap.addEventListener('scroll', () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; chatLg?.refresh({ backdrop: false }); }); }, { passive: true });
  } catch (e) { console.warn('[glass] chat off', e); unmountChat(); }
}

// ---- 「深玻璃」换成这套液态玻璃（2026-12-27 用户：全局中的深玻璃就换这个）----
// 美化 › 玻璃质感 选「深玻璃」时：桌面强制开 WebGL 玻璃；设置页里那些玻璃卡（.g-surf）也按桌面壁纸折射，滚动跟随。
// 其它档位（雾面/清透/自适应）照旧走 CSS。
const isDeep = () => document.getElementById('phone')?.dataset.glassTex === 'deep';
const winLg = new Map();
// 2026-12-27 v3：不抖 + 全部卡片都有折射。
// 玻璃画布放进滚动内容里（.gg-layer，绝对定位、高度=整页），跟着内容原生滚动 → 形状永远贴着卡片，不再慢一帧。
// 只取最外层卡片当目标（内层行/按钮不算），每 16 张一组由库自动分组。
const CARD_SEL = '.iset-idcard, .iset-card, .iset-row, .card, .list, .ios-form, .menu-group, .btf-card, .setting-panel';
const topCards = (body) => [...body.querySelectorAll(CARD_SEL)].filter(e => !e.parentElement.closest(CARD_SEL) && e.offsetHeight > 20);
async function mountWin(win) {
  const old = winLg.get(win); if (old) { try { old.g?.destroy(); } catch (_) {} old.layer?.remove(); old.ro?.disconnect(); old.mo?.disconnect(); }
  winLg.delete(win); win.classList.remove('gg-win');
  const url = wpUrl(); const body = win.querySelector('.app-body');
  if (!isDeep() || !url || !body || !document.body.contains(win)) return;
  const mine = {}; winLg.set(win, mine);   // 占位，防止异步期间重复挂
  const bail = () => { if (winLg.get(win) === mine) winLg.delete(win); };
  // 2026-12-28 性能：等打开动画走完再建 WebGL，避免打开时卡
  await new Promise(r => setTimeout(r, 450)); if (winLg.get(win) !== mine) return;
  try {
    const { LiquidGlass } = await import('../vendor/liquid-glass/dom.js?v=20261228040552');
    if (!LiquidGlass.isSupported()) return bail();
    const im = new Image(); im.src = url; await im.decode().catch(() => {}); if (!im.naturalWidth || winLg.get(win) !== mine) return bail();
    const layer = document.createElement('div'); layer.className = 'gg-layer';
    body.prepend(layer);
    const size = () => { layer.style.height = body.scrollHeight + 'px'; };
    size();
    const tone = (document.getElementById('phone')?.classList.contains('theme-dark') || document.getElementById('phone')?.dataset.wpTone === 'dark') ? 'dark' : 'light';
    const g = new LiquidGlass(layer, { bleed: 0, targets: topCards(body), zIndex: 0,
      backdrop: { source: im, fit: 'cover', anchor: document.getElementById('wallpaper') || win },
      material: { ...MATERIAL, tint: 0, body: 0.15, absorption: 0, frost: 0, backdropBlur: 0 }, tint: 0, tintTone: tone, fallback: 'none', maxDpr: 1 });
    const rec = Object.assign(mine, { g, layer }); await g.ready;
    if (layer.getAttribute('data-liquid-glass') === 'webgl') win.classList.add('gg-win');
    let t = 0; const re = () => { clearTimeout(t); t = setTimeout(() => { if (!layer.isConnected) body.prepend(layer); size(); g.update({ targets: topCards(body) }); g.refresh(); }, 200); };
    rec.mo = new MutationObserver(re); rec.mo.observe(body, { childList: true, subtree: true });
    layer.style.setProperty('position', 'absolute', 'important');
    rec.ro = new ResizeObserver(re); rec.ro.observe(body);
    // 滚动只更新折射里的壁纸位置（形状本身跟着内容走，不抖）
    let raf = 0; body.addEventListener('scroll', () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; g.refresh({ backdrop: false }); }); }, { passive: true });
  } catch (e) { console.warn('[glass] win off', e); bail(); }
}
function syncDeep() {
  // 深玻璃时给设置页挂 v3 画布（画布在滚动内容里，不抖）；离开深玻璃或窗口关掉就拆干净。
  document.querySelectorAll('.window[data-app="settings"]').forEach(w => { if (!winLg.has(w) || !isDeep()) mountWin(w); });
  for (const [w, r] of winLg) if (!document.body.contains(w) || !isDeep()) { try { r.g.destroy(); } catch (_) {} r.layer?.remove(); r.ro?.disconnect(); r.mo?.disconnect(); winLg.delete(w); w.classList.remove('gg-win'); }
}
export function initDeep() {
  const phone = document.getElementById('phone'); if (!phone) return;
  let last = phone.dataset.glassTex;
  new MutationObserver(() => { if (phone.dataset.glassTex !== last) { last = phone.dataset.glassTex; mount(); syncDeep(); } }).observe(phone, { attributes: true, attributeFilter: ['data-glass-tex'] });
  const wins = document.getElementById('windows') || phone;
  let t2 = 0; new MutationObserver(() => { clearTimeout(t2); t2 = setTimeout(() => { syncDeep();  }, 250); }).observe(wins, { childList: true, subtree: true });
  syncDeep();
}
