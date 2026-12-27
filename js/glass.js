// 透明液态玻璃开关。
// glassStyle: 'liquid'（用户 iOS26 透明 CSS 方案，默认）| 'webgl'（原 v3 折射方案）
// liquidGlobal: 1/0，全局液态（把玻璃扩展到导航栏/卡片/列表/弹窗/底栏）。
// 两个开关都落到 kv；applyGlass 只在 #phone 上切类，零 DOM 重建、即时生效。
import { kvGet, kvSet } from './store.js?v=20261228040552';

export const DEFAULT_STYLE = 'liquid';

export function getGlassStyle() {
  return kvGet('glassStyle', DEFAULT_STYLE) === 'webgl' ? 'webgl' : 'liquid';
}
export function isLiquidGlobal() {
  return !!kvGet('liquidGlobal', 1);
}

// 把当前开关状态应用到舞台。WebGL 实例无需销毁：液态模式下 canvas 由 CSS 隐藏，
// 切回 webgl 时 canvas 仍在、refreshAll 会重新采样，零副作用。
export function applyGlass() {
  const phone = document.getElementById('phone');
  if (!phone) return;
  const liquid = getGlassStyle() === 'liquid';
  phone.classList.toggle('glass-liquid', liquid);
  phone.classList.toggle('liquid-global', liquid && isLiquidGlobal());
  phone.dataset.glassTex = getGlassTex();
  syncGlassSweep();
}

// 玻璃质感（全局）：off / frosted 雾面 / clear 清透 / deep 深玻璃。
// 以前只在聊天设置页生效（beautyPreset），现在挂在 #phone 上，整台手机的卡片、开关、输入框、桌面图标一起变。
export const GLASS_TEX = ['off', 'frosted', 'clear', 'deep', 'auto'];
export function getGlassTex() {
  const v = kvGet('glassTex', 'frosted');
  return GLASS_TEX.includes(v) ? v : 'frosted';
}
export async function setGlassTex(v) {
  await kvSet('glassTex', GLASS_TEX.includes(v) ? v : 'frosted');
  applyGlass();
  return getGlassTex();
}

export async function setGlassStyle(style) {
  const v = style === 'webgl' ? 'webgl' : 'liquid';
  await kvSet('glassStyle', v);
  applyGlass();
  return v;
}

export async function setLiquidGlobal(on) {
  await kvSet('liquidGlobal', on ? 1 : 0);
  applyGlass();
  return !!on;
}

// ===== 全局玻璃主题（2026-12-21）=====
// 每个界面都要玻璃：不靠一个个 App 去写类名，而是扫一遍屏幕里「不透明的白底/黑底」元素，
// 整页底 → .g-page（透明，露出背后的模糊壁纸），卡片/列表/按钮面 → .g-surf（磨砂玻璃）。
// 聊天气泡区和 iMessage 输入条不动（用户规则：聊天框保持 iMessage）。新开的界面用 MutationObserver 跟着扫。
const SKIP = '.page-chat, .app-wallet, .wl-mask, #wallpaper, .wallpaper, .chat-surface, .chat-wrap, .gc-room, .input-area, .booting, .lockscreen, .desktop, .state-panel__mask, canvas, video, img, svg, input[type="range"], .sp3-stone, .gc-vrp, .ios-call, .ph-root, .cc-pay, .cc-call, .cc-music, .cc-map, .cc-fam';
let mo = null, pending = new Set(), timer = 0;
function rgbaOf(str) {
  const m = String(str).match(/rgba?\(([^)]+)\)/); if (!m) return null;
  const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}
function classify(el, dark, W, H) {
  if (!(el instanceof HTMLElement)) return;
  // 带图片背景的（壁纸、聊天背景、缩略图）永远不玻璃化：否则 background-image 被 !important 盖掉，壁纸就「应用不了」
  const hasImg = /url\(/.test(el.style.backgroundImage || '');
  // 用户 2026-12-24：全局玻璃只用在桌面和设置，其它 App 一律不扫
  if (hasImg || el.closest(SKIP) || !el.closest('.window[data-app="settings"]')) { el.classList.remove('g-surf', 'g-page'); return; }
  if (el.classList.contains('g-surf') || el.classList.contains('g-page')) return;
  const cs = getComputedStyle(el);
  if (/url\(/.test(cs.backgroundImage)) return;
  const c = rgbaOf(cs.backgroundColor);
  if (!c || c.a < 0.82) return;
  const light = c.r >= 228 && c.g >= 228 && c.b >= 228;
  const deep = c.r <= 48 && c.g <= 48 && c.b <= 52;
  if (dark ? !deep : !light) return;
  const r = el.getBoundingClientRect();
  if (r.width < 44 || r.height < 26) return;
  // 整页底才透明：几乎铺满屏、没有大圆角。之前 55% 高就算整页，相册网格 / 群组卡这种大卡片被当成页面，整块全透
  const rad = parseFloat(cs.borderTopLeftRadius) || 0;
  // 窗口的直接子层（.app-body 等）永远是整页底：打开动画中途量到的尺寸不准，曾被误判成一整块玻璃卡（2026-12-27）
  if (el.parentElement?.classList.contains('window') || (r.width >= W * 0.92 && r.height >= H * 0.8 && rad < 10)) el.classList.add('g-page');
  else el.classList.add('g-surf');
}
function sweep() {
  timer = 0;
  const phone = document.getElementById('phone');
  if (!phone || !phone.hasAttribute('data-glass-on')) { pending.clear(); single.clear(); return; }
  const screen = document.getElementById('screen') || phone;
  const box = screen.getBoundingClientRect();
  const dark = /dark/.test(document.documentElement.className + ' ' + phone.className + ' ' + document.body.className);
  const roots = [...pending]; pending.clear();
  const ones = [...single]; single.clear();
  for (const el of ones) if (el.isConnected) classify(el, dark, box.width, box.height);
  let n = 0;
  for (const root of roots) {
    if (!root.isConnected) continue;
    const list = [root, ...root.querySelectorAll('*')];
    for (const el of list) { classify(el, dark, box.width, box.height); if (++n > 4000) break; }
  }
}
const single = new Set();
const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 300 }) : (f) => setTimeout(f, 120);
function queue(node) {
  if (node && node.nodeType === 1) pending.add(node);
  if (!timer) timer = idle(sweep) || 1; // 空闲时再扫，不抢动画帧
}
function unsweep() {
  document.querySelectorAll('.g-surf, .g-page').forEach(el => el.classList.remove('g-surf', 'g-page'));
}
export function syncGlassSweep() {
  const phone = document.getElementById('phone');
  if (!phone) return;
  const on = getGlassTex() !== 'off';
  phone.toggleAttribute('data-glass-on', on);
  if (!on) { mo?.disconnect(); mo = null; unsweep(); return; }
  unsweep();
  if (!mo) {
    mo = new MutationObserver(recs => {
      for (const r of recs) {
        if (r.type === 'childList') { if (!(r.target instanceof Element && r.target.closest('.pb-mf, .ic-captions, .chat-wrap, .gc-room, .lockscreen'))) r.addedNodes.forEach(queue); }
        else if (r.attributeName === 'style') { // 只看这一个元素：后来才设上的壁纸要把玻璃类摘掉
          const t = r.target; if (t instanceof HTMLElement && /url\(/.test(t.style.backgroundImage || '')) t.classList.remove('g-surf', 'g-page');
        } else { // class 变化：只看这个元素本身，不再整棵子树重扫（之前转唱片、拖动、动画类一变就全屏 getComputedStyle + 量尺寸，卡）
          const t = r.target;
          if (t instanceof HTMLElement && !t.closest('.pb-mf, .msg-row-self, .msg-row-other, .lm-np') && !t.classList.contains('g-surf') && !t.classList.contains('g-page')) single.add(t), queue(null);
        }
      }
    });
    mo.observe(phone, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  }
  queue(phone);
}

// ===== 自适应反色（2026-12-22）=====
// 看桌面壁纸亮度：暗壁纸 → #phone[data-wp-tone="dark"]，桌面上的图标、图标名、透明玻璃里的文字和图标都反成白色；亮壁纸保持黑。
let toneSrc = '';
// 任意图片的明暗（聊天背景用）：24×24 采样平均亮度
const toneCache = new Map();
export function imageTone(url) {
  if (!url) return Promise.resolve('');
  if (toneCache.has(url)) return Promise.resolve(toneCache.get(url));
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      let t = '';
      try {
        const c = document.createElement('canvas'); c.width = c.height = 24;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 24, 24);
        const d = g.getImageData(0, 0, 24, 24).data; let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        t = sum / (d.length / 4) < 128 ? 'dark' : 'light';
      } catch (_) {}
      toneCache.set(url, t); res(t);
    };
    img.onerror = () => res('');
    img.src = url;
  });
}
export function syncWpTone() {
  const phone = document.getElementById('phone');
  const wp = document.getElementById('wallpaper');
  if (!phone || !wp) return;
  const set = t => { if (phone.dataset.wpTone !== t) phone.dataset.wpTone = t; };
  const m0 = /url\((["']?)(.*?)\1\)/.exec(wp.style.backgroundImage || ''); const m = m0 && [m0[0], m0[2]];
  if (!m) { toneSrc = ''; set(wp.classList.contains('wallpaper--dark') || phone.classList.contains('theme-dark') ? 'dark' : 'light'); return; }
  if (m[1] === toneSrc) return;
  toneSrc = m[1];
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 24;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 24, 24);
      const d = g.getImageData(0, 0, 24, 24).data; let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      set(sum / (d.length / 4) < 128 ? 'dark' : 'light');
    } catch (_) {}
  };
  img.src = toneSrc;
}
if (typeof window !== 'undefined') {
  const boot = () => {
    syncWpTone();
    const wp = document.getElementById('wallpaper');
    if (wp) new MutationObserver(syncWpTone).observe(wp, { attributes: true, attributeFilter: ['style', 'class'] });
    const ph = document.getElementById('phone');
    if (ph) new MutationObserver(syncWpTone).observe(ph, { attributes: true, attributeFilter: ['class'] });
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
}
