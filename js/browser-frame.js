// 浏览器态（非 standalone）可视区补偿。
// 宿主/Safari 的顶栏、底部工具栏、键盘都会改变 visualViewport：layout viewport 不变，
// 但真正看得见的区域上下被裁。只有浏览器态 vv 可靠；主屏 PWA 的 vv 差异来自
// 物理 home 绘制区，不能用它撑 fixed 元素（那是 mio-fullscreen.css 注释里踩过的坑）。
// 所以这里严格只在非独立模式介入，主屏态直接 return，一行不碰既有布局。

export function frameMetrics() {
  const vv = window.visualViewport;
  if (!vv) return null;
  const top = Math.max(0, Math.round(vv.offsetTop || 0));
  const bottom = Math.max(0, Math.round(window.innerHeight - ((vv.offsetTop || 0) + vv.height)));
  return { top, bottom, height: Math.round(vv.height), layout: window.innerHeight };
}

export function initBrowserFrame() {
  const standalone = navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  if (standalone) return;              // 主屏独立模式：保持 Mio 原方案
  const vv = window.visualViewport;
  if (!vv) return;                      // 很老的 WebView：保持原样，不冒险

  const root = document.documentElement;
  root.classList.add('is-browser-frame');

  let queued = false;
  let emitting = false;
  const place = () => {
    if (queued || emitting) return;   // emitting：屏蔽自己派发的 resize，避免自激循环
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const m = frameMetrics();
      if (!m) return;
      root.style.setProperty('--vv-top', m.top + 'px');
      root.style.setProperty('--vv-bottom', m.bottom + 'px');
      root.style.setProperty('--vv-height', m.height + 'px');
      // 光学玻璃层按尺寸重算；其它模块（引导条、诊断面板）也由此保持同步
      emitting = true;
      window.dispatchEvent(new Event('resize'));
      emitting = false;
      document.dispatchEvent(new CustomEvent('pb:frame-resize', { detail: m }));
    });
  };

  place();
  vv.addEventListener('resize', place);
  vv.addEventListener('scroll', place);
  // root-scroll.css 让文档可滚；滚动过程中工具栏连续收缩，vv 的 resize
  // 事件之间会有一段视觉滞后，补一个文档 scroll 监听跟着走。
  document.addEventListener('scroll', place, { passive: true });
  window.addEventListener('resize', place);
  window.addEventListener('pageshow', place);
  document.addEventListener('visibilitychange', place);
  // 工具栏收起/展开是连续动画，vv 事件之间再跟几帧，避免视觉滞后
  for (let i = 1; i <= 3; i++) setTimeout(place, i * 120);
}
