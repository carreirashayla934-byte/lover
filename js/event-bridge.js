// 事件贯通层：体系里各引擎派发的 yyk-* 事件（角色发朋友圈 / 评论 / 写日记 / 排日程 / 好友申请）
// 原来没人监听。这里统一接住：弹玻璃横幅（复用 msg-popup 样式）+ 桌面图标角标，点横幅直达对应 App。
import * as store from './store.js?v=20261220052000';
import { icon, escapeHtml as esc } from './ui.js?v=20261220052000';

const BADGE_KEY = 'appBadges';
const DURATION = 4200;
let openAppFn = null;
let inited = false;

const APP_LABEL = { echo: '回声', journal: '手记', calendar: '日历', chat: '信息' };

function badges() { return store.kvGet(BADGE_KEY, {}) || {}; }
function setBadges(b) { store.kvSet(BADGE_KEY, b); paintBadges(); }
const TARGET = (appId) => appId === 'echo' ? 'chat' : appId;
function bump(appId) { appId = TARGET(appId); const b = badges(); b[appId] = (b[appId] || 0) + 1; setBadges(b); }
function clear(appId) { const b = badges(); if (b[appId]) { delete b[appId]; setBadges(b); } }

function paintBadges() {
  const b = badges();
  document.querySelectorAll('.app-icon[data-badge-id]').forEach(btn => {
    const id = btn.dataset.badgeId; if (!id) return;
    let dot = btn.querySelector('.app-icon__dot');
    const n = b[id] || 0;
    if (!n) { dot?.remove(); return; }
    if (!dot) { dot = document.createElement('span'); dot.className = 'app-icon__dot'; btn.append(dot); }
    dot.textContent = n > 99 ? '99+' : String(n);
  });
}

function isOnTop(appId) {
  if (appId === 'echo') return isOnTop('chat') && store.kvGet('pcTab', 'chats') === 'echo';
  const wins = [...document.querySelectorAll('.window[data-app]')];
  if (!wins.length) return false;
  const top = wins.sort((a, b) => (Number(b.style.zIndex) || 0) - (Number(a.style.zIndex) || 0))[0];
  return top?.dataset.app === appId;
}

async function avatarOf(roleId) {
  if (!roleId) return '';
  try { const p = await store.get('personas', roleId); return (p?.avatar && p.avatar.startsWith('data:')) ? p.avatar : ''; } catch (_) { return ''; }
}

function layer() {
  let node = document.getElementById('msg-popup-layer');
  if (!node) {
    node = document.createElement('div');
    node.id = 'msg-popup-layer';
    node.className = 'msg-popup-layer';
    (document.getElementById('phone') || document.body).appendChild(node);
  }
  return node;
}

async function notify({ appId, title, text, roleId = '' }) {
  if (isOnTop(appId)) return;          // 正开着这个 App：它自己会刷新，不打扰
  bump(appId);
  if (store.kvGet('msgPopupEnabled', true) === false) return;
  const av = await avatarOf(roleId);
  const root = layer();
  while (root.children.length >= 3) root.removeChild(root.firstChild);
  const card = document.createElement('div');
  card.className = 'msg-popup';
  card.setAttribute('role', 'button');
  const t = new Date();
  card.innerHTML = `
    <div class="mp-glass">
      ${av ? `<span class="mp-avatar" style="background-image:url('${av}')"></span>` : `<span class="mp-avatar mp-avatar--ph">${icon('user')}</span>`}
      <div class="mp-body">
        <div class="mp-meta"><span class="mp-app">${esc(APP_LABEL[appId] || appId)}</span><span class="mp-time">${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}</span></div>
        <div class="mp-title">${esc(title)}</div>
        <div class="mp-text">${esc(String(text || '').slice(0, 80))}</div>
      </div>
      <span class="mp-arrow">›</span>
    </div>`;
  let closed = false;
  const close = () => { if (closed) return; closed = true; clearTimeout(timer); card.classList.add('mp-out'); setTimeout(() => card.remove(), 320); };
  card.addEventListener('click', () => { close(); try {
    if (appId === 'echo') { store.kvSet('pcTab', 'echo'); openAppFn?.('chat'); setTimeout(() => window.dispatchEvent(new Event('pc-open-echo')), 60); }
    else openAppFn?.(appId);
  } catch (_) {} });
  let sy = 0;
  card.addEventListener('touchstart', e => { sy = e.touches[0].clientY; }, { passive: true });
  card.addEventListener('touchend', e => { if (sy - e.changedTouches[0].clientY > 28) close(); }, { passive: true });
  root.appendChild(card);
  requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add('mp-in')));
  const timer = setTimeout(close, DURATION);
}

async function activeName() {
  try { const ps = (await store.getAll('personas')) || []; return ps.find(p => p.active)?.name || 'TA'; } catch (_) { return 'TA'; }
}

const HANDLERS = {
  'yyk-moment-post': (d) => (d.roleId || (d.author && d.author !== '我')) && notify({ appId: 'echo', title: `${d.author || 'TA'} 发了一条回声`, text: d.text || d.content || '', roleId: d.roleId }),
  'yyk-moment-comment': (d) => notify({ appId: 'echo', title: d.likeOnly ? `${d.author || 'TA'} 赞了你的回声` : `${d.author || 'TA'} 评论了你`, text: d.text || '♥', roleId: d.roleId }),
  'yyk-moment-reply': (d) => notify({ appId: 'echo', title: `${d.author || 'TA'} 回复了你`, text: d.text || '', roleId: d.roleId }),
  'yyk-diary-entry': async (d) => notify({ appId: 'journal', title: `${await activeName()} 写了一篇日记`, text: d.content || '', roleId: d.characterId }),
  'yyk-calendar-changed': async (d) => { if (d.count) notify({ appId: 'calendar', title: `${await activeName()} 排好了这周的日程`, text: `共 ${d.count} 项，去日历看看` }); },
};

export function initEventBridge(openApp) {
  if (typeof openApp === 'function') openAppFn = openApp;
  if (inited) return;
  inited = true;
  Object.entries(HANDLERS).forEach(([evt, fn]) => window.addEventListener(evt, e => { try { fn(e.detail || {}); } catch (_) {} }));
  // 打开某个 App 就清它的角标；桌面重绘后补画角标
  const mo = new MutationObserver(muts => {
    let repaint = false;
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches?.('.window[data-app]')) clear(n.dataset.app);
      if (n.matches?.('.app-icon') || n.querySelector?.('.app-icon')) repaint = true;
    }
    if (repaint) paintBadges();
  });
  mo.observe(document.body, { childList: true, subtree: true });
  paintBadges();
}
