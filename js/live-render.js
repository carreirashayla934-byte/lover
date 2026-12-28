// js/live-render.js —— 统一实时渲染总线（重写）
// 以前：聊天设置页自管预览 + 1.2s 轮询 + 多个不解绑监听；壁纸/语音/滑块/预设各自局部改 DOM；
//       真实聊天页、状态面板、体系子页、请求链路各刷各的 → 「实时渲染不一样」。
// 现在：所有变更归一到一条总线，一次 tick 同时刷新「设置预览 / 真实聊天页 / 状态面板 /
//       内心档案 / 体系子页 / 下一轮请求快照」，控件只负责 commit，不再自己画界面。
import * as store from './store.js?v=20261229040116';
import * as chatPrefs from './chat-prefs.js?v=20261229040116';

export const LIVE_EVENT = 'pb-live';
const REPAINT_EVENT = 'pb-live-repaint';

let seq = 0;
let scheduled = false;
let timer = null;
const subs = new Set();
let ctx = { chatId: '', roleId: '', sessionId: '' };

/** 下一轮请求的实时快照：任何设置/数据变更都在这条总线上即时更新，请求侧只读它。 */
export const snapshot = {
  prefs: null, region: null, offline: false, presence: false,
  memoryInjection: '', statePrompt: '', macros: '', scopes: {}, at: 0,
};

export function setContext(patch = {}) { Object.assign(ctx, patch); schedule(); }
export const getContext = () => ({ ...ctx });

/** 统一发布：种类 + 明细 + 单调序号。 */
export function signal(kind = 'data', detail = {}) {
  const rec = { kind, detail, seq: ++seq, at: Date.now() };
  try { window.dispatchEvent(new CustomEvent(LIVE_EVENT, { detail: rec })); } catch (_) {}
  schedule();
  return rec;
}

/** 订阅总线（返回解绑函数）。 */
export function on(fn) { if (typeof fn === 'function') subs.add(fn); return () => subs.delete(fn); }
export function off(fn) { subs.delete(fn); }

/** 统一提交设置：落库 → 更新快照 → 广播 → 一次 tick 全端实时重绘。 */
export async function commit(chatId, patch = {}, { kind = 'prefs', msg = '' } = {}) {
  const prefs = await chatPrefs.setChatPrefs(chatId, patch);
  snapshot.prefs = prefs;
  // 兼容旧监听（msg-popup / 面板等），但真正的渲染统一由总线 tick 负责
  try { window.dispatchEvent(new CustomEvent('chat-prefs-changed', { detail: { chatId, __live: true } })); } catch (_) {}
  signal(kind, { chatId, patch, prefs, msg });
  return prefs;
}

/** 拖动类控件的轻量提交：60ms 去抖，预览与聊天页同步跟着动，松手落库。 */
export function commitLive(chatId, patch, delay = 60) {
  clearTimeout(timer);
  const cs = document.querySelector('.chat-settings');
  if (cs && patch.fontSize != null) cs.style.setProperty('--chat-font', patch.fontSize + 'px');
  timer = setTimeout(() => { timer = null; commit(chatId, patch, { kind: 'prefs-live' }); }, delay);
}

/** 某个角色的「在场 · 线下叙事」是否开着（按角色存；旧的全局 sysPresenceOn 不再生效）。 */
export function presenceOn(roleId) {
  if (!roleId) return false;
  const map = store.kvGet('sysPresenceRoles', {}) || {};
  return map[roleId] === true;
}

/** 某个会话此刻是否线下：只看这个会话自己的 offlineMode + 这个角色自己的在场开关。 */
export function offlineFor(chatId, roleId) {
  try { if (chatId && chatPrefs.getChatPrefs(chatId).offlineMode) return true; } catch (_) {}
  return presenceOn(roleId || chatId);
}

/** 任一 kv/体系数据变了也走这里（不改变数据，只让界面立刻跟上）。 */
export function touch(kind = 'data', detail = {}) { signal(kind, detail); }

// ---------- 渲染器：一次 tick 内按「当前真实打开的视图」全量对齐 ----------
function findChatPage() {
  // 真实聊天页：带 #chatWrap 的页面节点（applyChatPage 要的就是它）
  const wrap = document.querySelector('#chatWrap');
  return wrap ? (wrap.closest('.chat-page') || wrap.parentElement) : null;
}

async function applyAll(rec) {
  const chatId = ctx.chatId || rec?.detail?.chatId || '';
  const roleId = ctx.roleId || chatId;
  const sessionId = ctx.sessionId || chatId;
  const prefs = chatId ? chatPrefs.getChatPrefs(chatId) : (snapshot.prefs || chatPrefs.DEFAULT_PREFS);

  // ① 设置页左侧实时预览（取真实消息，不再轮询）
  const cs = document.querySelector('.chat-settings');
  if (cs && cs.isConnected) {
    try { await chatPrefs.applyPreview(cs.parentElement || document, prefs, chatId); } catch (_) {}
  }
  // ② 真实聊天详情页（与预览同一份 prefs、同一 tick）
  const page = findChatPage();
  if (page && page.isConnected) {
    try { await chatPrefs.applyChatPage(page, prefs, { title: prefs.remark || '' }); } catch (_) {}
  }
  // ③ 状态面板：沿用面板自带的替换逻辑（派发它认识的事件），并挂 custom 沙盒接管折叠区
  const panel = document.querySelector('.state-panel');
  if (panel && panel.isConnected) {
    try {
      window.dispatchEvent(new CustomEvent('character-state-changed', { detail: { roleId, __live: true } }));
      window.pbStatusSandbox?.mountPanelSandbox?.(panel, { sessionId, roleId });
    } catch (_) {}
  }
  // ④ 内心档案弹层（已打开才重画，不重置 tab）
  try { window.pbRepaintArchive?.(); } catch (_) {}
  // ⑤ 体系子页 / 查手机 / 群聊 / 在场 / 通话 / 发件箱等：广播让当前打开的 App 自行 paint
  try { window.dispatchEvent(new CustomEvent(REPAINT_EVENT, { detail: { ...rec, chatId, roleId, sessionId } })); } catch (_) {}

  // ⑥ 下一轮请求快照：设置、状态区、线下、记忆注入、宏、正则分派全部实时一致
  try {
    const A = window.__pbInner, P = window.pbPromptAssembler, S = window.pbSystem;
    snapshot.prefs = prefs;
    snapshot.region = A?.getRegionConfig?.(sessionId) || null;
    snapshot.offline = !!prefs.offlineMode;
    // 2026-12-29：「在场」开关按角色存（kv sysPresenceRoles），不再一个全局开关串到所有角色
    snapshot.presence = presenceOn(roleId);
    snapshot.statePrompt = A?.buildStatePrompt?.(roleId) || S?.chain?.buildStatePrompt?.(roleId) || '';
    snapshot.memoryInjection = (await S?.memory?.formatInjection?.(roleId)) || '';
    snapshot.macros = P?.resolveMacros?.('{{state}} {{char}} {{内心}}', {
      state: snapshot.statePrompt, char: '', innerMonologue: '',
    }) || '';
    snapshot.scopes = { plotMode: !!prefs.plotMode, offline: snapshot.offline || snapshot.presence };
    snapshot.at = Date.now();
  } catch (_) {}

  // ⑦ 外部订阅者（诊断面板 / 新加的联动）
  for (const fn of [...subs]) { try { fn(rec, snapshot); } catch (_) {} }
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  const tick = async () => {
    scheduled = false;
    try { await applyAll(lastRec); } catch (_) {}
  };
  // 合流去抖：一帧内多次变更只重绘一次
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(tick, 16));
  else setTimeout(tick, 16);
}

let lastRec = null;
function onLive(e) { lastRec = e.detail || { kind: 'data' }; schedule(); }

// ---------- 把所有旧事件源归一到总线（一处订阅，带 AbortController 可整体解绑） ----------
const SOURCES = [
  'chat-prefs-changed', 'chat-message-changed', 'proactive-bubble', 'anxiety-message',
  'character-state-changed', 'pb:data-imported', 'pb:states-reseeded', 'pb:region-changed',
  'pb:archive-changed', 'pb-push', 'pb-thought-added',
  'sys-migrated', 'sys-ready', 'sys-auto-summary', 'sys-phone-page', 'sys-regex-rules', 'sys-round', 'inner-round', 'sys-call-session',
  'sys-memory-core', 'sys-memory-digest', 'sys-memory-scene', 'sys-memory-sticky',
  'sys-group-turn', 'sys-group-created', 'sys-push-dispatch', 'sys-push-profile',
  'pb-live-touch',
];

export function initLiveRender() {
  window.pbLive = { commit, commitLive, signal, touch, on, off, snapshot, setContext, getContext, presenceOn, offlineFor, render: () => signal('manual') };
  window.addEventListener(LIVE_EVENT, onLive);
  const ac = new AbortController();
  for (const ev of SOURCES) {
    window.addEventListener(ev, (e) => {
      // 避免总线自己派发的兼容事件回灌成无限循环
      if (e.detail?.__live) return;
      signal(ev, e.detail || {});
    }, { signal: ac.signal });
  }
  // 导入备份后 chatPrefs 可能整体换掉，快照必须随重绘一起刷新
  window.addEventListener('pb:data-imported', () => { snapshot.prefs = null; }, { signal: ac.signal });
  signal('init');
  return window.pbLive;
}

initLiveRender();
