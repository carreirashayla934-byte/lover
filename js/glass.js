// 透明液态玻璃开关。
// glassStyle: 'liquid'（用户 iOS26 透明 CSS 方案，默认）| 'webgl'（原 v3 折射方案）
// liquidGlobal: 1/0，全局液态（把玻璃扩展到导航栏/卡片/列表/弹窗/底栏）。
// 两个开关都落到 kv；applyGlass 只在 #phone 上切类，零 DOM 重建、即时生效。
import { kvGet, kvSet } from './store.js?v=20261220225000';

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
