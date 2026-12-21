// 透明液态玻璃开关。
// glassStyle: 'liquid'（用户 iOS26 透明 CSS 方案，默认）| 'webgl'（原 v3 折射方案）
// liquidGlobal: 1/0，全局液态（把玻璃扩展到导航栏/卡片/列表/弹窗/底栏）。
// 两个开关都落到 kv；applyGlass 只在 #phone 上切类，零 DOM 重建、即时生效。
import { kvGet, kvSet } from './store.js?v=20261221143000';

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
}

// 玻璃质感（全局）：off / frosted 雾面 / clear 清透 / deep 深玻璃。
// 以前只在聊天设置页生效（beautyPreset），现在挂在 #phone 上，整台手机的卡片、开关、输入框、桌面图标一起变。
export const GLASS_TEX = ['off', 'frosted', 'clear', 'deep'];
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
