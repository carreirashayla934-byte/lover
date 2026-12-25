// 显示模式自检浮层。默认完全不出现、不改任何界面。
// 入口（任一即可，不再只认 ?diag=1）：
//   1) 地址带 ?diag=1 / &diag=1
//   2) 地址带 #diag（hash 不会被宿主重写，主屏 Web Clip 也能带）
//   3) 设置页「显示模式自检」行
//   4) 全局 window.pbOpenDiag()（供单文件版 / 控制台调用）
//   5) localStorage 'pb:diag'，打开过一次后刷新仍在，点关闭即清除
// 用来区分「没以主屏独立模式启动」和「系统/键盘自带的栏」两类问题，
// 并实时显示浏览器态可视区补偿有没有生效（工具栏收起/展开、键盘弹起都会刷新）。
const KEY = 'pb:diag';

function lsGet() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }
function lsSet(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (_) {} }

function wanted() {
  if (new URLSearchParams(location.search).get('diag') === '1') return true;
  if (/(?:^|[#&])diag(?:[=&#]|$)/.test(location.hash)) return true;
  return lsGet() === '1';
}

function metrics() {
  const vv = window.visualViewport;
  if (!vv) return { top: -1, bottom: -1, height: -1 };
  const top = Math.max(0, Math.round(vv.offsetTop || 0));
  const bottom = Math.max(0, Math.round(window.innerHeight - ((vv.offsetTop || 0) + vv.height)));
  return { top, bottom, height: Math.round(vv.height) };
}

function buildId() {
  return document.documentElement.dataset.build
    || (document.querySelector('link[rel=stylesheet]')?.href.match(/\?v=([^&]+)/) || [, '?'])[1] || '?';
}

function frameText() {
  if (!document.documentElement.classList.contains('is-browser-frame'))
    return '独立模式：Mio inset:0 + 染背景';
  const b = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--vv-bottom'), 10) || 0;
  return b > 8
    ? '✅ 收缩到可视区（工具栏占 ' + b + 'px）'
    : '✅ 可视区已铺满，Dock 贴物理底';
}

function scrollText() {
  const s = document.scrollingElement || document.documentElement;
  const diff = s.scrollHeight - s.clientHeight;
  return diff > 8 ? '✅ 可滚 ' + diff + 'px（工具栏能收起）' : '❌ 不滚（工具栏会一直占着底）';
}

export function openDiag() {
  const old = document.querySelector('.diag-card');
  if (old) return old;                       // 已开着就不重复叠
  const ua = navigator.userAgent;
  const isIOS = /iP(hone|od|ad)/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inApp = /MicroMessenger|QQ\/|Weibo|DingTalk|AlipayClient|baiduboxapp/.test(ua);
  const sa = navigator.standalone === true;
  const dm = window.matchMedia('(display-mode: standalone)').matches;
  const vv = window.visualViewport;
  const m = metrics();

  const rows = [
    ['独立模式', (sa || dm) ? '✅ standalone' : '❌ 浏览器标签页'],
    ['navigator.standalone', String(sa)],
    ['display-mode', dm ? 'standalone' : 'browser'],
    ['系统', isIOS ? 'iOS' : '非 iOS'],
    ['容器', inApp ? '第三方 App 内置浏览器' : (isIOS ? 'Safari / Web Clip' : '桌面浏览器')],
    ['顶部被占高', m.top < 0 ? '未知' : m.top + ' px'],
    ['底部被占高', m.bottom < 0 ? '未知' : m.bottom + ' px（>50 说明有浏览器工具栏）'],
    ['可视区高', m.height < 0 ? '未知' : m.height + ' px / layout ' + window.innerHeight + ' px'],
    ['舞台补偿', frameText()],
    ['文档可滚', scrollText()],
    ['构建版本', buildId()],
    ['当前地址', location.href],
    ['SW 接管', navigator.serviceWorker?.controller ? '是' : '否'],
  ];

  const card = document.createElement('div');
  card.className = 'diag-card';
  card.innerHTML = `<div class="diag-card__h">显示模式自检 <span>DIAG</span></div>
    ${rows.map(([k, v]) => `<div class="diag-card__r" data-k="${k}"><span>${k}</span><b>${String(v).replace(/</g, '&lt;')}</b></div>`).join('')}
    <div class="diag-card__tip">${(sa || dm)
      ? '已是主屏独立模式：还看到的栏属于系统状态栏 / Home 指示条 / 键盘工具条，网页层压不掉。'
      : '不是独立模式：Safari 搜索栏会一直在。网页已按 visualViewport 把 Dock / 输入区贴到可视区底部；用 Safari 打开根地址 → 分享 → 添加到主屏幕 → 只从图标启动，可连这排栏一起不画。'}<br>再次打开：设置 → 显示模式自检，或地址加 #diag。</div>
    <button class="diag-card__close" type="button">关闭</button>`;
  // 挂进 .stage 而不是 body：浏览器态舞台已按 visualViewport 收缩，
  // 面板落在可视区内，不会被宿主顶部栏 / 系统状态栏盖住。
  (document.querySelector('.stage') || document.body).append(card);
  lsSet('1');
  card.querySelector('.diag-card__close').addEventListener('click', () => {
    lsSet(null);
    card.remove();
  });

  const setRow = (k, v) => {
    const b = card.querySelector(`.diag-card__r[data-k="${k}"] b`);
    if (b) b.textContent = v;
  };
  const refresh = () => {
    const x = metrics();
    setRow('顶部被占高', x.top < 0 ? '未知' : x.top + ' px');
    setRow('底部被占高', x.bottom < 0 ? '未知' : x.bottom + ' px（>50 说明有浏览器工具栏）');
    setRow('可视区高', x.height < 0 ? '未知' : x.height + ' px / layout ' + window.innerHeight + ' px');
    setRow('舞台补偿', frameText());
    setRow('文档可滚', scrollText());
  };
  vv?.addEventListener('resize', refresh);
  vv?.addEventListener('scroll', refresh);
  window.addEventListener('resize', refresh);
  document.addEventListener('pb:frame-resize', refresh);

  // 补读 manifest 的 display，确认配置有没有被浏览器拿到
  Promise.resolve().then(() => fetch(document.querySelector('link[rel=manifest]')?.href || './manifest.webmanifest?v=20261226024500'))
    .then(r => r.json()).then(mf => {
      const r = card.querySelector('.diag-card__r:nth-child(4)');
      if (r && !card.querySelector('[data-k="manifest.display"]')) r.insertAdjacentHTML('afterend',
        `<div class="diag-card__r" data-k="manifest.display"><span>manifest.display</span><b>${(mf.display || '?').replace(/</g, '&lt;')}</b></div>`);
    }).catch(() => {});
  return card;
}

// 全局入口：任何界面（含单文件版、控制台）都能调
if (typeof window !== 'undefined') window.pbOpenDiag = openDiag;

export function initDiag() {
  if (wanted()) openDiag();
}
