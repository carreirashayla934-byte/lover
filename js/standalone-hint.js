// 只在「iOS + 普通 Safari 标签页」出现一次轻量引导。
// 从主屏图标启动（standalone）时完全不渲染，不占任何界面、不影响既有布局与配色。
// 网页无法主动隐藏 Safari 的地址/搜索栏，也无法用 JS 调起分享菜单，只能引导。
export function initStandaloneHint() {
  const ua = navigator.userAgent;
  const isIOS = /iP(hone|od|ad)/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;

  // 调试用：?hint=1 可在桌面浏览器预览引导条
  const force = new URLSearchParams(location.search).get('hint') === '1';
  if (!force && (!isIOS || standalone)) return;
  if (sessionStorage.getItem('standaloneHintClosed') === '1') return;

  const bar = document.createElement('div');
  bar.className = 'sa-hint';
  bar.innerHTML = `
    <span class="sa-hint__ico">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
           stroke-linecap="round" stroke-linejoin="round">
        <rect x="6" y="2.5" width="12" height="19" rx="3"/>
        <path d="M12 6.2v9.4m0-9.4-2.6 2.6M12 6.2l2.6 2.6"/>
        <path d="M10 19h4"/>
      </svg>
    </span>
    <span class="sa-hint__txt"><b>想没有搜索栏？</b>用 Safari 打开 → 分享 → 添加到主屏幕，之后只从图标启动</span>
    <button class="sa-hint__close" type="button" aria-label="关闭">×</button>`;
  document.body.append(bar);

  // Safari 底部工具栏会吃掉 layout viewport 底部；非 standalone 正是 visualViewport 可靠场景
  const vv = window.visualViewport;
  function place() {
    if (!vv) { bar.style.bottom = 'calc(12px + var(--safe-bottom, 0px))'; return; }
    const hidden = Math.max(0, window.innerHeight - (vv.offsetTop + vv.height));
    bar.style.bottom = `calc(${hidden + 12}px + var(--safe-bottom, 0px))`;
  }
  place();
  vv?.addEventListener('resize', place);
  vv?.addEventListener('scroll', place);
  window.addEventListener('resize', place);

  bar.querySelector('.sa-hint__close').addEventListener('click', () => {
    sessionStorage.setItem('standaloneHintClosed', '1');
    bar.remove();
    vv?.removeEventListener('resize', place);
    vv?.removeEventListener('scroll', place);
    window.removeEventListener('resize', place);
  });
}
