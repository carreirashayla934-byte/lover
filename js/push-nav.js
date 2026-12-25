// App 推入过渡（2026-12-26）：App 里换页（进二级页 / 返回）时像 iOS 一样推入推出。
// 做法：只盯每个窗口 .app-body 的「直接子节点」变化（不 subtree，开销很小）。
// 换了一整页 → 新页从右边推进来，旧页的快照往左退一点并变暗；点的是返回键就反过来。
// 同一页重绘（第一层元素 class 没变）不动；聊天、音乐不碰（它们有自己的动效）。
const SKIP = new Set(['chat', 'music']);
const BACK_SEL = '[data-act="back"],[data-a="back"],[class*="-back"],[aria-label="返回"],[aria-label="back"]';
let lastBackAt = 0, lastTapAt = 0;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function keyOf(node) { return node && node.nodeType === 1 ? (node.className && typeof node.className === 'string' ? node.className.split(/\s+/).filter(c => !/^(is-|m-|on$|th-in$|th-fadein$|lt-open$)/.test(c)).sort().join('.') : node.tagName) : ''; }

function watch(win) {
  if (win._pushNav || SKIP.has(win.dataset.app)) return;
  const body = win.querySelector('.app-body'); if (!body) return;
  win._pushNav = true;
  const watchRoot = (root) => {
    let prevKey = keyOf(root.firstElementChild);
    new MutationObserver((muts) => {
      const first = root.firstElementChild;
      const k = keyOf(first);
      if (!first || !k || k === prevKey) { prevKey = k || prevKey; return; }
      const old = muts.flatMap(m => [...m.removedNodes]).find(n => n.nodeType === 1 && keyOf(n) === prevKey);
      prevKey = k;
      // 只在用户刚点过（600ms 内）时才算「换页」，后台刷新、定时重绘不做动画
      if (Date.now() - lastTapAt > 600 || reduce() || win.classList.contains('is-entering')) return;
      const back = Date.now() - lastBackAt < 600;
      animate(root, first, old, back);
    }).observe(root, { childList: true });
  };
  // .app-body 自己 + App 把内容画在它唯一的子容器里的情况
  watchRoot(body);
}

function animate(root, page, old, back) {
  const cs = getComputedStyle(root);
  let bg = cs.backgroundColor; if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') bg = getComputedStyle(root.closest('.window') || document.body).backgroundColor || '#f2f3f5';
  const h = root.clientHeight;
  root.classList.add('pn-host');
  page.classList.remove('pn-in', 'pn-back');
  page.style.setProperty('--pn-bg', bg); page.style.setProperty('--pn-h', h + 'px');
  const setPos = getComputedStyle(page).position === 'static'; if (setPos) page.style.position = 'relative';
  void page.offsetWidth;
  page.classList.add(back ? 'pn-back' : 'pn-in');
  let ghost = null;
  if (old) {
    ghost = old.cloneNode(true);
    ghost.classList.add('pn-ghost', back ? 'pn-ghost--back' : 'pn-ghost--fwd');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.cssText += `;top:${root.scrollTop + (parseFloat(cs.paddingTop) || 0)}px;left:${cs.paddingLeft};right:${cs.paddingRight};height:${h}px;--pn-bg:${bg}`;
    ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    root.append(ghost);
  }
  setTimeout(() => { page.classList.remove('pn-in', 'pn-back'); page.style.removeProperty('--pn-bg'); page.style.removeProperty('--pn-h'); if (setPos) page.style.removeProperty('position'); ghost?.remove(); root.classList.remove('pn-host'); }, 440);
}

export function initPushNav() {
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.window')) return;
    lastTapAt = Date.now();
    if (e.target.closest(BACK_SEL)) lastBackAt = Date.now();
  }, true);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.window')) return;
    lastTapAt = Date.now();
    if (e.target.closest(BACK_SEL)) lastBackAt = Date.now();
  }, true);
  const wins = document.getElementById('windows'); if (!wins) return;
  wins.querySelectorAll('.window').forEach(watch);
  new MutationObserver((ms) => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && n.classList.contains('window') && watch(n)))).observe(wins, { childList: true });
}
