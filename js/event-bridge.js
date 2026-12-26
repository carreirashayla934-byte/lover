// 事件贯通层：体系里各引擎派发的 yyk-* 事件（角色发朋友圈 / 评论 / 写日记 / 排日程 / 好友申请）
// 原来没人监听。这里统一接住：弹玻璃横幅（复用 msg-popup 样式）+ 桌面图标角标，点横幅直达对应 App。
import * as store from './store.js?v=20261226132427';
import { icon, escapeHtml as esc } from './ui.js?v=20261226132427';
import { closeApp } from './router.js?v=20261226132427';

const BADGE_KEY = 'appBadges';
const DURATION = 4200;
let openAppFn = null;
let inited = false;

const APP_LABEL = { letters: '慢递', friend: '好友申请', echo: '回声', journal: '手记', calendar: '日历', chat: '信息' };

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
  const wins = [...document.querySelectorAll('.window[data-app]:not(.is-parked):not(.is-closing)')];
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

async function nameOf(id) {
  try { if (id) { const p = await store.get('personas', id); if (p?.name) return p.name; } } catch (_) {}
  return 'TA';
}

const HANDLERS = {
  'yyk-letter-arrive': (d) => notify({ appId: 'letters', title: d.reply ? `${d.name || 'TA'} 的回信到了` : `${d.name || 'TA'} 给你寄了一封信`, text: d.title ? '《' + d.title + '》' : '信到了，去信箱拆开看看', roleId: d.roleId }),
  'yyk-moment-post': (d) => (d.roleId || (d.author && d.author !== '我')) && notify({ appId: 'echo', title: `${d.author || 'TA'} 发了一条回声`, text: d.text || d.content || '', roleId: d.roleId }),
  'yyk-moment-comment': (d) => { if (d.likeOnly) { if (!isOnTop('echo')) bump('echo'); return; } notify({ appId: 'echo', title: d.toUser ? `${d.author || 'TA'} 评论了你` : `${d.author || 'TA'} 在回声里评论了`, text: d.text || '', roleId: d.roleId }); },
  'yyk-moment-reply': (d) => notify({ appId: 'echo', title: d.toUser ? `${d.author || 'TA'} 回复了你` : `${d.author || 'TA'} 回了一句`, text: d.text || '', roleId: d.roleId }),
  'yyk-friend-request': (d) => notify({ appId: 'chat', title: `${d.name || 'TA'} 申请添加你为好友`, text: d.text || '', roleId: d.characterId }),
  'yyk-diary-entry': async (d) => notify({ appId: 'journal', title: `${await nameOf(d.characterId)} 写了一篇日记`, text: d.content || '', roleId: d.characterId }),
  'yyk-calendar-changed': async (d) => { if (d.count) notify({ appId: 'calendar', roleId: d.characterId, title: `${d.owner || await nameOf(d.characterId)} 排好了这周的日程`, text: `共 ${d.count} 项，去日历看看` }); },
};

// ===== 多 AI 对象切换：这些 App 都是「看某一个人」的，标题栏放一颗胶囊显示是谁，点了换人 =====
const ROLE_APPS = new Set(['phoneinspect', 'presence', 'shop', 'reading', 'stickywall', 'drawing', 'gamehall', 'blackmarket',
  'xiaohongshu', 'mixology', 'mapapp', 'interview', 'cocreate', 'storyapp', 'vnapp', 'resourcehub', 'realitybridge']);
async function ensureRoleCtx() {
  const cur = window.pbSystemCtx || {};
  try {
    const { listRoster } = await import('./system/app-engine.js?v=20261226132427');
    const ppl = await listRoster();
    if (cur.roleId && ppl.some(p => p.id === cur.roleId)) return cur;
    const p = ppl.find(x => x.active) || ppl[0];
    if (!p) return cur;
    const chats = (await store.getAll('chats')) || [];
    const c = chats.filter(x => x.personaId === p.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    window.pbSystemCtx = { ...cur, roleId: p.id, sessionId: c?.id || '', personaName: p.name || '' };
  } catch (_) {}
  return window.pbSystemCtx;
}
async function addRolePill(win) {
  const id = win.dataset.app;
  if (!ROLE_APPS.has(id) || win.querySelector('.role-pill')) return;
  const ctx = await ensureRoleCtx();
  const { listRoster } = await import('./system/app-engine.js?v=20261226132427');
  const ppl = await listRoster();
  if (!ppl.length) return;
  const me = ppl.find(p => p.id === ctx.roleId) || ppl[0];
  const bar = win.querySelector('.appbar'); if (!bar) return;
  const pill = document.createElement('button');
  pill.className = 'role-pill';
  pill.innerHTML = `${icon('user')}<span>${esc(me.name || 'TA')}</span>${ppl.length > 1 ? '<i>⌄</i>' : ''}`;
  bar.querySelector('.appbar__title')?.after(pill);
  if (ppl.length < 2) return;
  pill.addEventListener('click', async () => {
    const { pickRole } = await import('./apps/sys-common.js?v=20261226132427');
    const p = await pickRole('看谁的？', win);
    if (!p || p === 'all') return;
    const chats = (await store.getAll('chats')) || [];
    const c = chats.filter(x => x.personaId === p.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    window.pbSystemCtx = { ...(window.pbSystemCtx || {}), roleId: p.id, sessionId: c?.id || '', personaName: p.name || '' };
    closeApp(id, { destroy: true });
    setTimeout(() => openAppFn?.(id), 360);
  });
}

export function initEventBridge(openApp) {
  if (typeof openApp === 'function') { openAppFn = openApp; window.pbOpenApp = (id) => openAppFn?.(id); }
  if (inited) return;
  inited = true;
  document.addEventListener('app:resume', e => { const n = e.target; if (n?.dataset?.app) clear(n.dataset.app); });
  Object.entries(HANDLERS).forEach(([evt, fn]) => window.addEventListener(evt, e => { try { fn(e.detail || {}); } catch (_) {} }));
  // 打开某个 App 就清它的角标；桌面重绘后补画角标
  const mo = new MutationObserver(muts => {
    let repaint = false;
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches?.('.window[data-app]')) { clear(n.dataset.app); addRolePill(n).catch(() => {}); }
      if (n.matches?.('.app-icon') || n.querySelector?.('.app-icon')) repaint = true;
    }
    if (repaint) paintBadges();
  });
  mo.observe(document.body, { childList: true, subtree: true });
  paintBadges();
  ensureRoleCtx().catch(() => {});
}
