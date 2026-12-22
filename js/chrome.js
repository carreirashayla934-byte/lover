// 系统栏同色化：照 Mio（MioWatery 原版）的 syncChrome 逻辑，并按本站真实渲染色对齐。
// 舞台 position:fixed; inset:0 只到 layout viewport；iOS 主屏 PWA 物理屏底部 home 区
// 那截是系统绘制区，任何 fixed 层都盖不到。Mio 的解法：把 html + body 背景染成
// 「当前界面的实际背景色」，那截露出的系统与界面同色，视觉连续无缝（真机验证有效）。
// 这是全屏铺满的核心 —— html 与 body 都要染，缺一个就会在不同机型露出色差条。

// 解析成 {r,g,b,a}，供半透明层与下层做 alpha 合成。
function rgba(c) {
  const s = String(c || '').trim();
  const h = /^#([0-9a-fA-F]{3,8})$/.exec(s);
  if (h) {
    let v = h[1];
    if (v.length === 3 || v.length === 4) v = v.split('').map(x => x + x).join('');
    const n = parseInt(v.slice(0, 6), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255,
      a: v.length >= 8 ? parseInt(v.slice(6, 8), 16) / 255 : 1 };
  }
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/i.exec(s);
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
}
function hex(c) {
  const v = rgba(c);
  if (!v || v.a < 1) return '';
  const p = n => Math.round(n).toString(16).padStart(2, '0');
  return '#' + p(v.r) + p(v.g) + p(v.b);
}
// 半透明色叠到不透明下层，得到实际显示色（含 Mio xsjBarColor 的渐变取色思路）。
function over(fg, bg) {
  const f = rgba(fg), b = rgba(bg);
  if (!f || !b || b.a < 1) return fg;
  const mix = (x, y, a) => Math.round(x * a + y * (1 - a));
  return '#' + [mix(f.r, b.r, f.a), mix(f.g, b.g, f.a), mix(f.b, b.b, f.a)]
    .map(n => n.toString(16).padStart(2, '0')).join('');
}
// 元素实际的「底色」：先取 backgroundColor，半透明则与下层合成；
// 若是渐变背景，取渐变里最后一个颜色（底部渐变末色，Mio xsjBarColor 的做法）。
function surfaceColor(el, below) {
  if (!el) return '';
  const cs = getComputedStyle(el);
  const solid = hex(cs.backgroundColor);
  if (solid) return solid;
  let c = cs.backgroundColor && rgba(cs.backgroundColor) ? cs.backgroundColor : '';
  const grad = String(cs.backgroundImage || '');
  if (grad !== 'none') {
    const stops = grad.match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}/g);
    if (stops && stops.length) c = stops[stops.length - 1];
  }
  if (!c) return '';
  const v = rgba(c);
  if (v && v.a === 0) return '';   // 全透明等于没有底色，交给上层选中的下层基准
  const base = below || hex(getComputedStyle(document.body).backgroundColor) || '#ffffff';
  return v && v.a < 1 ? over(c, base) : hex(c) || c;
}

// 照 Mio：优先读当前界面元素的「实际背景色」（getComputedStyle），取不到再用兜底色。
// 本站的最底部视觉边界常是半透明玻璃栏 / 渐变遮罩，不是 page 的纯色声明，
// 所以要读「底部那个栏」并做 alpha 合成，才能让系统区与肉眼看到的颜色一致。
function currentColor() {
  // 开屏：星空壁纸底边纯黑，开机层背景也是 #000
  const boot = document.getElementById('booting');
  if (boot) return hex(getComputedStyle(boot).backgroundColor) || '#000000';

  // 下层基准：屏幕/壁纸色，供所有半透明遮罩合成
  const wp = document.getElementById('wallpaper');
  const base = (wp && hex(getComputedStyle(wp).backgroundColor)) || '#eceef2';

  // 锁屏：渐变遮罩 + backdrop blur 叠在壁纸上，取渐变末色与壁纸合成，
  // 不再写死 #e9ebef（那比真实底色亮，露出一圈浅色带）；深色主题自动跟着变。
  const lock = document.getElementById('lockscreen');
  if (lock && !lock.classList.contains('is-unlocked')) return surfaceColor(lock, base) || '#e4e6eb';

  // App 窗口：底部可见的玻璃栏（tab-bar / input-area）决定视觉边界，优先读它；
  // 没有栏再逐级退到激活页 / app-shell / 窗口本身。
  // router.js 为触发滑入动画用了「双 rAF」才加 is-open，那两帧里窗口其实已插入 DOM。
  // 若只认 .is-open，系统栏要等动画起步才换色（肉眼可见的慢）；这里把「已插入、
  // 未开始退出」的窗口也算当前界面，点击当场就染色。is-closing 的排除掉，
  // 于是关窗口时立刻切回桌面壁纸色，不用等 340ms 退出动画结束。
  const win = document.querySelector('.window.is-open')
    || [...document.querySelectorAll('#windows .window')]
         .filter(w => !w.classList.contains('is-closing')).pop()
    || null;
  if (win) {
    // 玻璃栏叠在窗口底色上（不是壁纸），合成基准取窗口/激活页自身的不透明底色。
    const page = win.querySelector('.page.active') || win.querySelector('.app-body')
              || win.querySelector('.app-shell') || win;
    const winBase = hex(getComputedStyle(win).backgroundColor)
                 || surfaceColor(page) || '#ffffff';
    const bars = [...win.querySelectorAll('.tab-bar, .input-area')]
      .filter(e => e.offsetParent !== null);
    const bar = bars.length ? bars.reduce((a, b) =>
      a.getBoundingClientRect().bottom >= b.getBoundingClientRect().bottom ? a : b) : null;
    const c = surfaceColor(bar, winBase);
    if (c) return c;
    return surfaceColor(page, winBase) || winBase;
  }

  // 桌面：壁纸色（随浅/深/暖主题与自定义壁纸变化）
  return base;
}

export function syncChrome() {
  const c = currentColor();
  if (!c) return;
  const meta = document.getElementById('theme-color');
  if (meta && meta.getAttribute('content') !== c) {
    // iOS WebKit 对 setAttribute 改值常不重绘系统栏，销毁重建节点最稳
    const next = document.createElement('meta');
    next.name = 'theme-color'; next.id = 'theme-color'; next.content = c;
    meta.replaceWith(next);
  }
  // Mio 核心：html + body 都染成当前界面色。body 本身有 position:fixed;inset:0
  // 且带 --c-screen 背景，只染 html 会在 home 区露出色差 —— 两处都要染。
  // 值相同就不写，避免下面 observer 因 style 变化反复触发。
  if (document.documentElement.style.backgroundColor !== c) document.documentElement.style.backgroundColor = c;
  if (document.body.style.backgroundColor !== c) document.body.style.backgroundColor = c;
}

export function initChrome() {
  // 界面切换必须「同帧」染色：Mio 原版是 cancelAnimationFrame + rAF 的 trailing 节流，
  // 动画期间 class 连续变化会不断取消上一次调度，系统栏要等变化停稳才跟上（肉眼可见的慢）。
  // 这里改成 leading：MutationObserver 回调直接同步执行，再用一个不取消的 rAF 兜底重算，
  // 既零延迟、又能在动画/壁纸异步加载结束后校准一次。
  // 性能（2026-12-22）：以前整棵 DOM 任何 class 变化都同步跑一次 syncChrome（里面 getComputedStyle + 量尺寸，强制排版），
  // 聊天流式、拖动、动画时每帧几十次 → 卡。现在：只看会改变系统栏颜色的节点，并合并到每帧最多一次。
  let queued = false;
  const onChange = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; syncChrome(); });
  };
  const RELEVANT = el => el === document.documentElement || el === document.body
    || (el.id && /^(phone|wallpaper|lockscreen|booting|windows)$/.test(el.id))
    || (el.classList && (el.classList.contains('window') || el.classList.contains('page') || el.classList.contains('tab-bar') || el.classList.contains('input-area')));
  new MutationObserver(recs => {
    for (const r of recs) {
      const t = r.target;
      if (r.type === 'childList' ? (t.id === 'windows' || t === document.body) : (t.nodeType === 1 && RELEVANT(t))) { onChange(); return; }
    }
  }).observe(document.documentElement, { subtree: true, childList: true,
    attributes: true, attributeFilter: ['class', 'data-theme'] });
  ['pageshow', 'visibilitychange'].forEach(n => addEventListener(n, onChange));
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onChange); } catch (e) {}
  onChange();
}
