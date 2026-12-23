// 图标大小：把美化页滑块的值真实作用到桌面图标与 Dock。
// 滑块 34–58 是预览区的像素语义（46 = 原版观感），桌面/Dock 按同一比例同步缩放：
// 网格原 60px、Dock 原 54px，scale = icon / 46，因此 46 时与用户原有桌面完全一致。
// 值存 kv，开机由 main.js 调 applyIconSize() 还原。
import { kvGet, kvSet } from './store.js?v=20261224031000';
import { refreshAll } from './optics.js?v=20261224031000';

export const ICON_KEY = 'iconSize';
export const ICON_DEFAULT = 46;

export function getIconSize() {
  const v = Number(kvGet(ICON_KEY, ICON_DEFAULT));
  return Number.isFinite(v) ? Math.max(34, Math.min(58, v)) : ICON_DEFAULT;
}

/** 把当前尺寸写进 #phone 的 --icon-scale，并同步重算液态玻璃画布。 */
export function applyIconSize(icon = getIconSize()) {
  const scale = icon / ICON_DEFAULT;
  const phone = document.getElementById('phone');
  if (phone) phone.style.setProperty('--icon-scale', String(scale));
  // Dock 尺寸随图标变化，WebGL 折射画布需要按新尺寸重算
  requestAnimationFrame(() => { try { refreshAll(); } catch (_) {} });
  return scale;
}

export async function setIconSize(icon) {
  const v = Math.max(34, Math.min(58, Number(icon) || ICON_DEFAULT));
  await kvSet(ICON_KEY, v);
  return applyIconSize(v);
}
