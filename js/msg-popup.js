// 消息弹窗：AI 主动来信 / 等待回复期间切到别的界面时，弹出 iOS 玻璃质感横幅。
// 完全自包含：监听消息事件 → 判断用户是否正在该聊天页 → 不在则弹横幅 → 点击跳回聊天。
// 数据/事件全部复用现有：proactive-bubble / anxiety-message / ai-reply（chat.js 派发）。
import * as store from './store.js?v=20261223133000';
import { icon } from './ui.js?v=20261223133000';

const SETTINGS_KEY = 'msgPopupEnabled';
const DURATION = 4200;      // 横幅停留时长
const MAX_STACK = 3;        // 最多同时堆叠几条
const DEDUP_MS = 1200;      // 同一会话去重窗口

let isChatVisible = null;   // (chatId) => bool，由 chat.js 注册
let jumpToChat = null;      // (chatId) => void，由 chat.js 注册
let fallbackOpen = null;    // (appId) => void，main.js 提供的兜底：至少打开消息 App
let inited = false;
const lastShown = new Map(); // chatId -> timestamp

export const isEnabled = () => store.kvGet(SETTINGS_KEY, true) !== false;
export function setEnabled(v) { return store.kvSet(SETTINGS_KEY, !!v); }

// 由聊天模块注册：判断某会话是否正在前台显示 + 点击跳转函数
export function registerChatHooks({ visible, jump }) {
  if (typeof visible === 'function') isChatVisible = visible;
  if (typeof jump === 'function') jumpToChat = jump;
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

function fmtTime(ts) {
  const d = new Date(ts || Date.now());
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

async function chatTitle(chatId) {
  try {
    const chats = await store.getAll('chats');
    const c = chats.find(x => x.id === chatId);
    if (c) {
      // 有备注名优先（与聊天页一致）
      let title = c.title || '消息';
      try {
        const prefs = store.kvGet('chatPrefs', {}) || {};
        if (prefs[chatId]?.remark) title = prefs[chatId].remark;
      } catch (_) {}
      return { title, avatar: c.avatar || '' };
    }
  } catch (_) {}
  return { title: '消息', avatar: '' };
}

async function show({ chatId, text }) {
  if (!isEnabled() || !chatId) return;
  // 用户此刻正在这个聊天页 → 不弹（他看得见）
  try { if (isChatVisible?.(chatId)) return; } catch (_) {}
  // 同一会话短时间去重（AI 回复常分多条）
  const now = Date.now();
  if (now - (lastShown.get(chatId) || 0) < DEDUP_MS) return;
  lastShown.set(chatId, now);

  const content = String(text || '').trim();
  if (!content) return;
  const { title, avatar } = await chatTitle(chatId);
  const root = layer();

  // 控制堆叠数量
  while (root.children.length >= MAX_STACK) root.removeChild(root.firstChild);

  const card = document.createElement('div');
  card.className = 'msg-popup';
  card.setAttribute('role', 'button');
  card.tabIndex = 0;
  const av = avatar
    ? `<span class="mp-avatar" style="background-image:url('${avatar}')"></span>`
    : `<span class="mp-avatar mp-avatar--ph">${icon('chat')}</span>`;
  const safe = String(content).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  card.innerHTML = `
    <div class="mp-glass">
      ${av}
      <div class="mp-body">
        <div class="mp-meta"><span class="mp-app">信息</span><span class="mp-time">${fmtTime(now)}</span></div>
        <div class="mp-title">${String(title).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))}</div>
        <div class="mp-text">${safe}</div>
      </div>
      <span class="mp-arrow">›</span>
    </div>`;

  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    clearTimeout(timer);
    card.classList.add('mp-out');
    setTimeout(() => card.remove(), 320);
  };
  const open = () => {
    close();
    try {
      if (typeof jumpToChat === 'function') jumpToChat(chatId);
      else if (typeof fallbackOpen === 'function') fallbackOpen('chat');
    } catch (_) {}
  };
  card.addEventListener('click', open);
  card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  // 上滑手势关闭
  let sy = 0;
  card.addEventListener('touchstart', (e) => { sy = e.touches[0].clientY; }, { passive: true });
  card.addEventListener('touchend', (e) => {
    if (sy - e.changedTouches[0].clientY > 28) close();
  }, { passive: true });

  root.appendChild(card);
  // 进入动画
  requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add('mp-in')));
  const timer = setTimeout(close, DURATION);
}

// 统一入口：三个来源都带 { chatId, rec }
function handleMessage(e) {
  const d = e.detail || {};
  if (!d.chatId) return;
  const rec = d.rec || {};
  // 只弹对方（AI）的消息
  if (rec.role && rec.role !== 'assistant') return;
  show({ chatId: d.chatId, text: rec.content || d.text || '' });
}

export function initMsgPopup(openApp) {
  if (typeof openApp === 'function') fallbackOpen = openApp;
  if (inited) return;
  inited = true;
  window.addEventListener('proactive-bubble', handleMessage);
  window.addEventListener('anxiety-message', handleMessage);
  window.addEventListener('ai-reply', handleMessage);
}

// 设置页「预览弹窗」：直接弹一条示例横幅
export function preview() {
  show({ chatId: '__preview__', text: '到啦吗？我在楼下等你 ☕' });
}
