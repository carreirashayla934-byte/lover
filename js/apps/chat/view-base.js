// 聊天：贴底滚动、键盘适配、时间格式、头像（从 chat.js 拆出）
import { el, icon64 as icon, escapeHtml, toast } from '../../ui.js?v=20261226140000';
import * as store from '../../store.js?v=20261226140000';

export let bottomRaf = 0;
export function scrollChatBottom(wrap, { force = false } = {}) {
  if (!wrap || bottomRaf) return;
  bottomRaf = requestAnimationFrame(() => {
    bottomRaf = 0;
    if (!force) {
      const dist = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight;
      if (dist > 100) return;           // 用户正在上翻历史时不强行拉回
    }
    wrap.scrollTop = wrap.scrollHeight;
  });
}

// 顶栏保持固定、底栏跟随键盘上升：让整个聊天页贴合「可视视口」，
// 而不是用 translateY 硬搬底栏（那样在 100dvh 会随键盘缩小的浏览器里会重复上移、露白）。
// page 内部 flex 布局：header(flex-shrink:0) 钉顶部、wrap(flex:1) 滚动、input(flex-shrink:0) 落底部。
// 键盘弹出时只缩小 page 高度，顶栏自然不动、底栏自然被顶到键盘上沿。
export function attachKeyboard(pageEl, wrap, currentInput = null) {
  const vv = window.visualViewport;
  if (!vv) return () => {};

  // 基准高度取「容器 / 窗口 / 可视视口」三者最大值。
  // 关键：iOS 主屏 PWA（standalone）里 vv.height 天生比容器矮 30～60px
  // （系统 Home Indicator 区域不计入可视视口），所以绝不能拿 vv.height 当页面高度，
  // 否则内联 height 会盖掉 CSS 的 inset:0，页面底部露出底色条。
  const shellHeight = () => {
    const host = pageEl.parentElement;
    return (host && host.clientHeight) || 0;
  };
  const baseHeight = () => Math.max(shellHeight(), window.innerHeight || 0, vv.height || 0);

  let lastTop = null, lastH = null, keyboardOn = false;

  // 键盘未弹起时清空全部内联尺寸，页面完全交回 CSS（position:absolute; inset:0）铺满。
  const release = () => {
    if (pageEl.style.top) pageEl.style.top = '';
    if (pageEl.style.height) pageEl.style.height = '';
    if (pageEl.style.bottom) pageEl.style.bottom = '';
    lastTop = null;
    lastH = null;
    keyboardOn = false;
  };

  const apply = () => {
    const base = baseHeight();
    const h = vv.height || 0;
    // 阈值 180 大于 iOS 主屏 PWA 的固有缺口（30～60px），也大于页面自身滚动造成的抖动：
    // 只有可视视口真的被键盘压掉一大截，才认为键盘弹起、才写内联尺寸。
    if (!(h > 0 && h < base - 180)) { release(); return; }
    // 通话界面里打字时键盘属于通话，不要把聊天页缩上去（否则聊天输入栏会冒到通话界面上）
    const ae = document.activeElement;
    if (ae && ae.closest && ae.closest('.ios-call, .ic-in, .ic-in-sheet')) { release(); return; }

    const top = vv.offsetTop || 0;
    if (top !== lastTop) { pageEl.style.top = top + 'px'; lastTop = top; }
    if (h !== lastH) { pageEl.style.height = h + 'px'; lastH = h; }
    if (!keyboardOn) { keyboardOn = true; scrollChatBottom(wrap, { force: true }); }
  };

  const onResize = () => apply();
  const onScroll = () => apply();
  // focus 是键盘弹起最可靠的信号：聚焦后下一帧再校一次，打开键盘即贴最后一条。
  const onFocus = () => requestAnimationFrame(() => apply());
  const onBlur = () => { if (!currentInput || document.activeElement !== currentInput) release(); };

  vv.addEventListener('resize', onResize);
  vv.addEventListener('scroll', onScroll);
  if (currentInput) {
    currentInput.addEventListener('focus', onFocus);
    currentInput.addEventListener('blur', onBlur);
  }
  window.addEventListener('orientationchange', onResize);
  // 初始化不写任何内联尺寸，交给 CSS 铺满屏底。
  release();
  return () => {
    vv.removeEventListener('resize', onResize);
    vv.removeEventListener('scroll', onScroll);
    if (currentInput) {
      currentInput.removeEventListener('focus', onFocus);
      currentInput.removeEventListener('blur', onBlur);
    }
    window.removeEventListener('orientationchange', onResize);
    release();
  };
}

// ===== 预置测试聊天（不走真实 API，用预设话术轮换）=====
export const fmtTime = (ts) => new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
export const fmtDay = (ts) => {
  const d = new Date(ts), now = new Date();
  if (d.toDateString() === now.toDateString()) return fmtTime(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
export const fmtMoment = (ts) => new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
// 气泡中间的日期分隔线用英文（用户要求）：如 "Sep 14, 03:21 PM"
export const fmtDivider = (ts) => new Date(ts).toLocaleString('en-US', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
});

// 头像：优先 dataURL，否则首字，无资料显示「无」的占位色块
export function avatarHtml(dataUrl, label, cls = 'avatar') {
  if (dataUrl) return `<div class="${cls}" style="background-image:url('${escapeHtml(dataUrl)}')"></div>`;
  return `<div class="${cls}">${escapeHtml((label || '').slice(0, 1) || '?')}</div>`;
}

// 讯息头像：开关打开时与「当前用户面具」同用一张头像（面具切换/换角色自动跟随）。
// 面具没上传头像则退回名片头像；关开关时原样用名片头像，旧数据零影响。
export async function resolveMsgAvatar(me, personaId = '') {
  const own = me.avatar || '';
  if (!store.kvGet('msgAvatarUseMask', false)) return own;
  try {
    const { resolveActiveMask } = await import('../../mask-engine.js?v=20261226140000');
    const p = personaId || (await store.getAll('personas')).find(x => x.active)?.id || '';
    const mask = await resolveActiveMask(p);
    const src = mask?.avatar || '';
    return src.startsWith('data:') ? src : own;
  } catch (_) { return own; }
}

