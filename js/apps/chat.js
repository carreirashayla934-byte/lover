// 消息 App：完整 Pocket · Chats & Echo 设计稿（果冻导航切 Chats/Echo 两视图）+ 聊天详情页。
// 无四 tab 栏；数据全部走 store；聊天沿用真实 API + 世界书/记忆注入 + 自动总结。
// 数据全部走 store；聊天沿用真实 API + 世界书/记忆注入 + 自动总结。
import { el, icon64 as icon, escapeHtml, toast } from '../ui.js?v=20261229040116';
import * as store from '../store.js?v=20261229040116';
import { completeChatOnce, streamChat, getConfig, chatReady } from '../api.js?v=20261229040116';
// AI 回复按 Mio 逻辑：AI 在 JSON.messages 里自己决定分几条 → 一次性取全文 → 逐条入库/播放。
// 所有气泡文本统一走 splitBubbleLines 规范化：一条气泡永远只有一行。
import { buildLeanMessages, leanRule, leanMemory, userDisplayName, buildTimeBlock } from './chat/reply-lean.js?v=20261229040116';
import { MIO_SEGMENT_RULE, parseAIReply, splitBubbleLines } from '../bubble-reply.js?v=20261229040116';

// 全局唯一的规范化入口：任何来源的气泡文本都先拆成单行数组。
// 幂等，可在每个渲染/入库边界重复调用，保证「时时刻刻」都是一条气泡一行。
const normalizeSegments = (arr) => (Array.isArray(arr) ? arr : [arr]).flatMap(splitBubbleLines);
import { getTransConfig, modeAOn, modeBOn, targetLangFor, translateUserInput, translateRoleReply, isForeign } from '../translation.js?v=20261229040116';
import * as proactive from '../proactive.js?v=20261229040116';
import * as characterState from '../character-state.js?v=20261229040116';
import { buildRoundRule, buildLeanStateRule, applyTimeRules } from '../state-round.js?v=20261229040116';

import { formatPhoneCode, ensurePhoneCodes } from '../phone-code.js?v=20261229040116';
import * as chatPrefs from '../chat-prefs.js?v=20261229040116';
import * as anxiety from '../anxiety.js?v=20261229040116';
import * as msgPopup from '../msg-popup.js?v=20261229040116';
import * as panels from '../feature-panels.js?v=20261229040116';
import { resolvePersonaTone, buildPersonaToneRule } from '../system/persona-tone.js?v=20261229040116';
// 表情包预设（与表情包面板同一份）
const STICKER_PRESETS = [{ e: '🥹', d: '委屈' }, { e: '😌', d: '安心' }, { e: '🥰', d: '喜欢' }, { e: '😴', d: '困' },
  { e: '😎', d: '酷' }, { e: '🥺', d: '求你' }, { e: '😭', d: '哭' }, { e: '🤔', d: '思考' }];
/** 流式预览：从还没写完的 JSON 里取「messages」最后一句正在写的话；不是 JSON 就取最后一行 */
function streamPreview(acc) {
  const s = String(acc || '');
  const i = s.indexOf('"messages"');
  if (i >= 0) {
    const strs = [...s.slice(i + 10).matchAll(/"((?:[^"\\]|\\.)*)("?)/g)].map(m => m[1]);
    const last = strs[strs.length - 1];
    if (last) { try { return JSON.parse('"' + last.replace(/\\$/, '') + '"'); } catch (_) { return last; } }
    return '';
  }
  if (/^\s*[{\[]/.test(s)) return '';
  return s.replace(/<[^>]*>?/g, '').trim().split('\n').pop().slice(-120);
}


export const id = 'chat';
export const name = '消息';
export const iconName = 'chat';

let abortCtrl = null;
let activeTab = 'msg';
let currentChatId = null;
let detachKeyboard = null; // 聊天页卸载时解绑键盘适配监听
let currentWrap = null;    // 当前聊天消息滚动区，供从「更多」返回时恢复键盘适配
let currentInput = null;   // 当前聊天输入框，供键盘适配监听 focus（键盘弹起的可靠信号）
let bubbleGuard = null;    // 聊天气泡 DOM 级「一条一行」防线
let prefsCleanup = null;   // showThread 里偏好/导入监听的清理
let pcOpenPair = null;     // 指向当前讯息页的配对弹层 opener
// 面具变更时由全局事件调用，指向当前打开窗口的「即时重算头像」闭包；
// 只更新已渲染的头像节点，不整页重绘（不打断滚动 / 输入 / 键盘）。
let maskLiveUpdate = null;
let badgesLive = null;   // 指向当前窗口的红点刷新闭包
let proactiveLive = null;     // 主动来信：当前聊天页的打字气泡/逐条渲染闭包
let proactiveListLive = null; // 主动来信：讯息列表刷新闭包
// 全局只注册一次：面具数据变更后立刻重算当前窗口的讯息头像
// 消息发生增删改时通知「实时预览」等旁路界面，detail.chatId 可缺省表示全部刷新。
const emitMsgChange = (chatId) => window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId } }));
const emitFavChanged = () => window.dispatchEvent(new CustomEvent('favorite-changed'));
let favLocateHandler = null;   // render 内注册，避免多次打开 App 重复监听

window.addEventListener('mask-changed', () => { maskLiveUpdate?.(); });

// 全局只注册一次：AI 主动发信 / 主动发回声后置未读红点。
// 触发方写完 messages/moments 记录后派发 new CustomEvent('ai-proactive', {detail:{type:'msg'|'moment'}})。
// 不负责生成内容、不改任何界面，只点亮对应 tab 的红点。
window.addEventListener('ai-proactive', (e) => {
  const d = e.detail || {};
  if (d.type !== 'moment' && d.chatId) {
    // tab 红点已随底部 tab-bar 一起删掉：未读现在落在 C H A T S 的会话行徽章上。
    (async () => {
      const c = await store.get('chats', d.chatId);
      if (c) { await store.put('chats', { ...c, unread: (Number(c.unread) || 0) + 1 }); proactiveListLive?.(); }
    })().catch(() => {});
  } else {
    const key = d.type === 'moment' ? 'unreadMoments' : 'unreadMsg';
    store.kvSet(key, (store.kvGet(key, 0) || 0) + 1);
  }
  badgesLive?.();
});

// 角色主动发信息：只在「当前正打开着的那段对话」实时演出，入库由 proactive.js 负责。
// 消息前「正在输入…」气泡 1-2 秒、每条之间 800-1500ms 由 proactive.js 控制节奏。
window.addEventListener('proactive-typing', (e) => {
  const L = proactiveLive;
  if (L && L.isOpen() && L.chatId() === e.detail?.chatId) L.typing(!!e.detail.show);
});
window.addEventListener('proactive-bubble', (e) => {
  // 推送服务：预览拆分后进发件箱，云端个人推送可配置（失败静默）
  try { window.pbPush?.enqueue?.({ chatId: e.detail?.chatId || '', title: '新消息', text: e.detail?.rec?.content || '', source: 'proactive' }); } catch (_) {}
  const L = proactiveLive;
  if (L && L.isOpen() && L.chatId() === e.detail?.chatId) L.bubble(e.detail.rec);
  proactiveListLive?.();
});

// 统一贴底出口：rAF 节流 + 距底判断。
// 之前 segScroll / scrollBottom / attachKeyboard 三处各自 rAF 滚动，且分段播放用
// behavior:'smooth' 连续触发会互相打断重启 —— 真机上表现为三点/气泡一顿一顿地卡。
// 现在所有滚动都走这里：同一帧只滚一次，瞬时到位，气泡自身的淡入动画负责柔和感。
import { scrollChatBottom, attachKeyboard, fmtTime, fmtDay, fmtDivider, avatarHtml, resolveMsgAvatar } from './chat/view-base.js?v=20261229040116';
import { CHAT_SETTINGS_HTML, wireChatSettings, wireProactiveSettings, wireStateSettings, wireFavorites, wireChatDesignSettings } from './chat/settings-panel.js?v=20261229040116';
import { createProfilePage } from './chat/profile-page.js?v=20261229040116';
import { createGroupUI } from './chat/group/index.js?v=20261229040116';
import { createSoloSettings } from './chat/solo-settings.js?v=20261229040116';
import * as Cards from './chat/cards.js?v=20261229040116';
import { segSleep, attachTranslationUI, chatOrder, sortChats, ensureChatOrder, otherSegmentRow, typingRow, segScroll, animateIn, playSegments, purgeTestChats, purgeSeedCompanion } from './chat/segments.js?v=20261229040116';

export function render(root, ctx) {
  const win = root.parentElement;
  win.classList.add('win-msg'); // 隐藏原 appbar + 启用讯息作用域样式
  root.classList.remove('app-chat');
  root.classList.add('msg-root');
  root.innerHTML = '';

  const shell = el('div', { class: 'app-shell' });
  root.append(shell);

  // 讯息 App 精简后只有两块界面：C H A T S 列表 + 聊天详情页。
  // 「我的资料」不再占一个 tab，而是点底部我的头像打开的覆盖页。
  const pages = {};
  ['msg', 'profile'].forEach(key => {
    const pg = el('div', { class: 'page' + (key === 'msg' ? ' active' : ''), id: 'page-' + key });
    pages[key] = pg;
    shell.append(pg);
  });
  // 聊天详情页（覆盖层）
  const chatPage = el('div', { class: 'page page-chat', id: 'page-chat' });
  shell.append(chatPage);
  // 右上角「···」进入的独立界面（覆盖层）
  const morePage = el('div', { class: 'page page-more', id: 'page-more' });
  shell.append(morePage);
  // 群聊室（仿单聊 chatPage 的覆盖层；morePage 压在它上面做「聊天设置」）
  const pcgRoom = el('div', { class: 'page page-chat pcg-room', id: 'page-pcg-room' });
  shell.append(pcgRoom);
  // 删好友只是收进 friendArchive（2026-12-28 用户要求）；重新加同一个人设时原会话原样回来
  async function restoreFriend(pid) {
    const arc = store.kvGet('friendArchive', {}) || {}; const old = arc[pid]; if (!old) return null;
    if (!(await store.get('personas', pid))) { delete arc[pid]; await store.kvSet('friendArchive', arc); return null; }
    const { archivedAt, ...c } = old; c.updatedAt = Date.now();
    await store.put('chats', c); delete arc[pid]; await store.kvSet('friendArchive', arc);
    return c;
  }
  // 群聊整套 UI（只建一次；聊天页 / 设置页 / 成员页都挂在 shell 上）
  let groupUIInst = null;
  function groupUI() {
    if (groupUIInst) return groupUIInst;
    groupUIInst = createGroupUI({
      host: shell, roomPage: pcgRoom,
      viewBox: () => root.querySelector('#pc-view-group'),
      toast: (m) => toast(m), confirm: (...a) => ctx.confirm(...a), openApp: (id) => ctx.openApp(id),
      openPrivate: async (pid) => {
        const all = await store.getAll('chats');
        let c = all.find(x => x.personaId === pid);
        if (!c) c = await restoreFriend(pid);
        if (!c) {
          const per = await store.get('personas', pid); if (!per) return;
          const order = all.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0) + 1;
          c = { id: store.uid(), title: per.name || '新联系人', preview: '开始新的对话', avatar: per.avatar || '', personaId: pid,
            createdAt: Date.now(), updatedAt: Date.now(), pinned: 0, unread: 0, order };
          await store.put('chats', c);
        }
        showThread(c.id);
      },
      gotoEcho: () => window.dispatchEvent(new Event('pc-open-echo')),
    });
    return groupUIInst;
  }

  // 消息弹窗：注册可见性判断与跳转回调（供全局通知模块决定要不要弹、点击跳到哪）。
  // visible：只有该会话详情页正在前台显示才算「用户看得见」，此时不弹横幅。
  try {
    msgPopup.registerChatHooks({
      visible: (id) => !!(currentChatId && currentChatId === id && chatPage.classList.contains('active') && chatPage.isConnected),
      jump: (id) => { ctx.openApp('chat'); showThread(id); },
    });
  } catch (_) {}

  function switchTab(key) {
    // 兼容旧调用点：任何切 tab 的意图都回到 C H A T S
    activeTab = 'msg';
    Object.entries(pages).forEach(([k, p]) => p.classList.toggle('active', k === 'msg'));
    chatPage.classList.remove('active');
    morePage.classList.remove('active');
    pcgRoom.classList.remove('active');
    groupUIInst?.closeAll();
    if (detachKeyboard) { detachKeyboard(); detachKeyboard = null; }
    currentChatId = null;
    refreshBadges();
    renderMsg();
  }

  // 点底部「我的头像」→ 我的资料覆盖页（不再是 tab）
  async function openProfile() {
    chatPage.classList.remove('active');
    morePage.classList.remove('active');
    pages.msg.classList.remove('active');
    pages.profile.classList.add('active');
    await renderProfile();
  }
  function closeProfile() {
    pages.profile.classList.remove('active');
    pages.msg.classList.add('active');
    renderMsg();
  }

  // 红点口径：只有 AI「主动」发来消息 / 主动发回声才亮。
  // 用户自己发的、AI 被动回复的、历史消息、点赞、自己发布动态都不置未读；
  // 点进对应 tab 视为已读并清零。主动来信方按 markProactiveIncoming 置位。
  function refreshBadges() {
    // 回声/联系人/Myself 三个 tab 都已移除：未读只体现在 CHATS 行徽章上。
  }

  // ============ 讯息（Pocket Chats 设计稿适配；数据全部走 store，不连酒馆）============
  // 视觉照设计稿作用域样式 .pc-page / .pc-root；列表、头像行、进度环、状态、
  // 搜索/筛选/置顶/静音/未读、长按菜单、配对弹层全部接工程真实数据。
  const PC_STATUS = [
    { cn: '隐身', en: 'AWAY', bubble: 'STAY QUIET', dark: false },
    { cn: '在线', en: 'ONLINE', bubble: 'STAY ONLINE', dark: true },
    { cn: '上线', en: 'ACTIVE', bubble: 'JUST ONLINE', dark: true },
  ];
  const PC_TONES = ['g1', 'g2', 'g3', 'g4', 'g5'];
  let pcS = null;
  let pcJustTimer = null;
  let pcAbort = null;
  function pcEnsure() {
    if (!pcS) pcS = {
      filter: 'all', query: '',
      statusIdx: Math.max(0, Math.min(2, Number(store.kvGet('pcMyStatus', 1)) || 0)),
      recent: (store.kvGet('pcRecent', []) || []).filter(w => !/^(Vale|测试助手|测试.*)$/i.test(String(w))),
      presence: store.kvGet('pcPresence', {}) || {},
      muted: store.kvGet('pcMuted', {}) || {},
      tab: store.kvGet('pcTab', 'chats') || 'chats',
    };
    return pcS;
  }
  const pcHl = (text, q) => {
    const safe = escapeHtml(text);
    if (!q) return safe;
    const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
    return safe.replace(re, '<mark>$1</mark>');
  };
  const pcNow = () => {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };

  async function renderMsg() {
    await purgeTestChats();
    await purgeSeedCompanion();
    const S = pcEnsure();
    const p = pages.msg;
    p.classList.add('pc-page');
    p.innerHTML = '';
    const scroll = el('div', { class: 'pc-root page-scroll' });
    p.append(scroll);

    await ensureChatOrder();
    let chats = sortChats(await store.getAll('chats'));
    const allMsgs = await store.getAll('messages');
    const me = (await store.kvAll()).namecard || {};
    const myAvatar = await resolveMsgAvatar(me);
    const lastOf = (c) => allMsgs.filter(m => m.chatId === c.id).sort((x, y) => y.createdAt - x.createdAt)[0];
    const previewOf = (c) => (lastOf(c)?.content || c.preview || '开始新的对话').replace(/\/\/\//g, ' ').trim();
    // 真实头像用 <img> + object-fit:cover：彻底不碰 background-size，
    // 不会被 .av 的 5px 占位点纹平铺成「小格子」，也不依赖 CSS 选择器命中。
    const avHtml = (src, label, tone, extra = '') => src
      ? `<img class="av ${tone} ${extra}" data-img src="${escapeHtml(src)}" alt="${escapeHtml(label || '')}">`
      : `<div class="av ${tone} ${extra}">${escapeHtml((label || '?').slice(0, 1) || '?')}</div>`;

    // ===== 页面骨架（完整设计稿：Chats 视图 + Echo 视图 + 果冻导航）=====
    scroll.innerHTML = `
      <div class="searchbar">
        <svg class="search-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.6" cy="10.6" r="6.4"/><path d="m15.3 15.3 5 5"/></svg>
        <input id="pc-q" type="text" inputmode="search" placeholder="Search" autocomplete="off" aria-label="搜索对话或回声">
        <button class="clear" id="pc-clear" aria-label="清空">×</button>
        <button class="search-go" id="pc-go" aria-label="搜索"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
      </div>
      <div class="kit">
        <span class="lab">RECENT</span>
        <div class="recent" id="pc-recent"></div>
        <div class="online2" id="pc-online" role="button" tabindex="0" aria-label="切换我的状态"><span id="pc-online-text">在线</span><i></i></div>
      </div>
      <div class="strip" id="pc-strip"></div>
      <div class="head">
        <h1 class="title-exit" id="pc-title" title="返回桌面">Chats</h1>
        <div class="right">
          <button class="round pc-exit" id="pc-exit" aria-label="退出到桌面" title="退出到桌面"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
          <button class="create" id="pc-create">Create</button>
          <button class="round" id="pc-more" aria-label="更多操作"><em>•••</em></button>
        </div>
      </div>
      <div class="status"><span class="sub" id="pc-subtitle">POCKET COMPANION OS</span></div>

      <div class="view on" id="pc-view-chats">
        <div id="pc-fr" class="pc-fr"></div>
        <div class="menu" id="pc-menu" role="menu">
          <button data-act="read">Mark all as read</button>
          <button data-act="clear">Clear search</button>
          <button data-act="pin">Pin first chat</button>
          <button data-act="pair">Pair new companion</button>
        </div>
        <div class="tabs">
          <button class="tab on" data-t="all">All <span class="n">0</span></button>
          <button class="tab" data-t="unread">Unread <span class="n">0</span></button>
          <button class="tab" data-t="pinned">Pinned <span class="n">0</span></button>
        </div>
        <p class="count" id="pc-count"></p>
        <ul class="rows" id="pc-rows"></ul>
        <div class="bubblerow">
          <div class="bubble" id="pc-bubble"><span id="pc-bubble-text">STAY ONLINE</span></div>
          <span class="cap">COMPANION OS</span>
        </div>
        <div class="panel">
          <div class="bar"><span>My Pocket</span><em>OWNER</em></div>
          <div class="phead" id="pc-phead" data-act="me" title="点击设置我的内容">
            ${myAvatar ? avHtml(myAvatar, me.name || '我', 'g5', 'me-mini-avatar') : `<div class="av g5 me-mini-avatar">我</div>`}
            <div class="txt"><b>${escapeHtml(me.name || '我')}</b><small>THIS DEVICE · ME</small></div>
            <span class="val on" id="pc-state">ONLINE</span>
          </div>
        </div>
        <div class="dashcard" id="pc-card"><b>+ Add</b><small>PAIR A NEW COMPANION</small></div>
        <div class="friendrow"><button class="friend" id="pc-friend">Add as companion</button></div>
        <div class="dock">
          <div class="capsule" id="pc-dock">
            <div class="lab"><b>Message</b><small id="pc-dock-sub">all read</small></div>
            <div class="stack" id="pc-stack"></div>
          </div>
          <button class="sq" id="pc-send" aria-label="新建对话"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
        </div>
      </div>

      <div class="view" id="pc-view-echo">
        <div class="echo-top">
          ${myAvatar ? avHtml(myAvatar, me.name || '我', 'g5') : `<div class="av g5">我</div>`}
          <div class="info"><b>${escapeHtml(me.name || '我')}</b><small id="pc-echo-meta">ECHO STREAM · 像朋友圈一样记录此刻</small></div>
          <button class="echo-post-btn echo-post-btn--ghost" id="pc-echo-ai" data-echo="ai">TA 发一条</button><button class="echo-post-btn" id="pc-echo-post">＋ 发布</button>
        </div>
        <div class="echo-feed" id="pc-echo-feed"></div>
        <div class="dashcard" id="pc-echo-more" style="margin-top:16px;"><b>写一条回声</b><small>WRITE SOMETHING TO THE ECHO STREAM</small></div>
      </div>

      <div class="view" id="pc-view-group">
      </div>`;

    // 果冻导航（常驻不滚动）
    const jelly = el('div', { class: 'bottom-jelly-wrap' });
    jelly.innerHTML = `<div class="jelly-nav" id="pc-jelly" role="tablist" aria-label="主导航">
      <div class="jelly-track"></div><div class="jelly-thumb" id="pc-thumb"></div>
      <button class="jelly-tab on" data-view="chats" role="tab" aria-selected="true">
        <svg class="dual-ico" viewBox="0 0 24 24" aria-hidden="true"><path class="g" d="M18.6 11.4a6.8 6.8 0 0 1-6.8 6.6 7 7 0 0 1-2.9-.6L5.2 18.8l1.2-3.2a6.5 6.5 0 0 1-1.2-3.8A6.8 6.8 0 0 1 12 5a6.6 6.6 0 0 1 6.6 6.4z"/><circle class="kf" cx="9.6" cy="11.2" r="1.15"/><circle class="kf" cx="14.4" cy="11.2" r="1.15"/></svg>Chats</button>
      <button class="jelly-tab" data-view="echo" role="tab" aria-selected="false">
        <svg class="dual-ico" viewBox="0 0 24 24" aria-hidden="true"><path class="g" d="M5 11a7 7 0 0 1 14 0v2.4a2.4 2.4 0 0 1-2.4 2.4h-1v-4.2H19"/><path class="g" d="M5 11v2.4A2.4 2.4 0 0 0 7.4 15.8h1v-4.2H5"/><path class="k" d="M9.8 10.4v3.2M12 9.1v5.8M14.2 10.4v3.2"/></svg>Echo</button>
      <button class="jelly-tab" data-view="group" role="tab" aria-selected="false">
        <svg class="dual-ico" viewBox="0 0 24 24" aria-hidden="true"><circle class="g" cx="9.2" cy="8.8" r="2.8"/><path class="g" d="M4.2 18.6c.6-2.6 2.4-4 5-4s4.4 1.4 5 4"/><circle class="kf" cx="16.2" cy="9.6" r="2.3"/><path class="k" d="M14.6 14.8c2.8-.2 4.6 1.1 5.2 3.8"/></svg>群聊</button>
    </div>`;
    p.append(jelly);

    // 弹层 / 菜单 / toast
    const mask = el('div', { class: 'mask', id: 'pc-mask', role: 'dialog', 'aria-modal': 'true' });
    mask.innerHTML = `<div class="sheet"><h3>添加联系人</h3>
      <div class="hint">已创建在人设卡里的角色 · 点一下就加到 C H A T S</div>
      <div class="pc-pick-list" id="pc-pick-list"></div>
      <div class="btns"><button class="cancel" id="pc-sh-cancel">取消</button></div></div>`;
    p.append(mask);
    const echoMask = el('div', { class: 'mask', id: 'pc-echo-mask', role: 'dialog', 'aria-modal': 'true' });
    echoMask.innerHTML = `<div class="sheet"><h3>发布回声</h3>
      <div class="hint">WRITE SOMETHING TO THE ECHO STREAM</div>
      <textarea id="pc-echo-input" maxlength="280" placeholder="此刻在想什么？"></textarea>
      <div class="btns"><button class="cancel" id="pc-echo-cancel">Cancel</button><button class="ok" id="pc-echo-ok">Post</button></div></div>`;
    p.append(echoMask);
    const rowMenuEl = el('div', { class: 'menu rowmenu', id: 'pc-rowmenu', role: 'menu' });
    rowMenuEl.innerHTML = `<button data-act="pin">Pin to top</button><button data-act="unread">Mark unread</button><button data-act="mute">Mute</button><button data-act="delete">Delete</button>`;
    p.append(rowMenuEl);
    const toastEl = el('div', { class: 'toast', id: 'pc-toast' });
    p.append(toastEl);

    const $ = (id) => p.querySelector('#' + id);
    let toastTimer = null;
    const pcToast = (msg) => {
      toastEl.textContent = msg; toastEl.classList.add('on');
      clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), 1800);
    };
    const savePc = () => {
      store.kvSet('pcMyStatus', S.statusIdx); store.kvSet('pcRecent', S.recent);
      store.kvSet('pcPresence', S.presence); store.kvSet('pcMuted', S.muted);
    };
    const pcHl = (text, q) => {
      const safe = escapeHtml(text);
      if (!q) return safe;
      const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
      return safe.replace(re, '<mark>$1</mark>');
    };
    const unreadOf = (c) => Number(c.unread) || 0;
    const mutedOf = (c) => !!S.muted[c.id];
    const toneOf = (i) => PC_TONES[i % 5];
    const pcNow = () => { const d = new Date(); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
    const closeSheet = () => mask.classList.remove('on');
    const closeEchoSheet = () => echoMask.classList.remove('on');

    // ===== 状态 / RECENT / 头像行 =====
    function renderStatus() {
      const st = PC_STATUS[S.statusIdx];
      $('pc-online-text').textContent = st.cn;
      $('pc-online').classList.toggle('on', st.dark);
      $('pc-bubble-text').textContent = st.bubble;
      $('pc-state').textContent = st.en;
      $('pc-state').classList.toggle('on', st.dark);
    }
    function setStatus(i) {
      S.statusIdx = i; renderStatus(); savePc();
      clearTimeout(pcJustTimer);
      if (i === 2) pcJustTimer = setTimeout(() => { S.statusIdx = 1; renderStatus(); savePc(); }, 3200);
      pcToast('状态已切为「' + PC_STATUS[i].cn + '」');
    }
    const cycleStatus = () => setStatus((S.statusIdx + 1) % 3);
    function renderRecent() {
      $('pc-recent').innerHTML = S.recent.map(k => `<button data-kw="${escapeHtml(k)}">${escapeHtml(k)}</button>`).join('');
    }
    const recordRecent = (name) => {
      if (!name) return;
      S.recent = [name, ...S.recent.filter(x => x !== name)].slice(0, 4);
      savePc(); renderRecent();
    };
    let stripStates = {};
    for (const c of chats.slice(0, 4)) {
      try {
        const st = await characterState.getState(c.personaId || c.id);
        if (st && (st.affection != null || st.anxiety != null)) stripStates[c.id] = st;
      } catch (_) {}
    }
    function renderStrip() {
      const add = `<div class="cell" data-act="add"><div class="circle dash">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5.5v13M5.5 12h13"/></svg>
        </div><label>Add story</label></div>`;
      const cells = chats.slice(0, 4).map((c, i) => {
        const st = stripStates[c.id];
        const pct = st ? Math.max(0, Math.min(100, Math.round(Number(st.affection) || 0))) : null;
        const on = S.presence[c.id] !== false;
        return `<div class="cell" data-act="strip" data-id="${escapeHtml(c.id)}">
          <div class="circle">
            <svg class="ring" viewBox="0 0 60 60"><circle class="ring-bg" cx="30" cy="30" r="27.5"/>
            <circle class="ring-fg" cx="30" cy="30" r="27.5" pathLength="100" style="--p:${pct || 0}"/></svg>
            ${avHtml(c.avatar, c.title, toneOf(i))}
            ${pct !== null ? `<span class="pct" title="好感度">${pct}%</span>` : ''}
            <span class="presence ${on ? 'on' : ''}" data-pres="${escapeHtml(c.id)}" title="${escapeHtml(c.title)} · ${on ? '在线' : '隐身'}"></span>
          </div><label>${escapeHtml(c.title)}</label></div>`;
      }).join('');
      $('pc-strip').innerHTML = add + cells;
    }
    function renderStack() {
      $('pc-stack').innerHTML = chats.slice(0, 3).map((c, i) => avHtml(c.avatar, c.title, toneOf(i))).join('');
    }
    function updateTabs() {
      const c = { all: chats.length, unread: chats.filter(x => unreadOf(x)).length, pinned: chats.filter(x => x.pinned).length };
      p.querySelectorAll('[data-t]').forEach(b => { const n = b.querySelector('.n'); if (n) n.textContent = c[b.dataset.t]; });
    }

    // ===== Chats 视图 =====
    function renderChats() {
      const q = S.query.trim().toLowerCase();
      const list = chats.filter(c => {
        if (S.filter === 'unread' && !unreadOf(c)) return false;
        if (S.filter === 'pinned' && !c.pinned) return false;
        if (q && !(c.title.toLowerCase().includes(q) || previewOf(c).toLowerCase().includes(q))) return false;
        return true;
      });
      if (list.length) {
        $('pc-rows').innerHTML = list.map((c, i) => {
          const un = unreadOf(c), muted = mutedOf(c), tick = lastOf(c)?.role === 'user';
          return `<li class="row" data-id="${escapeHtml(c.id)}">
            ${avHtml(c.avatar, c.title, toneOf(i))}
            <div class="txt"><b>${pcHl(c.title, q)}${c.pinned ? '<span class="pin-dot" title="置顶"></span>' : ''}${muted ? '<span class="muted-tag">MUTE</span>' : ''}</b>
              <small>${pcHl(previewOf(c), q)}</small></div>
            <div class="meta"><time>${escapeHtml(fmtDay(c.updatedAt))}</time>
              ${un ? `<span class="badge ${muted ? 'muted' : ''}">${un}</span>` : (tick ? '<span class="tick">✓✓</span>' : '')}
            </div></li>`;
        }).join('');
      } else {
        let empty = '';
        if (q) empty = `<li class="empty">No result for “${escapeHtml(S.query.trim())}”<br><button class="empty-btn" data-empty="reset-search">Reset search</button></li>`;
        else if (S.filter === 'unread') empty = `<li class="empty">All caught up<br><button class="empty-btn" data-empty="all">View all</button></li>`;
        else if (S.filter === 'pinned') empty = `<li class="empty">No pinned chats<br><button class="empty-btn" data-empty="pin-first">Pin first chat</button></li>`;
        else empty = `<li class="empty">No chats here<br><button class="empty-btn" data-empty="add">＋ 添加联系人</button></li>`;
        $('pc-rows').innerHTML = empty;
      }
      const un = chats.reduce((a, b) => a + unreadOf(b), 0);
      $('pc-count').textContent = `${list.length} CHAT${list.length === 1 ? '' : 'S'} · ${un} UNREAD`;
      $('pc-dock-sub').textContent = `${un ? un + ' unread' : 'all read'} · ${pcNow()}`;
      $('pc-clear').classList.toggle('on', !!S.query);
      updateTabs(); renderStack(); renderStatus(); renderStrip(); renderFR().catch(() => {});
    }

    // ===== Echo 视图（真实 moments 数据）=====
    const echoState = () => store.kvGet('pcEchoState', {}) || {};
    const saveEchoState = (o) => store.kvSet('pcEchoState', o);
    const echoTime = (ts) => {
      const d = new Date(ts || Date.now());
      const hm = String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
      return `${d.getMonth()+1}月${d.getDate()}日 · ${hm}`;
    };
    const mediaSVG = (kind) => kind === 'wave'
      ? `<svg viewBox="0 0 360 180" preserveAspectRatio="xMidYMid slice"><rect width="360" height="180" fill="#f0f0f3"/><g stroke="#cfcfd5" stroke-width="1.4" fill="none"><path d="M24 96c30-44 60-44 90 0s60 44 90 0 60-44 90 0 60 44 66 0"/><path d="M24 116c30-30 60-30 90 0s60 30 90 0 60-30 90 0 60 30 66 0"/></g><circle cx="180" cy="96" r="26" fill="#1f1f23"/><circle cx="180" cy="96" r="8" fill="#f0f0f3"/></svg>`
      : `<svg viewBox="0 0 360 180" preserveAspectRatio="xMidYMid slice"><rect width="360" height="180" fill="#f1f1f4"/><circle cx="272" cy="54" r="34" fill="#e2e2e6"/><circle cx="286" cy="46" r="28" fill="#f1f1f4"/><path d="M0 142c70-16 128-18 196-4 54 10 102 8 164-8v50H0z" fill="#e6e6ea"/><path d="M0 154c82-10 154-8 232 2 46 6 86 4 128-4v28H0z" fill="#dcdce1"/><line x1="48" y1="32" x2="48" y2="86" stroke="#c8c8ce" stroke-width="1.5"/><circle cx="48" cy="90" r="2.5" fill="#232326"/></svg>`;
    const ECHO_ENG = () => import('../system/moments-engine.js?v=20261229040116');
    // 好友申请：被删的角色发来的验证消息，通过就把 TA 的对话加回来
    async function renderFR() {
      const box = $('pc-fr'); if (!box) return;
      const F = await import('../system/friend-request.js?v=20261229040116');
      const pend = (await F.listRequests()).filter(r => r.status === 'pending');
      const pm = Object.fromEntries(((await store.getAll('personas')) || []).map(x => [x.id, x]));
      box.innerHTML = pend.map(r => { const per = pm[r.characterId] || {}; return `<div class="pc-fr__card">
        ${avHtml(per.avatar || '', per.name || r.name || '?', 'g3')}
        <div class="pc-fr__t"><b>${escapeHtml(per.name || r.name || 'TA')} 申请添加你为好友</b><small>${escapeHtml(r.text || '')}</small></div>
        <button class="pc-fr__no" data-fr="no" data-id="${escapeHtml(r.id)}">拒绝</button><button class="pc-fr__ok" data-fr="ok" data-id="${escapeHtml(r.id)}" data-pid="${escapeHtml(r.characterId)}">通过</button></div>`; }).join('');
    }
    async function renderEcho() {
      const feed = $('pc-echo-feed'); if (!feed) return;
      const openBox = feed.querySelector('.echo-comment-input[style*="flex"]')?.closest('.echo-card')?.dataset.eid || '';
      const q = S.query.trim().toLowerCase();
      const items = (await store.getAll('moments')).sort((a, b) => b.createdAt - a.createdAt);
      const allCm = (await store.getAll('momentsComments')) || [];
      const pmap = Object.fromEntries(((await store.getAll('personas')) || []).map(x => [x.id, x]));
      const es = echoState();
      const txt = (e) => String(e.text || e.content || '');
      const list = items.filter(e => !q || txt(e).toLowerCase().includes(q) || String(e.author || '').toLowerCase().includes(q));
      $("pc-echo-meta").textContent = `${items.length} 条回声`;
      if (!list.length) {
        feed.innerHTML = `<div class="empty">${q ? '没有匹配的回声' : '还没有回声'}<br><button class="empty-btn" data-echo="post">写第一条</button></div>`;
        return;
      }
      feed.innerHTML = list.map((e, i) => {
        const st = es[e.id] || {};
        const cms = allCm.filter(c => c.postId === e.id).sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
        const legacy = (st.comments || []).map(c => ({ author: c.who, text: c.text }));
        const comments = [...legacy, ...cms];
        const author = e.author || '我';
        const role = e.roleId ? pmap[e.roleId] : null;
        const avatar = role?.avatar || (!e.roleId ? (myAvatar || '') : '');
        const likedBy = [...(e.liked ? [me.name || '我'] : []), ...((e.likedBy || []).filter(Boolean))];
        const media = e.mediaId
          ? `<img src="${escapeHtml(String(e.mediaId).startsWith('data:') ? e.mediaId : '')}" style="width:100%;height:100%;object-fit:cover">`
          : mediaSVG(i % 2 ? 'wave' : 'moon');
        const cmHtml = comments.map(c => {
          const parent = c.parentId ? cms.find(x => x.id === c.parentId) : null;
          const reply = parent && parent.author !== c.author ? `<i>回复 ${escapeHtml(parent.author)}</i>` : '';
          return `<div class="echo-comment"><b>${escapeHtml(c.author || '我')}</b>${reply}${escapeHtml(c.text || '')}</div>`;
        }).join('');
        return `<article class="echo-card${e.roleId ? ' is-role' : ''}" data-eid="${escapeHtml(e.id)}">
          <div class="echo-head">
            ${avHtml(avatar, author, toneOf(i))}
            <div class="who"><b>${pcHl(author, q)}</b><small>${escapeHtml(echoTime(e.createdAt))}</small></div>
            <span class="echo-no">ECHO #${String(items.length - i).padStart(3,'0')}</span>
          </div>
          <div class="echo-text">${pcHl(txt(e), q)}</div>
          ${e.innerThought && e.roleId ? `<div class="echo-thought">心声 · ${escapeHtml(e.innerThought)}</div>` : ''}
          <div class="echo-media">${media}<span class="tag-media">${e.mediaId ? 'PHOTO' : (i % 2 ? 'RESONANCE · 01' : 'NIGHT · 35MM')}</span></div>
          <div class="echo-actions">
            <button class="echo-act like-btn ${e.liked ? 'liked' : ''}" data-echo="like" data-id="${escapeHtml(e.id)}"><svg viewBox="0 0 24 24"><path d="M12 21s-7-4.4-9.5-8.8C.8 9 2.6 5.5 6 5.5c2 0 3.4 1 4.2 2.3.8-1.3 2.2-2.3 4.2-2.3 3.4 0 5.2 3.5 3.5 6.7C19 16.6 12 21 12 21z"/></svg><span>${e.likes || 0}</span></button>
            <button class="echo-act echo-btn ${st.echoed ? 'echoed' : ''}" data-echo="res" data-id="${escapeHtml(e.id)}"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3.2"/></svg><span>回声 ${st.echoes || 0}</span></button>
            <button class="echo-act comment-btn" data-echo="comment" data-id="${escapeHtml(e.id)}"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-3.1-6.3L20 4l-1 4.2A7.9 7.9 0 0 1 20 12z"/></svg><span>${comments.length}</span></button>
          </div>
          ${likedBy.length ? `<div class="echo-likedby">♥ ${escapeHtml(likedBy.join('、'))}</div>` : ''}
          ${comments.length ? `<div class="echo-comments">${cmHtml}</div>` : ''}
          <div class="echo-comment-input" style="display:${openBox === e.id ? 'flex' : 'none'};"><input type="text" maxlength="80" placeholder="${e.roleId ? '回复 ' + escapeHtml(author) + '…' : '留下一句回声...'}"><button type="button" data-echo="send-comment" data-id="${escapeHtml(e.id)}">发送</button></div>
        </article>`;
      }).join('');
    }

    // ===== 果冻导航：切换 Chats / Echo / 群聊 三视图 =====
    const VIEWS = ['chats', 'echo', 'group'];
    let jellyIdx = Math.max(0, VIEWS.indexOf(S.tab));
    let jellyDrag = null;
    const jellyHalf = () => ($('pc-jelly').getBoundingClientRect().width - 10) / VIEWS.length;
    function updateThumb(idx, animate = true) {
      const thumb = $('pc-thumb');
      thumb.style.transition = animate ? 'transform .62s cubic-bezier(.34,1.56,.64,1)' : 'none';
      thumb.style.transform = `translate3d(${idx * jellyHalf()}px,0,0)`;
    }
    function switchMainTab(tab) {
      if (!VIEWS.includes(tab)) tab = 'chats';
      S.tab = tab; store.kvSet('pcTab', tab);
      jellyIdx = VIEWS.indexOf(tab);
      p.querySelectorAll('.jelly-tab').forEach(b => {
        const on = b.dataset.view === tab;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      $('pc-view-chats').classList.toggle('on', tab === 'chats');
      $('pc-view-echo').classList.toggle('on', tab === 'echo');
      $('pc-view-group').classList.toggle('on', tab === 'group');
      $('pc-title').textContent = tab === 'chats' ? 'Chats' : tab === 'echo' ? 'Echo' : 'Groups';
      $('pc-subtitle').textContent = tab === 'chats' ? 'POCKET COMPANION OS'
        : tab === 'echo' ? 'ECHO · MOMENTS & RESONANCE' : 'GROUPS · 群通知 & 群管理';
      $('pc-create').textContent = tab === 'chats' ? 'Create' : tab === 'echo' ? '发布' : '建群';
      updateThumb(jellyIdx);
      if (tab === 'chats') renderChats();
      else if (tab === 'echo') renderEcho();
      else renderGroupView();
    }

    // ===== 群聊 tab：整套在 chat/group/（列表 · 建群 · 聊天页 · 设置 · 成员）=====
    const renderGroupView = () => groupUI().renderList();
    const openPcgCreate = () => groupUI().openCreate();
    const closePcgCreate = () => {};

    // ===== 添加弹层：列出人设卡已创建的人 + 虚拟电话码 =====
    async function openSheet() {
      await ensurePhoneCodes();
      const pCreated = (x) => Number(x?.createdAt) || Number(x?.updatedAt) || 0;
      const items = (await store.getAll('personas')).sort((a, b) =>
        (pCreated(b) - pCreated(a)) || String(a.id || '').localeCompare(String(b.id || '')));
      $('pc-pick-list').innerHTML = items.length
        ? items.map(x => `<button class="pc-pick" data-id="${escapeHtml(x.id)}">
            ${avHtml(x.avatar, x.name, 'g3')}
            <span class="pc-pick-txt"><b>${escapeHtml(x.name)}</b><small>${escapeHtml(formatPhoneCode(x.phoneCode))}</small></span>
            <span class="pc-pick-tag">${chats.some(c => c.personaId === x.id) ? '已在列表' : '添加'}</span>
          </button>`).join('')
        : `<div class="pc-pick-empty">人设卡里还没有角色，先去创建一个</div>`;
      mask.classList.add('on');
    }
    async function pickPersona(id) {
      const persona = (await store.getAll('personas')).find(x => x.id === id);
      if (!persona) return;
      if (chats.find(c => c.personaId === id)) { closeSheet(); pcToast('已经在 C H A T S 里了'); return; }
      const back = await restoreFriend(id);
      if (back) { chats = sortChats([back, ...chats]); closeSheet(); renderChats(); pcToast('加回来了，聊天记录和记忆都在'); return; }
      const c = {
        id: store.uid(), title: persona.name, preview: '开始新的对话',
        avatar: persona.avatar || '', personaId: id,
        createdAt: Date.now(), updatedAt: Date.now(), pinned: 0, unread: 0,
        order: Math.max(0, ...chats.map(chatOrder)) + 1,
      };
      await store.put('chats', c);
      chats = sortChats([c, ...chats]);
      closeSheet(); renderChats();
      pcToast('已添加 ' + persona.name);
    }
    const openEchoSheet = () => { $('pc-echo-input').value = ''; echoMask.classList.add('on'); setTimeout(() => $('pc-echo-input').focus(), 120); };
    async function postEcho() {
      const text = $('pc-echo-input').value.trim();
      if (!text) { pcToast('写点什么再发吧'); return; }
      const rec = { id: store.uid(), text, author: me.name || '我', roleId: '', liked: false, likes: 0, createdAt: Date.now() };
      await store.put('moments', rec);
      closeEchoSheet(); await renderEcho(); pcToast('已发布回声');
      // TA 按人设来点赞 / 评论（没连 API 只点赞）
      ECHO_ENG().then(E => E.onUserPost(rec)).catch(() => {});
    }

    // ===== 菜单 / 行菜单 =====
    const menuEl = $('pc-menu');
    const closeMenus = () => { menuEl.classList.remove('on'); rowMenuEl.classList.remove('on'); };
    let rowMenuId = null, lpTimer = null, lpX = 0, lpY = 0, suppressUntil = 0;
    function openRowMenu(row, x, y) {
      const c = chats.find(v => v.id === row.dataset.id);
      if (!c) return;
      rowMenuId = c.id;
      rowMenuEl.querySelector('[data-act="pin"]').textContent = c.pinned ? 'Unpin' : 'Pin to top';
      rowMenuEl.querySelector('[data-act="unread"]').textContent = unreadOf(c) ? 'Mark read' : 'Mark unread';
      rowMenuEl.querySelector('[data-act="mute"]').textContent = mutedOf(c) ? 'Unmute' : 'Mute';
      rowMenuEl.classList.add('on');
      const m = rowMenuEl.getBoundingClientRect(), w = p.getBoundingClientRect();
      rowMenuEl.style.left = Math.max(10, Math.min(x - w.left, w.width - m.width - 10)) + 'px';
      rowMenuEl.style.top = Math.max(10, Math.min(y - w.top, w.height - m.height - 10)) + 'px';
      suppressUntil = Date.now() + 420;
    }
    function openMoreMenu() {
      if (menuEl.classList.contains('on')) { menuEl.classList.remove('on'); return; }
      menuEl.classList.add('on');
      const anchor = $('pc-more').getBoundingClientRect(), w = p.getBoundingClientRect(), m = menuEl.getBoundingClientRect();
      menuEl.style.left = Math.max(10, Math.min(anchor.right - w.left - m.width, w.width - m.width - 10)) + 'px';
      menuEl.style.top = (anchor.bottom - w.top + 8) + 'px';
    }

    // ===== 事件委托 =====
    if (pcAbort) pcAbort.abort();
    pcAbort = new AbortController();
    const sig = { signal: pcAbort.signal };
    {
      p.addEventListener('input', (e) => { if (e.target.id === 'pc-q') { pcEnsure().query = e.target.value; if (S.tab === 'chats') renderChats(); else if (S.tab === 'echo') renderEcho(); } }, sig);
      // 统一实时渲染总线：其它入口建群/真发一轮时，群聊 tab 也跟着实时重画
      window.addEventListener('pb-live-repaint', () => { if (S.tab === 'group' && p.isConnected) renderGroupView(); }, sig);
      ['yyk-moment-post', 'yyk-moment-comment', 'yyk-moment-reply'].forEach(n => window.addEventListener(n, () => {
        if (S.tab === 'echo' && p.isConnected && !p.querySelector('.echo-comment-input input:focus')) renderEcho();
      }, sig));
      window.addEventListener('pc-open-echo', () => { if (p.isConnected) switchMainTab('echo'); }, sig);
      window.addEventListener('yyk-friend-request', () => { if (p.isConnected) renderFR().catch(() => {}); }, sig);
      p.addEventListener('click', async (e) => {
        if (Date.now() < suppressUntil && !e.target.closest('.menu')) return;
        const S2 = pcEnsure();
        // 标题回桌面
        if (e.target.closest('.title-exit, #pc-exit')) { ctx.goHome(); return; }
        // 我的头像 → 我的内容设置
        if (e.target.closest('#pc-phead')) { openProfile(); return; }
        // 搜索
        if (e.target.closest('#pc-clear')) { S2.query = ''; $('pc-q').value = ''; S.tab === 'chats' ? renderChats() : renderEcho(); pcToast('已清空搜索'); return; }
        if (e.target.closest('#pc-go')) {
          const v = $('pc-q').value.trim();
          if (!v) { $('pc-q').focus(); return; }
          S2.query = v; recordRecent(v); S.tab === 'chats' ? renderChats() : renderEcho(); pcToast('搜索 ' + v); return;
        }
        const rb = e.target.closest('[data-kw]');
        if (rb) { S2.query = rb.dataset.kw; $('pc-q').value = rb.dataset.kw; recordRecent(rb.dataset.kw); S.tab === 'chats' ? renderChats() : renderEcho(); pcToast('搜索 ' + rb.dataset.kw); return; }
        // 头像行
        const pres = e.target.closest('[data-pres]');
        if (pres) {
          e.stopPropagation();
          const id = pres.dataset.pres;
          S2.presence[id] = S2.presence[id] === false;
          savePc(); renderStrip();
          pcToast((chats.find(c => c.id === id)?.title || id) + (S2.presence[id] === false ? ' 已隐身' : ' 已上线'));
          return;
        }
        const cell = e.target.closest('.cell');
        if (cell) {
          if (cell.dataset.act === 'add') { openSheet(); return; }
          const c = chats.find(x => x.id === cell.dataset.id);
          if (c) { S2.query = c.title; $('pc-q').value = c.title; recordRecent(c.title); renderChats(); pcToast('已定位到 ' + c.title); }
          return;
        }
        // 状态切换
        if (e.target.closest('#pc-bubble, #pc-online')) { cycleStatus(); return; }
        // 标题行菜单
        if (e.target.closest('#pc-more')) { e.stopPropagation(); openMoreMenu(); return; }
        const mb = e.target.closest('#pc-menu button');
        if (mb) {
          const a = mb.dataset.act;
          if (a === 'read') { for (const c of chats) if (unreadOf(c)) await store.put('chats', { ...c, unread: 0 }); chats = chats.map(c => ({ ...c, unread: 0 })); renderChats(); pcToast('已全部标为已读'); }
          if (a === 'clear') { S2.query = ''; S2.filter = 'all'; $('pc-q').value = ''; p.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === 'all')); renderChats(); pcToast('已重置筛选'); }
          if (a === 'pin') { if (chats[0]) { const n = { ...chats[0], pinned: chats[0].pinned ? 0 : 1 }; await store.put('chats', n); chats = sortChats(chats); renderChats(); pcToast(n.pinned ? '已置顶第一条' : '已取消置顶'); } }
          if (a === 'pair') openSheet();
          closeMenus(); return;
        }
        // 分段筛选
        const tab = e.target.closest('[data-t]');
        if (tab) {
          p.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === tab));
          S2.filter = tab.dataset.t; renderChats(); pcToast(tab.textContent.trim().split(/\s+/)[0] + ' · 已筛选'); return;
        }
        // 添加弹层
        if (e.target.closest('#pc-sh-cancel') || e.target === mask) { closeSheet(); return; }
        const pb = e.target.closest('.pc-pick');
        if (pb) { await pickPersona(pb.dataset.id); return; }
        // 发布回声弹层
        if (e.target.closest('#pc-echo-cancel') || e.target === echoMask) { closeEchoSheet(); return; }
        if (e.target.closest('#pc-echo-ok')) { await postEcho(); return; }
        if (e.target.closest('#pc-create')) {
          if (S.tab === 'chats') openSheet(); else if (S.tab === 'echo') openEchoSheet(); else openPcgCreate();
          return;
        }
        const frb = e.target.closest('[data-fr]');
        if (frb) {
          const F = await import('../system/friend-request.js?v=20261229040116');
          if (frb.dataset.fr === 'ok') { await F.handleAcceptFriendRequest(frb.dataset.pid); chats = sortChats(await store.getAll('chats')); pcToast('已通过'); }
          else { await F.rejectFriendRequest(frb.dataset.id); pcToast('已拒绝'); }
          renderChats(); return;
        }
        // Echo 动作
        const ea = e.target.closest('[data-echo]');
        if (ea) {
          const a = ea.dataset.echo, id = ea.dataset.id;
          if (a === 'post') { openEchoSheet(); return; }
          if (a === 'ai') {
            ea.disabled = true; pcToast('TA 正在想发什么…');
            try { const r = await (await ECHO_ENG()).triggerImmediatePost();
              pcToast(r?.skipped === 'no-api' ? '先在设置里连上 API' : r?.skipped === 'no-persona' ? '先在人设卡激活一个角色' : r?.skipped ? 'TA 在睡觉时段或引擎已关闭' : 'TA 发了一条回声');
            } catch (_) { pcToast('引擎未就绪'); }
            ea.disabled = false; await renderEcho(); return;
          }
          if (a === 'like') {
            const m = (await store.getAll('moments')).find(x => x.id === id);
            if (m) { await store.put('moments', { ...m, liked: !m.liked, likes: (m.likes || 0) + (m.liked ? -1 : 1) }); await renderEcho(); }
            return;
          }
          if (a === 'res') {
            const es = echoState(); const st = es[id] || {};
            st.echoed = !st.echoed; st.echoes = Math.max(0, (st.echoes || 0) + (st.echoed ? 1 : -1));
            es[id] = st; saveEchoState(es); await renderEcho(); pcToast(st.echoed ? '已回声' : '已取消回声'); return;
          }
          if (a === 'comment') {
            const card = ea.closest('.echo-card'), box = card?.querySelector('.echo-comment-input');
            if (box) { box.style.display = box.style.display === 'none' ? 'flex' : 'none'; if (box.style.display !== 'none') box.querySelector('input').focus(); }
            return;
          }
          if (a === 'send-comment') {
            const card = ea.closest('.echo-card'), inp = card?.querySelector('.echo-comment-input input');
            const text = (inp?.value || '').trim();
            if (!text) return;
            const prev = ((await store.getAll('momentsComments')) || []).filter(c => c.postId === id).sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0)).slice(-1)[0];
            await store.put('momentsComments', { id: store.uid(), postId: id, author: me.name || '我', roleId: '', text, parentId: prev?.id || '', createdAt: Date.now(), source: 'user' });
            inp.value = ''; await renderEcho(); pcToast('已留下回声');
            ECHO_ENG().then(E => E.onUserComment(id)).then(r => { if (r?.skipped === 'no-api') pcToast('连上 API 后 TA 才会回复'); }).catch(() => {});
            return;
          }
          return;
        }
        // 行菜单动作
        const rmb = e.target.closest('#pc-rowmenu button');
        if (rmb) {
          const c = chats.find(x => x.id === rowMenuId);
          closeMenus();
          if (!c) return;
          const a = rmb.dataset.act;
          if (a === 'pin') { const n = { ...c, pinned: c.pinned ? 0 : 1 }; await store.put('chats', n); Object.assign(c, n); renderChats(); pcToast(n.pinned ? '已置顶' : '已取消置顶'); }
          if (a === 'unread') { const n = { ...c, unread: unreadOf(c) ? 0 : 1 }; await store.put('chats', n); Object.assign(c, n); renderChats(); pcToast(n.unread ? '已标为未读' : '已标为已读'); }
          if (a === 'mute') { S2.muted[c.id] = !S2.muted[c.id]; savePc(); renderChats(); pcToast(S2.muted[c.id] ? '已静音' : '已取消静音'); }
          if (a === 'delete') {
            const ok = await ctx.confirm('删除好友？', `「${c.title}」从列表移除；聊天记录和记忆都留着，重新加回来就恢复。`, { okText: '删除', danger: true });
            if (ok) { if (c.personaId) { const arc = store.kvGet('friendArchive', {}) || {}; arc[c.personaId] = { ...c, archivedAt: Date.now() }; await store.kvSet('friendArchive', arc); } await store.del('chats', c.id); chats = chats.filter(x => x.id !== c.id); renderChats(); pcToast('已删除 ' + c.title);
              // 被删的那个人过一会儿会发来好友申请（按 TA 的人设写验证消息）
              if (c.personaId) { const pid = c.personaId; const d = store.kvGet('echoReactDelay', null); setTimeout(() => { import('../system/friend-request.js?v=20261229040116').then(F => F.triggerDeleteFriendReaction(pid)).catch(() => {}); }, d != null ? Number(d) : 8000 + Math.random() * 12000); } }
          }
          return;
        }
        // 空态按钮
        const eb = e.target.closest('.empty-btn');
        if (eb) {
          const a = eb.dataset.empty;
          if (a === 'reset-search') { S2.query = ''; S2.filter = 'all'; $('pc-q').value = ''; p.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === 'all')); renderChats(); }
          if (a === 'all') { S2.filter = 'all'; p.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === 'all')); renderChats(); }
          if (a === 'pin-first') { if (chats[0]) { const n = { ...chats[0], pinned: 1 }; await store.put('chats', n); Object.assign(chats[0], n); S2.filter = 'pinned'; p.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === 'pinned')); renderChats(); pcToast('已置顶第一条'); } }
          if (a === 'add') openSheet();
          return;
        }
        // 会话行 → 打开真实聊天
        const row = e.target.closest('.row');
        if (row) {
          const c = chats.find(x => x.id === row.dataset.id);
          if (c) {
            if (unreadOf(c)) { await store.put('chats', { ...c, unread: 0 }); c.unread = 0; }
            recordRecent(c.title);
            showThread(c.id);
          }
          return;
        }
        // 其余入口
        if (e.target.closest('#pc-send, #pc-card, #pc-friend')) { openSheet(); return; }
        if (e.target.closest('#pc-echo-post, #pc-echo-more')) { openEchoSheet(); return; }
        if (e.target.closest('#pc-dock')) {
          for (const c of chats) if (unreadOf(c)) { await store.put('chats', { ...c, unread: 0 }); c.unread = 0; }
          renderChats(); pcToast('未读已清空，去写点什么吧'); return;
        }
        if (!e.target.closest('#pc-menu') && !e.target.closest('#pc-rowmenu')) closeMenus();
      }, sig);
      // 果冻导航：点击 + 拖拽切换
      $('pc-jelly').addEventListener('click', (e) => {
        const b = e.target.closest('.jelly-tab');
        if (b && !jellyMoved) switchMainTab(b.dataset.view);
      }, sig);
      let jellyMoved = false;
      $('pc-jelly').addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        jellyDrag = { x: e.clientX, idx: jellyIdx, half: jellyHalf() };
        jellyMoved = false;
        $('pc-thumb').style.transition = 'none';
        try { $('pc-jelly').setPointerCapture(e.pointerId); } catch (_) {}
      }, sig);
      $('pc-jelly').addEventListener('pointermove', (e) => {
        if (!jellyDrag) return;
        const dx = e.clientX - jellyDrag.x;
        if (Math.abs(dx) > 4) jellyMoved = true;
        const pos = Math.max(-14, Math.min(jellyDrag.idx * jellyDrag.half + dx, (VIEWS.length - 1) * jellyDrag.half + 14));
        $('pc-thumb').style.transform = `translate3d(${pos}px,0,0)`;
      }, sig);
      const endDrag = (e) => {
        if (!jellyDrag) return;
        const dx = (e.clientX || jellyDrag.x) - jellyDrag.x;
        // 轻点（没拖）：按手指落点算第几个 tab —— setPointerCapture 后 click 的 target 不再是 tab，不能靠 click 判断
        if (!jellyMoved && e.type === 'pointerup' && e.clientX) {
          const r = $('pc-jelly').getBoundingClientRect();
          const hit = Math.max(0, Math.min(VIEWS.length - 1, Math.floor((e.clientX - r.left - 5) / jellyDrag.half)));
          jellyDrag = null;
          if (hit !== jellyIdx) switchMainTab(VIEWS[hit]); else updateThumb(jellyIdx);
          return;
        }
        const moved = dx > jellyDrag.half * 0.32 ? 1 : dx < -jellyDrag.half * 0.32 ? -1 : 0;
        const next = Math.max(0, Math.min(VIEWS.length - 1, jellyDrag.idx + moved));
        jellyDrag = null;
        if (next !== jellyIdx) switchMainTab(VIEWS[next]);
        else updateThumb(jellyIdx);
        setTimeout(() => { jellyMoved = false; }, 60);
      };
      $('pc-jelly').addEventListener('pointerup', endDrag, sig);
      $('pc-jelly').addEventListener('pointercancel', endDrag, sig);
      p.addEventListener('pointerdown', (e) => {
        const row = e.target.closest('.row');
        if (!row || (e.button && e.button !== 0)) return;
        lpX = e.clientX; lpY = e.clientY;
        clearTimeout(lpTimer);
        lpTimer = setTimeout(() => openRowMenu(row, lpX, lpY), 550);
      }, sig);
      p.addEventListener('pointerup', () => clearTimeout(lpTimer), sig);
      p.addEventListener('pointercancel', () => clearTimeout(lpTimer), sig);
      p.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - lpX, e.clientY - lpY) > 8) clearTimeout(lpTimer); }, sig);
      p.addEventListener('contextmenu', (e) => { const row = e.target.closest('.row'); if (row) { e.preventDefault(); openRowMenu(row, e.clientX, e.clientY); } }, sig);
      $('pc-echo-input').addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') $('pc-echo-ok').click(); }, sig);
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.contains(p)) { closeSheet(); closeEchoSheet(); closeMenus(); closePcgCreate(); }
      }, sig);
    }
    pcOpenPair = null;
    $('pc-q').value = S.query;
    p.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === S.filter));
    renderRecent();
    switchMainTab(VIEWS.includes(S.tab) ? S.tab : 'chats');
  }

  // ============ 聊天详情 ============
  // 当前打开的单聊上下文：给 showThread 外面的图片/转账弹层用（之前直接引用了 showThread 的局部变量，点了会报错）
  let threadCtx = null;
  async function showThread(chatId) {
    if (abortCtrl) { abortCtrl.abort(); abortCtrl = null; }
    if (detachKeyboard) { detachKeyboard(); detachKeyboard = null; }
    prefsCleanup?.();
    morePage.classList.remove('active');
    currentChatId = chatId;
    const chats = await store.getAll('chats');
    const chat = chats.find(c => c.id === chatId);
    if (!chat) { switchTab('msg'); return; }
    chatPage.classList.add('active');
    chatPage.innerHTML = '';

    const header = el('div', { class: 'chat-header' });
    header.innerHTML = `
      <div class="star-exit" data-act="back" title="退出聊天">${icon('star')}</div>
      <div class="header-center">
        ${avatarHtml(chat.avatar, chat.title, 'header-avatar avatar')}
        <div class="header-namerow"><div class="header-name">${escapeHtml(chat.title)}</div><div class="header-status" data-role="status">在线</div></div>
      </div>
      <div class="more-icon" data-act="more" title="更多" role="button" aria-label="聊天设置"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></div>`;
    header.querySelector('[data-act="back"]').addEventListener('click', () => {
      if (detachKeyboard) { detachKeyboard(); detachKeyboard = null; }
      chatPage.classList.remove('active');
      morePage.classList.remove('active');
      renderMsg();
    });
    header.querySelector('[data-act="more"]').addEventListener('click', () => openMore(chat));
    // 点击聊天界面头像 → 查看「心声状态栏」完整状态面板
    header.querySelector('.header-avatar')?.addEventListener('click', async () => {
      const rid = chat.personaId || chatId;
      if (!characterState.isRoleVisible(rid)) { toast('这个角色的状态卡已隐藏'); return; }
      // 旧存档导入后没有状态记录时，直接重新开始新生成：现场起一份种子，面板立刻可见
      const st = await characterState.ensureState(rid);
      // 心声（thought）：模型每轮都写、解析器已取出，这里落进第一条 assistant 消息的 extra，
      // 只在点头像弹出的心声状态栏里展示，聊天流里不出现任何心声卡片。
      let thought = '';
      try {
        const recs = await store.getByIndex('messages', 'chatId', chatId);
        const last = recs.filter(m => m.extra?.thought).sort((a, b) => b.createdAt - a.createdAt)[0];
        thought = last?.extra?.thought || '';
      } catch (_) {}
      document.querySelectorAll('.state-panel').forEach(x => x.remove());
      const scfg = characterState.getSettings();
      chatPage.append(characterState.renderStatePanel(st, {
        thought, showValues: scfg.showValues !== false, collapsed: !scfg.defaultOpen,
        chatId, roleId: rid, name: chat.title || chat.name || '', avatar: chat.avatar || '',
      }));
    });
    chatPage.append(header);
    const wrap = el('div', { class: 'chat-wrap', id: 'chatWrap' });
    currentWrap = wrap;
    chatPage.append(wrap);
    // 最后一道防线（DOM 级）：不管哪条链路绕过规范化，只要气泡里出现换行类字符，
    // 立刻压成单行。主拆条仍由 splitBubbleLines 负责，这里只防「多行大泡」复现。
    if (bubbleGuard) bubbleGuard.disconnect();
    // 性能：只检查这次变动涉及的气泡（以前每个字符变动都把整屏气泡 textContent 读一遍）
    bubbleGuard = new MutationObserver(recs => {
      const hit = new Set();
      for (const r of recs) {
        const n = r.type === 'characterData' ? r.target.parentElement : r.target;
        const b = n?.closest?.('.msg-bubble-self, .msg-bubble-other'); if (b) hit.add(b);
        if (r.type === 'childList') r.addedNodes.forEach(a => { if (a.nodeType === 1) { if (a.matches('.msg-bubble-self, .msg-bubble-other')) hit.add(a); a.querySelectorAll?.('.msg-bubble-self, .msg-bubble-other').forEach(x => hit.add(x)); } });
      }
      hit.forEach(b => {
        if (b.classList.contains('fh-special-bubble')) return; // 卡片（转账/通话/图片）不是文字气泡
        if (/[\r\n\u2028\u2029\u000b\u000c]/.test(b.textContent)) {
          b.textContent = splitBubbleLines(b.textContent).join(' ');
        }
      });
    });
    bubbleGuard.observe(wrap, { childList: true, subtree: true, characterData: true });
    const allKv = await store.kvAll();
    const me = allKv.namecard || {};
    // 讯息头像与面具同用：按本对话角色绑定的面具取，气泡/历史统一走同一头像
    me.avatar = await resolveMsgAvatar(me, chat.personaId);
    // 自定义聊天背景 + 三点设置页的外观/备注等偏好
    await applyChatBg(wrap);
    let prefs = chatPrefs.getChatPrefs(chatId);
    await chatPrefs.applyChatPage(chatPage, prefs, chat);

    const ready = chatReady(await getConfig());
    if (!ready) {
      const tip = el('div', { class: 'chat-tipcard' });
      tip.innerHTML = `<div>还没配置 API，去「设置」填好 Key 和地址就能聊天了。</div>`;
      const go = el('button', { class: 'chat-tipgo', text: '三步配好', onclick: () => import('../system/quick-setup.js?v=20261229040116').then(m => m.openQuickSetup(ctx)) });
      tip.append(go);
      wrap.append(tip);
    }

    // 历史渲染统一展开：任何记录里含 /// 或换行（含单换行）都按行拆成独立气泡。
    // 只在内存里生成虚拟条目、不改库，刷新与重开会得到完全相同的条数与顺序。
    // 与实时回复、主动来信、mock 共用 splitBubbleLines 同一个口径。
    let msgs = (await store.getByIndex('messages', 'chatId', chatId))
      .sort((a, b) => a.createdAt - b.createdAt)
      .flatMap(m => {
        // 图片/转账是特殊结构化消息，不按文本拆行，原样保留
        if (m.type === 'image' || m.type === 'transfer') return [m];
        const lines = splitBubbleLines(m.content);
        return lines.length > 1
          ? lines.map((s, j) => ({ ...m, content: s, createdAt: m.createdAt + j }))
          : [m];
      });
    threadCtx = { chatId, chat, get msgs() { return msgs; } };
    msgs.forEach((m, i) => {
      const node = bubble(m, i, msgs, chat, me);
      if (node) wrap.append(node);
    });

    const area = el('div', { class: 'input-area' });
    area.innerHTML = `
      <div class="input-wrap">
        <div class="plus-btn" data-act="plus">+</div>
        <textarea class="chat-textarea" rows="1" placeholder="iMessage"></textarea>
        <button class="send-btn send-btn--imsg" data-act="send" aria-label="发送"><svg viewBox="0 0 24 24"><path d="M12 19V5.5M6 11.2 12 5.2l6 6"/></svg></button>
      </div>`;
    chatPage.append(area);
    // ===== 长按一条消息：引用回复 / 收藏 / 删除 =====
    // 菜单挂在聊天页内，按长按坐标定位；引用条出现在输入框上方，
    // 发送时把引述写进第一条 user 消息 extra.quote，刷新后照样渲染。
    let quoteDraft = null;
    let editDraft = null;   // 编辑自己的消息：{ id }，发送键改成保存
    const quoteBar = el('div', { class: 'msg-quote-bar' });
    quoteBar.hidden = true;
    chatPage.insertBefore(quoteBar, area);
    // 自主生成：不加任何按钮、不改输入框，发完几条后空着再点一下发送键，TA 才回
    function paintReplyChip() {}
    const paintQuoteBar = () => {
      if (editDraft) {
        quoteBar.hidden = false;
        quoteBar.innerHTML = `<div class="mqb-line"></div><div class="mqb-txt"><b>编辑消息</b><span>改好后点发送键保存</span></div><button class="mqb-x" aria-label="取消编辑">×</button>`;
        quoteBar.querySelector('.mqb-x').addEventListener('click', () => { editDraft = null; input.value = ''; input.style.height = 'auto'; paintQuoteBar(); });
        return;
      }
      if (!quoteDraft) { quoteBar.hidden = true; quoteBar.innerHTML = ''; return; }
      quoteBar.hidden = false;
      quoteBar.innerHTML = `<div class="mqb-line"></div><div class="mqb-txt"><b>${escapeHtml(quoteDraft.name)}</b><span>${escapeHtml(quoteDraft.content)}</span></div><button class="mqb-x" aria-label="取消引用">×</button>`;
      quoteBar.querySelector('.mqb-x').addEventListener('click', () => { quoteDraft = null; paintQuoteBar(); });
    };
    const actions = el('div', { class: 'msg-actions' });
    chatPage.append(actions);
    const closeActions = () => { actions.classList.remove('on'); actions.dataset.msgId = ''; };
    const openActions = (row, pt) => {
      const id = row.dataset.msgId;
      const m = msgs.find(x => x.id === id);
      if (!m) return;
      const fav = (store.kvGet('favoriteMessages', []) || []).includes(id);
      actions.dataset.msgId = id;
      actions.innerHTML = `${m.role === 'assistant' ? '<button data-act="regen">↻ 重新回复</button>' : ''}
        <button data-act="reply">↩ 引用回复</button>
        ${m.role === 'user' && !m.extra?.recalled && (!m.type || m.type === 'text') ? '<button data-act="edit">✎ 编辑</button><button data-act="recall">⟲ 撤回</button>' : ''}
        <button data-act="fav">${fav ? '☆ 取消收藏' : '★ 收藏'}</button>
        <button data-act="del" class="danger">删除</button>`;
      const r = chatPage.getBoundingClientRect();
      actions.style.left = Math.max(10, Math.min(pt.x - r.left - 80, r.width - 176)) + 'px';
      actions.style.top = Math.max(64, Math.min(pt.y - r.top - 126, r.height - 180)) + 'px';
      actions.classList.add('on');
    };
    let lpT = null, lpPt = null;
    const stopLongPress = () => { clearTimeout(lpT); lpT = null; };
    wrap.addEventListener('pointerdown', (e) => {
      const row = e.target.closest('[data-msg-id]');
      if (!row) return;
      lpPt = { x: e.clientX, y: e.clientY };
      stopLongPress();
      lpT = setTimeout(() => { openActions(row, lpPt); lpT = null; }, 480);
    });
    wrap.addEventListener('pointerup', stopLongPress);
    wrap.addEventListener('pointercancel', stopLongPress);
    wrap.addEventListener('scroll', stopLongPress, { passive: true });
    wrap.addEventListener('pointermove', (e) => {
      if (lpPt && Math.hypot(e.clientX - lpPt.x, e.clientY - lpPt.y) > 8) stopLongPress();
    }, { passive: true });
    actions.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const id = actions.dataset.msgId, m = msgs.find(x => x.id === id);
      closeActions();
      if (!m) return;
      const act = btn.dataset.act;
      if (act === 'reply') {
        quoteDraft = { id: m.id, role: m.role, content: splitBubbleLines(m.content).join(' '),
          name: m.role === 'user' ? (me.name || '我') : (chat.title || 'TA') };
        paintQuoteBar(); input.focus(); toast('引用这条消息');
      } else if (act === 'edit') {
        editDraft = { id: m.id }; quoteDraft = null;
        input.value = String(m.content || ''); input.dispatchEvent(new Event('input'));
        paintQuoteBar(); input.focus();
      } else if (act === 'recall') {
        // 撤回：原文留在 extra.recalled 里给 TA 的上下文判断「看没看到」，界面只剩一行灰字
        const seen = msgs.slice(msgs.indexOf(m) + 1).some(x => x.role === 'assistant');
        m.extra = { ...(m.extra || {}), recalled: { at: Date.now(), text: String(m.content || ''), seen } };
        m.content = '（已撤回）';
        await store.put('messages', m);
        const rows = wrap.querySelectorAll(`[data-msg-id="${CSS.escape(id)}"]`);
        const nn = bubble(m, msgs.indexOf(m), msgs, chat, me);
        const row = nn && (nn.matches('[data-msg-id]') ? nn : nn.querySelector('[data-msg-id]'));
        if (rows[0] && row) { rows[0].replaceWith(row); rows.forEach((n, i) => { if (i) n.remove(); }); }
        emitMsgChange(chatId); toast('已撤回');
      } else if (act === 'fav') {
        const favs = store.kvGet('favoriteMessages', []) || [];
        const fav = favs.includes(id);
        await store.kvSet('favoriteMessages', fav ? favs.filter(x => x !== id) : [...favs, id]);
        emitFavChanged();
        const node = wrap.querySelector(`[data-msg-id="${CSS.escape(id)}"] .msg-footer`);
        if (node) node.textContent = fmtTime(m.createdAt) + (fav ? '' : ' · ★ 已收藏');
        toast(fav ? '已取消收藏' : '已收藏', 2200, 'success');
      } else if (act === 'regen') {
        if (m.role !== 'assistant') { toast('只能重新回复 AI 的消息'); return; }
        if (abortCtrl) { toast('正在生成中，请先停止'); return; }
        const k = msgs.findIndex(x => x.id === id);
        if (k < 0) return;
        // 找触发这条回复的最近一条用户消息，作为重新生成的输入
        let triggerText = '';
        for (let t = k - 1; t >= 0; t--) {
          if (msgs[t].role === 'user') { triggerText = String(msgs[t].content || msgs[t].originalContent || '').trim(); break; }
        }
        if (!triggerText) { toast('找不到可重新回复的用户消息'); return; }
        const ok = await ctx.confirm('重新回复这条？', '会删除这条 AI 回复及之后的消息，然后重新生成一次。', { okText: '重新回复', danger: true });
        if (!ok) return;
        // 删除该 AI 消息及其后的所有消息（数据库 + 内存 + DOM）
        const doomed = msgs.slice(k);
        const favs = store.kvGet('favoriteMessages', []) || [];
        let favChanged = false;
        for (const d of doomed) {
          await store.del('messages', d.id);
          if (favs.includes(d.id)) { favChanged = true; favs.splice(favs.indexOf(d.id), 1); }
          wrap.querySelectorAll(`[data-msg-id="${CSS.escape(d.id)}"]`).forEach(n => n.remove());
        }
        if (favChanged) { await store.kvSet('favoriteMessages', favs); emitFavChanged(); }
        msgs.splice(k);
        emitMsgChange(chatId);
        await send(triggerText);
      } else if (act === 'del') {
        const ok = await ctx.confirm('删除这条消息？', '仅从本地删除，无法恢复。', { okText: '删除', danger: true });
        if (!ok) return;
        await store.del('messages', id);
        const favs = store.kvGet('favoriteMessages', []) || [];
        if (favs.includes(id)) { await store.kvSet('favoriteMessages', favs.filter(x => x !== id)); emitFavChanged(); }
        const k = msgs.findIndex(x => x.id === id);
        if (k >= 0) msgs.splice(k, 1);
        wrap.querySelectorAll(`[data-msg-id="${CSS.escape(id)}"]`).forEach(n => n.remove());
        emitMsgChange(chatId); toast('已删除');
      }
    });
    chatPage.addEventListener('pointerdown', (e) => { if (!e.target.closest('.msg-actions')) closeActions(); }, true);

    // 设置页改动后即时刷新（不必退出重进）
    const onPrefsChanged = async (e) => {
      if (!chatPage.classList.contains('active')) return;
      prefs = chatPrefs.getChatPrefs(chatId);
      await chatPrefs.applyChatPage(chatPage, prefs, chat);
    };
    window.addEventListener('chat-prefs-changed', onPrefsChanged);
    const onImported = () => { if (chatPage.classList.contains('active')) showThread(chatId); };
    window.addEventListener('chat-imported', onImported);
    const onAnxietyMessage = (e) => {
      if (e.detail?.chatId !== chatId || !chatPage.classList.contains('active')) return;
      const rec = e.detail.rec;
      if (chatPage.querySelector(`[data-anx-rec="${rec.id}"]`)) return;
      const node = bubble(rec, msgs.length, msgs, chat, me);
      node.dataset.anxRec = rec.id;
      wrap.append(node);
      msgs.push(rec);
      scrollBottom();
    };
    window.addEventListener('anxiety-message', onAnxietyMessage);
    prefsCleanup?.();
    prefsCleanup = () => { window.removeEventListener('chat-prefs-changed', onPrefsChanged); window.removeEventListener('chat-imported', onImported); window.removeEventListener('anxiety-message', onAnxietyMessage); prefsCleanup = null; };
    const input = area.querySelector('.chat-textarea');
    currentInput = input;
    const statusEl = header.querySelector('[data-role="status"]');

    // 主动来信实时演出闭包：三点跳动气泡 + 逐条追加已入库的气泡，不重复落库。
    let proTyping = null;
    proactiveLive = {
      chatId: () => currentChatId,
      isOpen: () => chatPage.classList.contains('active'),
      typing(show) {
        if (show) {
          if (!proTyping) { proTyping = typingRow(chat); wrap.append(proTyping); }
          statusEl.textContent = '正在输入…'; statusEl.classList.add('typing');
          scrollChatBottom(wrap, { force: true });
        } else {
          proTyping?.remove(); proTyping = null;
          statusEl.textContent = '在线'; statusEl.classList.remove('typing');
        }
      },
      bubble(rec) {
        if (chatPage.querySelector(`[data-pro-rec="${rec.id}"]`)) return;
        const node = otherSegmentRow(rec.content, chat, { withTime: true, createdAt: rec.createdAt });
        node.dataset.proRec = rec.id;
        node.dataset.msgId = rec.id;
        wrap.append(node);
        animateIn(node);
        scrollChatBottom(wrap, { force: true });
      },
    };

    // 发送消息/收到回复属主动行为，必须强制跟随到底：AI 逐条气泡与收尾都走同一出口，
    // 不用「上翻保护」（dist>100 就 return，会让 AI 回复停在旧位置、不跳到最后一行）。
    const scrollBottom = () => scrollChatBottom(wrap, { force: true });
    input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 110) + 'px'; });
    area.querySelector('[data-act="plus"]').addEventListener('click', () => plusMenu());
    area.querySelector('[data-act="send"]').addEventListener('click', () => send());
    paintReplyChip();
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
    // 点输入框聚焦就先滚到底：键盘「还没弹起、vv 还没 resize」的这一刻就位，
    // 随后 attachKeyboard 在真正弹出那一帧再校一次，两步叠加=打开键盘即贴最后一条、不闪。
    input.addEventListener('focus', () => {
      requestAnimationFrame(() => { wrap.scrollTop = wrap.scrollHeight; });
    });

    // 顶栏固定、底栏随键盘升降
    detachKeyboard = attachKeyboard(chatPage, wrap, currentInput);

    // 逐条入库（Mio 的 h.push + save + draw）：每条气泡都是一条真实消息，
    // 刷新后历史渲染直接用它，不再靠"整段落库 + 重新拆分"对齐条数。
    // 2026-12-29：只看本会话自己的线下开关 + 本角色自己的在场开关（以前读全局快照，A 的线下串到 B）
    const isOfflineNow = () => chatOffline(chat);
    const saveSegment = async (content) => {
      // 入库防线：库里永远不存多行记录，避免「当轮一个大泡、重进又展开成多条」。
      content = splitBubbleLines(content).join(' ');
      const rec = { id: store.uid(), chatId, role: 'assistant', content, createdAt: Date.now(), type: 'dialogue' };
      if (isOfflineNow()) rec.offline = 1;   // 2026-12-28：标记线下记录，「清空线上/线下聊天记录」才能分开清
      await store.put('messages', rec);
      msgs.push(rec);
      emitMsgChange(chatId);
      await store.put('chats', { ...chat, preview: String(content).slice(0, 40), updatedAt: Date.now() });
      return rec;
    };

    // 模式B：先显示外语原文，翻译在后台跑，完成后补灰字并写回 message.translation / extra。
    // 不 await、不阻塞气泡与输入；单条失败不影响其它条。
    function runRoleTranslations(segRecs, segNodes) {
      if (!modeBOn(getTransConfig())) return;
      segRecs.forEach((rec, i) => {
        if (!rec || !isForeign(rec.content)) return;
        translateRoleReply(rec.content).then(async (zh) => {
          if (!zh) return;
          rec.translation = zh;
          rec.extra = { ...(rec.extra || {}), translation: zh };
          try { await store.put('messages', rec); } catch (_) {}
          const node = segNodes[i];
          if (node && document.contains(node)) attachTranslationUI(node, rec);
          scrollBottom();
        }).catch(() => {});
      });
    }

    async function send(regenText = null) {
      anxiety.disarm();
      // 只有显式传入的字符串才算「重新回复」；事件对象 / 其它类型一律按普通发送处理，
      // 避免 addEventListener 把 click 事件当参数传进来时把用户输入的文字丢掉。
      const regenerating = typeof regenText === 'string';
      if (!regenerating && editDraft) {
        const em = msgs.find(x => x.id === editDraft.id); const nt = input.value.trim();
        editDraft = null; paintQuoteBar();
        if (em && nt && nt !== em.content) {
          const seen = msgs.slice(msgs.indexOf(em) + 1).some(x => x.role === 'assistant');
          em.extra = { ...(em.extra || {}), edited: { at: Date.now(), from: em.extra?.edited?.from ?? String(em.content || ''), seen: em.extra?.edited?.seen || seen } };
          em.content = nt;
          await store.put('messages', em);
          const rows = wrap.querySelectorAll(`[data-msg-id="${CSS.escape(em.id)}"]`);
          const nn = bubble(em, msgs.indexOf(em), msgs, chat, me);
          const row = nn && (nn.matches('[data-msg-id]') ? nn : nn.querySelector('[data-msg-id]'));
          if (rows[0] && row) { rows[0].replaceWith(row); rows.forEach((n, i) => { if (i) n.remove(); }); }
          emitMsgChange(chatId); toast('已修改');
        }
        input.value = ''; input.style.height = 'auto';
        return;
      }
      const typed = regenerating ? regenText : input.value.trim();
      // 回复方式：发出生成（每发一条就回）/ 自主生成（连发几条，空着再点一下发送键才回）
      const manualMode = !regenerating && chatPrefs.getChatPrefs(chatId).replyTrigger === 'manual';
      const lastReal = [...msgs].reverse().find(m => m.role === 'user' || m.role === 'assistant');
      const pendingUser = lastReal?.role === 'user';
      if (abortCtrl) return;
      if (!typed && !manualMode && !pendingUser) return;
      const text = typed || msgs.filter(m => m.role === 'user').slice(-1)[0]?.content || '';
      if (!regenerating) { input.value = ''; input.style.height = 'auto'; }
      let outLines = [];
      if (!regenerating && typed) {
        // 模式A：拦截发送，先把中文译成角色语言，以译文作为 user message 发送。
        // 异步 await 不冻结 UI；5 秒超时 / 失败由 translateUserInput 兜底回原文。
        const cfg = getTransConfig();
        const originalLines = splitBubbleLines(text);
        let sentText = text;
        if (modeAOn(cfg)) {
          const to = targetLangFor(chat.personaId, cfg);
          statusEl.textContent = '翻译中…';
          try { sentText = await translateUserInput(text, to); }
          finally { statusEl.textContent = '在线'; statusEl.classList.remove('typing'); }
        }
        // 用户侧同样按行分条：一条气泡永远只有一行，与 AI 侧同口径。
        outLines = splitBubbleLines(sentText);
        const translated = outLines.length === originalLines.length && outLines.some((s, i) => s !== originalLines[i]);
        for (let i = 0; i < outLines.length; i++) {
          const mine = { id: store.uid(), chatId, role: 'user', content: outLines[i], createdAt: Date.now(), type: 'dialogue' };
          if (isOfflineNow()) mine.offline = 1;
          if (translated && cfg.transShowOriginal) mine.originalContent = originalLines[i] || text;
          // 引用回复：只挂在第一条气泡上，extra.quote 随消息入库，刷新后仍显示引述块
          if (i === 0 && quoteDraft) mine.extra = { ...(mine.extra || {}), quote: quoteDraft };
          await store.put('messages', mine);
          wrap.append(bubble(mine, msgs.length, msgs, chat, me));
          msgs.push(mine);
        }
        if (quoteDraft) { quoteDraft = null; paintQuoteBar(); }
        emitMsgChange(chatId);
        window.fhBeep?.('send');
        await store.put('chats', { ...chat, preview: (outLines[0] || '').slice(0, 40), updatedAt: Date.now() });
        scrollBottom();
        if (manualMode) { paintReplyChip(); return; }
      }
      paintReplyChip(true);

      // 生成中：全程只有一个「···」打字气泡（Mio 的 gen 开头），请求结束才移除
      const typing = typingRow(chat);
      wrap.append(typing);
      statusEl.textContent = '正在输入…'; statusEl.classList.add('typing');
      scrollBottom();

      abortCtrl = new AbortController();
      let pidOfActive = '';
      // 保存本轮用户输入为独立变量：下方 try 块内 consumeReply 解构出的同名 text
      // 会造成暂时性死区（TDZ），直接用 text 会在记忆注入/自动总结处抛 ReferenceError。
      const userTypedText = text;
      try {
        const ps = await store.getAll('personas');
        // 多 AI：这段对话是谁就用谁的人设（以前固定用人设卡里激活的那一个）
        // 2026-12-28 用户：记忆串了 → 没绑人设的对话不再借「当前激活人设」的记忆，按名字找；找不到就用对话自己的 id，谁也不串
        pidOfActive = chat.personaId || (ps.find(p => p.name && p.name === (chat.title || chat.name)) || {}).id || chat.id;
        const curPrefs = chatPrefs.getChatPrefs(chatId);
        // 自定义「几秒后回」：延迟期间三点「正在输入」动画持续显示，可被停止生成中断
        const replyDelay = Math.max(0, Math.min(60, Number(curPrefs.replyDelay) || 0));
        if (replyDelay > 0) await segSleep(replyDelay * 1000, abortCtrl.signal);
        if (abortCtrl.signal.aborted) { const e = new Error('已停止'); e.name = 'AbortError'; throw e; }
        const ctxN = Math.max(1, Math.min(100, Number(curPrefs.contextCount) || 20));
        try { const V = await import('../system/vision.js?v=20261229040116'); await V.waitPending(20000); } catch (_) {}
        const history = [...msgs.filter(m => m.role !== 'system' && m.type !== 'narration')]
          .slice(-ctxN).map(m => ({ role: m.role, content: m.type === 'image' && m.extra?.caption ? '［发了一张图片：' + m.extra.caption + '］' : m.content }));
        // 世界书分段注入：扫描最新消息 + 最近 6 条聊天记录，按角色过滤绑定
        let world = null;
        try {
          const { buildWorldSegments } = await import('../worldbook-engine.js?v=20261229040116');
          const recentTexts = history.slice(-7, -1).map(m => String(m.content || ''));
          const seg = await buildWorldSegments({ text: userTypedText, recentTexts, personaId: pidOfActive });
          if (seg.before || seg.after) world = seg;
        } catch (_) {}
        // Mio 分段指令：让 AI 自己在 JSON.messages 里决定分几条（不机械拆、不本地按标点拆）。
        // 只作用于本次请求，不写入全局 systemPrompt / 世界书，不污染其它会话。
        if (!world) world = { before: '', after: '' };
        world.roleId = pidOfActive;
        const lean = curPrefs.replyEngine !== 'legacy';
        const maxSegLimit = Math.max(0, Math.min(20, Number(curPrefs.maxSegments) || 0));
        const SYS = window.pbSystem;
        let reqMsgs = null;
        if (lean) {
          const leanChar = (ps.find(p => p.id === pidOfActive) || {}).name || chat.title || chat.name || 'TA';
          let leanUser = await userDisplayName();
          let maskCtx = '';
          try { const { buildMaskContext } = await import('../mask-engine.js?v=20261229040116'); maskCtx = await buildMaskContext(pidOfActive); } catch (_) {}
          const parts = [world.after, leanRule(leanChar, leanUser, maxSegLimit, { offline: chatOffline(chat, pidOfActive) })];
          if (maskCtx) parts.push('【对方是谁】' + maskCtx);
          if ((curPrefs.prompt || '').trim()) parts.push('【本段对话附加提示词】' + curPrefs.prompt.trim());
          // ↓ 每轮会变的部分放进最后一条消息（dyn），system 保持不变以命中 API 缓存
          const dynParts = [];
          const mem = await leanMemory(pidOfActive, userTypedText);
          if (mem) dynParts.push('【记忆】\n' + mem + '\n（记忆可能过时：和上面聊天记录里对方最新说的对不上时，一律以聊天记录为准。比如对方已经说考完了，就别再说“明天考完”。）');
          if (characterState.isPanelOn()) {
            const rk = pidOfActive || chatId;
            const reseed = !!characterState.consumeReseedRule(rk);
            try { await applyTimeRules(rk, characterState.getState, characterState.saveState); } catch (_) {}
            dynParts.push(buildLeanStateRule(await characterState.getState(rk), { reseed }));
          }
          if (store.kvGet('fhSenseDate', true) !== false) dynParts.push(buildTimeBlock({ charName: leanChar, userName: leanUser, charTz: curPrefs.charTz || '', charCity: curPrefs.charCity || '' }));
          world.after = parts.filter(Boolean).join('\n\n');
          reqMsgs = buildLeanMessages(msgs, { charName: leanChar, userName: leanUser, ctxN, dyn: dynParts.filter(Boolean).join('\n\n') });
          window.pbSystem.lastRound = { ...(window.pbSystem.lastRound || {}), engine: 'lean', promptChars: world.after.length + reqMsgs.reduce((t, m) => t + m.content.length, 0) };
        }
        if (!lean) {
        world.after = [world.after, MIO_SEGMENT_RULE].filter(Boolean).join('\n\n');
        // 内心逻辑：状态区三态契约 + 状态链快照（与 <状态> 块协议并存、不重复注入数值章节）
        const innerAppend = window.__pbInner?.buildChatAppend?.(chatId, pidOfActive || chatId);
        if (innerAppend) world.after += '\n\n' + innerAppend;
        // 身份锚定：把「我=角色 / 她=用户」和最近几句到底是谁说的点名写清。
        // 之前契约只规定「用我自称、称呼对方用她/他」，模型写 thought 时容易把角色自己
        // 刚说过的话安到用户头上（真机截图里「她说别光嗯的时候…」就是这么来的：
        // 「别光嗯」是崔过雪自己发的灰色气泡，用户只回过「嗯呢」）。
        try {
          const anchorName = (ps.find(p => p.id === pidOfActive) || ps.find(p => p.active) || {}).name || chat.title || chat.name || '';
          const mine = history.filter(h => h.role === 'assistant').slice(-3).map(h => String(h.content || '').slice(0, 30)).filter(Boolean);
          const theirs = history.filter(h => h.role === 'user').slice(-3).map(h => String(h.content || '').slice(0, 30)).filter(Boolean);
          const anchor = [
            '【身份锚定·写心声前先分清谁是谁】',
            `「我」= ${anchorName}（左侧／灰色气泡，assistant，也就是你本人）；「她」或「他」= 用户（右侧／蓝色气泡，user，用户自己会自称「我」）。`,
            mine.length ? `刚才是「我」说过的：${mine.map(x => `「${x}」`).join('、')}；这些绝不能写成「她说…」「他刚…」。` : '',
            theirs.length ? `刚才是「她」说过的：${theirs.map(x => `「${x}」`).join('、')}；这些绝不能用「我」去复述。` : '',
            'thought / 内心独白里一旦出现「她说／他刚／她那句」这类归因，归因内容必须是用户真正说过的话；把角色自己的台词安到对方头上一律算错。',
          ].filter(Boolean).join('\n');
          world.after += '\n\n' + anchor;
        } catch (_) {}
        // 角色语气与篇幅：由 API 依据当前绑定的人设卡自动推导（用户不再手调），
        // 结果按人设内容哈希缓存，只作用于本次请求；没配接口时按人设关键词本地降级。
        try {
          const tonePersona = ps.find(p => p.id === pidOfActive) || { name: chat.title || chat.name || '' };
          const tone = await resolvePersonaTone(tonePersona);
          world.after += '\n\n' + buildPersonaToneRule(tone, tonePersona.name || '');
          window.pbSystem.lastRound = { ...(window.pbSystem.lastRound || {}),
            personaTone: { ...tone, persona: tonePersona.name || '' } };
        } catch (_) { /* 推导失败不影响本轮回复 */ }
        if (maxSegLimit > 0) world.after += `\n\n【本段对话条数上限】messages 数组最多输出 ${maxSegLimit} 条消息，不得超过。`;
        // 隐藏后台任务：每轮在回复最末尾多写一段状态面板（严格格式 + 数值规则 + 联动 + 约束）
        // 只在总开关开启时注入本次请求，不写入用户的世界书数据。
        if (characterState.isPanelOn()) {
          const rk = pidOfActive || chatId;
          const reseed = !!characterState.consumeReseedRule(rk);
          // 时间规则：焦虑每6h+10、性欲每12h-3、好感超24h-3，按上次状态时间结算一次
          try { await applyTimeRules(rk, characterState.getState, characterState.saveState); } catch (_) {}
          const curState = await characterState.getState(rk);
          world.after += '\n\n' + buildRoundRule(curState, { reseed });
        }
        // 三点聊天设置页「提示词」：只作用于本段对话的本次请求，不写全局 systemPrompt / 世界书
        if ((curPrefs.prompt || '').trim()) world.after += '\n\n【本段对话附加提示词】' + curPrefs.prompt.trim();
        // 时间设置：角色感知日期时间开关（关掉后角色不知道今天几号）
        if (store.kvGet('fhSenseDate', true) !== false) {
          const now = new Date();
          const dateStr = now.toLocaleString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' });
          world.after += `\n\n【当前日期时间】${dateStr}`;
        }
        // ===== 体系层实时接入：与统一实时渲染总线读同一份快照 =====
        // 以前这些只做预览，不进请求；现在线下提示词 / 宏引擎 / 正则分派 / 核心记忆注入全部真接进本轮请求。
        const LIVE = window.pbLive?.snapshot || {};
        const ASM = window.pbPromptAssembler;
        const charName = (ps.find(p => p.id === pidOfActive) || ps.find(p => p.active) || {}).name || chat.title || chat.name || '';
        try {
          // ① 线下提示词：聊天设置「线下模式」或「在场」App 开关任一开启即成节注入
          const offlineOn = chatOffline(chat, pidOfActive);   // 本会话自己的状态，不读全局 LIVE.offline/presence
          if (offlineOn) {
            const scenes = (await SYS?.memory?.listScenes?.(pidOfActive)) || [];
            const scene = scenes.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0]?.scene || '待在同一个空间';
            const off = ASM?.buildOfflinePrompt?.({ charName, scene, offlineNotes: '' });
            if (off) world.after += '\n\n' + off;
          }
          // ② 完整宏引擎：状态链 / 角色 / 内心占位符在请求层真替换（此前只挂全局快照）
          if (ASM?.resolveMacros) {
            let stateLine = '';
            try {
              const rows = (await store.getByIndex('stateChains', 'roleId', pidOfActive)) || [];
              const chain = rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
              if (chain?.values?.length) stateLine = SYS?.chain?.buildStatePrompt?.(chain.values) || '';
            } catch (_) {}
            if (!stateLine) stateLine = window.__pbInner?.buildStatePrompt?.(pidOfActive) || '';
            if (stateLine && !/暂无状态/.test(stateLine)) {
              const macroText = ASM.resolveMacros('{{state}} · {{char}}', { state: stateLine, charName, innerMonologue: '' });
              if (macroText) world.after += '\n\n【状态链快照·宏引擎】' + macroText;
            }
          }
          // ③ 正则渲染完整分派：[1]用户输入 / [5]世界书 / [6]思维链 环节真过一遍规则表
          const plotMode = !!(LIVE.scopes?.plotMode);
          const piped = SYS?.links?.applyPipeline?.({ userInput: userTypedText, world: world.after, plotMode });
          if (piped?.world) world.after = piped.world;
          if (piped?.userInput && piped.userInput !== userTypedText) {
            const i = history.findLastIndex ? history.findLastIndex(h => h.role === 'user')
              : history.map(h => h.role).lastIndexOf('user');
            if (i >= 0) history[i] = { ...history[i], content: piped.userInput };
          }
          // ④ 短期记忆组装（对方口径）：折成带说话人标记的一节，不再把原始 history 直接丢给模型
          if (ASM?.assembleShortTerm) {
            const st = ASM.assembleShortTerm(history.filter(h => h.role === 'user' || h.role === 'assistant').slice(-12),
              { limit: 12, charName });
            if (st) world.after += '\n\n【短期记忆·组装器】\n' + st;
          }
          // ⑤ 全量宏引擎最后一跳：27 个占位符统一解析，未知宏原样保留
          if (ASM?.resolveMacros) {
            let stateLine = '';
            try { stateLine = SYS?.chain?.buildStatePrompt?.((await SYS?.chain?.getChain?.(pidOfActive)) || []) || ''; } catch (_) {}
            world.after = ASM.resolveMacros(world.after, {
              charName, state: stateLine, timeContext: new Date().toLocaleString('zh-CN'),
              sessionId: chatId, roleId: pidOfActive,
            });
          }
        } catch (_) { /* 体系层绝不拖垮主请求 */ }

        // ⑥ 按 float-yyk 源码补齐的主链路钩子：统一时间轴 / 转发契约 / 特效提示 / 插件 transform 瀑布
        try {
          const SX = SYS;
          const tl = await SX?.timeline?.buildTimelineContext?.({ chatId, maxChars: 2200 });
          if (tl?.text) world.after += '\n\n【近期动态·统一时间轴】\n' + tl.text;
          // 请求时刷新服务持有的转发协议，不改写已存预设
          try { SX?.forward?.refreshChatForwardProtocol?.(history); } catch (_) {}
          const fxHint = SX?.fx?.buildScreenEffectPromptHint?.();
          if (fxHint) world.after += '\n\n' + fxHint;
          const frag = SX?.plugin?.buildChatPluginPromptFragments?.();
          if (frag) world.after += '\n\n【插件提示词片段】\n' + frag;
          // hook 总线：transform 瀑布式，每个插件独立超时/归因，异常不打断请求
          const t1 = await SX?.plugin?.runChatPluginTransform?.('userBeforeSend', { text: userTypedText, chatId });
          if (t1?.text && t1.text !== userTypedText) {
            const ui = history.map(h => h.role).lastIndexOf('user');
            if (ui >= 0) history[ui] = { ...history[ui], content: t1.text };
          }
          const t2 = await SX?.plugin?.runChatPluginTransform?.('promptSystem', { system: world.after });
          if (t2?.system) world.after = t2.system;
          const t3 = await SX?.plugin?.runChatPluginTransform?.('llmRequest', { messages: history, system: world.after });
          if (t3?.system) world.after = t3.system;
          if (Array.isArray(t3?.messages)) history.splice(0, history.length, ...t3.messages);
          SX?.plugin?.emitChatPluginEvent?.('chatOpened', { chatId });
        } catch (_) { /* 插件与时间轴绝不拖垮主请求 */ }

        // 记忆上下文注入：以对方「记忆体系」为主链路（核心记忆 + 摘要 + 场景 + 便签墙 + 语义检索命中）
        // 自有 memory-engine 的 buildMemoryContext 只留给记忆 App 的 UI，不再进请求（不保留凑合实现）
        let memCtx = '';
        try {
          memCtx = (await SYS?.memory?.formatInjection?.(pidOfActive, userTypedText, { maxChars: 1600 })) || '';
        } catch (_) {}
        // 贯通：本周日程 + TA 最近的日记 + 最近的朋友圈，让聊天里的 TA 记得这些事
        try {
          const linked = [];
          const C = await import('../system/calendar-system.js?v=20261229040116');
          const sched = await C.formatCalendarScheduleForPrompt(undefined, pidOfActive);
          if (sched) linked.push(sched);
          const diaries = ((await store.getAll('diaryEntries')) || []).filter(d => d.characterId === pidOfActive)
            .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 2);
          if (diaries.length) linked.push('【你最近写的日记（她看得到）】\n' + diaries.map(d => `- ${new Date(d.createdAt).toLocaleDateString('zh-CN')} ${d.content}`).join('\n'));
          const mos = ((await store.getAll('moments')) || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 3);
          if (mos.length) linked.push('【最近的朋友圈】\n' + mos.map(m => `- ${m.author || '我'}${(m.author || '我') === '我' ? '（她）' : ''}：${m.text || m.content || '（图片）'}`).join('\n'));
          if (linked.length) memCtx = [memCtx, linked.join('\n\n')].filter(Boolean).join('\n\n');
        } catch (_) {}
        if (memCtx) history.unshift({ role: 'system', content: memCtx });
        // 用户面具注入（user 侧，告诉 AI「我是谁」）——按顺序：system 已就位，面具插在聊天记录前
        let maskCtx = '';
        try {
          const { buildMaskContext } = await import('../mask-engine.js?v=20261229040116');
          maskCtx = await buildMaskContext(pidOfActive);
        } catch (_) {}
        if (maskCtx) history.unshift({ role: 'user', content: maskCtx });

        // v13：源码 chat-engine 对齐钩子（prepareMessagesForApi / buildChatPromptMessages / 双语指令）
        try {
          const CE = SYS?.yykEngines?.chat;
          if (CE) {
            const prepared = CE.prepareMessagesForApi(history, { visionLimit: 6 });
            const built = CE.buildChatPromptMessages({ system: world || '', history: prepared, opts: { visionLimit: 6 } });
            const bi = await import('../chat-prefs.js?v=20261229040116');
            if (bi?.getChatPrefs?.()?.bilingual) history.unshift({ role: 'system', content: CE.buildChatBilingualInstruction() });
            window.pbSystem.lastRound = { ...(window.pbSystem.lastRound || {}),
              chatEngine: { prepared: prepared.length, built: built.length, engine: 'chat-engine' } };
          }
        } catch (_) { /* 对齐层不拖垮主请求 */ }
        } // end legacy
        // 引文翻译：角色复述你的话时换成 TA 自己正在说的语言
        if (curPrefs.quoteTranslation) world.after = (world.after || '') + '\n\n【引文翻译】你复述或引用对方说过的话时，换成你自己当前在用的语言说出来，不要照抄原文。';
        // 表情包：TA 可以用你的表情包（名字来自你的表情包库），单独一条写成［表情包：名字］
        const stickerLib = [...(store.kvGet('fhStickers', []) || []), ...STICKER_PRESETS].filter(x => x && x.e);
        if (stickerLib.length) world.after = (world.after || '') + '\n\n【表情包】想发表情包时，单独一条写成「［表情包：名字］」。能用的名字：' + [...new Set(stickerLib.map(x => x.d || x.e))].slice(0, 40).join('、') + '。别编不存在的。';
        world.after = (world.after || '') + '\n\n' + Cards.CARD_RULE;
        // 传入最近图片数：把你最近发的 N 张图原图附在这一轮请求的最后一条里（模型要支持识图）
        const imgN = Math.max(0, Math.min(12, Number(curPrefs.imageCount) || 0));
        if (imgN > 0 && reqMsgs && reqMsgs.length) {
          try {
            const imgs = msgs.filter(m => m.role === 'user' && m.type === 'image' && m.extra?.mediaId).slice(-imgN);
            const urls = [];
            for (const m of imgs) {
              const rec = await store.getMedia(m.extra.mediaId);
              const blob = rec?.blob || rec;
              if (blob instanceof Blob) urls.push(await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(''); fr.readAsDataURL(blob); }));
            }
            const last = reqMsgs[reqMsgs.length - 1];
            if (urls.filter(Boolean).length) reqMsgs[reqMsgs.length - 1] = { role: last.role, content: [{ type: 'text', text: String(last.content) }, ...urls.filter(Boolean).map(u => ({ type: 'image_url', image_url: { url: u } }))] };
          } catch (_) {}
        }
        // 流式：线上 / 线下各一个开关。边生成边把正在写的那句显示在「正在输入」气泡里，写完再正常分条落地
        const streamOn = curPrefs.offlineMode ? !!curPrefs.streamOffline : !!curPrefs.streamOnline;
        let raw;
        if (streamOn) {
          const live = typing.querySelector('.msg-bubble-other');
          let acc = '', t0 = 0;
          raw = await streamChat(reqMsgs || history, (d) => {
            acc += d;
            const now = Date.now(); if (now - t0 < 60 || !live) return; t0 = now;
            const tail = streamPreview(acc);
            if (tail) { live.textContent = tail; live.classList.add('is-streaming'); scrollBottom(); }
          }, abortCtrl.signal, world);
        } else {
          // 非流式一次性取全文（Mio 的 askClean）
          raw = await completeChatOnce(reqMsgs || history, abortCtrl.signal, world);
        }
        typing.remove();
        // 回复侧插件 transform：llmResponse 瀑布 + messageReceived 只读广播
        try {
          const r = await SYS?.plugin?.runChatPluginTransform?.('llmResponse', { text: raw });
          if (r?.text) raw = r.text;
          try { raw = SYS?.yykEngines?.chat?.stripOnlineThinkingTag?.(raw, 'think') || raw; } catch (_) {}
          SYS?.plugin?.emitChatPluginEvent?.('messageReceived', { chatId, content: String(raw || '').slice(0, 200) });
        } catch (_) {}
        // 全屏特效：触发词命中表情雨 / 单独标签命中内置特效（只播放，不改消息数据）
        try {
          const FX = SYS?.fx;
          const hit = FX?.matchChatScreenEffectRule?.(raw) || FX?.parseBuiltinEffect?.(raw);
          if (hit) FX.playScreenEffect?.(document.querySelector('.win-msg.active') || document.body,
            hit.type === 'emoji_rain' ? 'emoji_rain' : (hit.id || hit.type), { emojis: hit.emojis || [] });
        } catch (_) {}
        // 对方「清洗器」前置：去代码块、压空白；保留 [状态栏]/[内心] 变体交给后续容错解析
        try { raw = window.pbPromptAssembler?.cleaner?.(raw, { keepInnerTags: true }) ?? raw; } catch (_) {}
        // 先剥掉 <状态>...</状态> 并落库，剩余文本才进入正则清洗 / 气泡分段
        const roleKey = pidOfActive || chatId;
        const { text, state: replyState, fallback: stateFallback } = await characterState.consumeReply(raw, roleKey, userTypedText);
        if (stateFallback) console.info('[状态面板] 本轮未收到 <状态> 块，已按数值规则本地推算一轮');
        // 全 App 心声：AI 回复里若带 [感受]/[备注]/[心声]/[内心想法]/[详情]/NOTE，统一汇进心声流
        try { window.pbScanAppText?.(raw, { roleId: roleKey, meta: { kind: 'ai', sessionId: chatId } }); } catch (_) {}
        // 消息效果：[转发] / [特效:名称] 先行剥离，转发落发件箱、特效闪一次
        try { window.pbMsgEffects?.applyEffects?.(raw, { chatId }); } catch (_) {}
        // 内心逻辑：容错解析 → 状态链合并 → 心声补提 → 档案落库 → 焦虑驱动判定（不阻塞气泡播放）
        const innerP = window.__pbInner?.consumeRound?.(raw, {
          roleId: roleKey, sessionId: chatId, personaName: chat.title || chat.name || '',
          visibleText: text, signal: abortCtrl.signal, noRepair: lean,
        })?.catch?.(() => null) || null;
        let cleaned = text || '（无回复）';
        // 自动总结提前触发：不依赖后面的分段播放动画（动画可能被中断/切界面卡住）。
        // 内部有 autoSummarizing 互斥与轮数计数，fire-and-forget 不阻塞回复展示。
        maybeAutoSummarize(pidOfActive, userTypedText, cleaned);
        // 正则后处理：AI 回复后本地清洗（去标签/去思考链等，走用户设置页规则）
        try {
          const { applyRegexes } = await import('../mask-engine.js?v=20261229040116');
          cleaned = await applyRegexes(cleaned);
        } catch (_) {}
        // 正则分派：[2]AI输出 环节单独再跑一遍，剧情模式下 [状态栏]/[内心] 原样保留
        try { cleaned = await window.pbRegexScopes?.applyScoped?.(2, cleaned) || cleaned; } catch (_) {}
        // AI 决定分几条：JSON 容错解析（解析不出来按 Mio 的 reply 兜底，不强行拆句）
        const parsed = parseAIReply(cleaned);
        // 「一轮一次心声」：心声必须是 AI 真正写出来的内心想法，绝不是把说出口的台词复读一遍。
        // 来源只认 JSON thought 一处。之前回退到「状态块内心独白」会让模型漏写 thought 的轮次
        // 把同一句独白同时填进「内心独白」和「最近心声」，看起来像整块复制；
        // 本地兜底推算出来的独白更不能冒充 AI 心声。宁缺毋滥，没有就走补提或留空。
        // 一段文本要够格当「最近心声」：短句、不像 JSON/状态块，且不是状态独白的复读。
        const sr = window.__pbStateRound;
        // 精简引擎里状态的心声就是 thought 本身，不能拿它去比自己
        const curMono = lean ? '' : String(replyState?.monologue || '').trim();
        // 视角错乱防线：把「我」（角色）刚说过的台词安到「她/他」（用户）头上。
        // 取本轮之前 assistant 的最近几条，与心声里「她说X」的 X 前 3 字比对。
        const myRecent = history.filter(h => h.role === 'assistant').slice(-4)
          .map(h => String(h.content || '').replace(/\s/g, '')).filter(x => x.length >= 3);
        const looksLikeThought = (v) => {
          const t = String(v || '').trim();
          if (!t || t.length > 80) return false;
          if (/[{}]/.test(t) || /"(thought|messages|reply)"/.test(t) || /<状态|\[状态栏\]|\[内心\]/.test(t)) return false;
          try { if (curMono && sr?.similarMonologue?.(t, curMono)) return false; } catch (_) {}
          const blame = t.match(/(?:她|他)\s*(?:说|刚说|刚|那句|提到|问|又|才|居然)\s*([^\s，。！？、,]{2,12})/);
          if (blame) {
            const key = String(blame[1] || '').replace(/[「」『』"'“”]/g, '').slice(0, 3);
            if (key.length >= 2 && myRecent.some(x => x.includes(key))) return false;
          }
          return true;
        };
        let thoughtText = String(parsed.thought || '').trim();
        if (!looksLikeThought(thoughtText)) thoughtText = '';
        let segments = normalizeSegments(parsed.messages);
        // TA 发的表情包：库里有就换成那个表情；没有时开了「丢弃无效表情包」就整条丢掉，否则留文字
        segments = segments.flatMap(seg => {
          const m = String(seg).trim().match(/^[［\[]\s*表情包\s*[:：]\s*(.+?)\s*[］\]]$/);
          if (!m) return [seg];
          const hit = stickerLib.find(x => x.d === m[1] || x.e === m[1]);
          if (hit) return [hit.e];
          return curPrefs.dropInvalidSticker ? [] : [seg];
        });
        // 卡片标签（音乐/位置/亲属卡/收下退还）→ 抽出来，文字播完再落成卡片
        const cardX = Cards.extractCardTags(segments); segments = cardX.segments;
        if (!segments.length && !cardX.acts.length) segments = ['…'];
        // 一条最多 N 条：硬上限。超出部分并入最后一条（不丢任何内容），并同步 thought 归属。
        if (maxSegLimit > 0 && segments.length > maxSegLimit) {
          const tail = segments.slice(maxSegLimit - 1).join(' ');
          segments = [...segments.slice(0, maxSegLimit - 1), tail];
        }
        const segRecs = [];
        const segNodes = await playSegments(segments, wrap, chat, {
          signal: abortCtrl?.signal,
          onSegment: async (node, i, text) => {
            const rec = await saveSegment(text);
            node.dataset.msgId = rec.id;
            // 本轮第一条 AI 消息：通知模块据此在「用户已切到别的界面」时弹玻璃横幅
            if (i === 0) window.dispatchEvent(new CustomEvent('ai-reply', { detail: { chatId, rec } }));
            // 「一轮一次心声」：每轮第一条 AI 消息都写入心声（已走兜底链，必定非空）。
            // 之前只在 parsed.thought 存在时写，AI 不输出 JSON thought 时心声整行消失。
            if (i === 0 && thoughtText) {
              const withThought = { ...rec, extra: { ...(rec.extra || {}), thought: thoughtText } };
              await store.put('messages', withThought);
              const k = msgs.findIndex(m => m.id === rec.id);
              if (k >= 0) msgs[k] = withThought;
              segRecs[i] = withThought;
              // 心声是补写到 extra 的：落库后再派发一次，确保开着的心声面板读到最新 thought
              // （saveSegment 里的 emitMsgChange 早于 thought 写入，单靠它会有竞态）
              emitMsgChange(chatId);
            } else {
              segRecs[i] = rec;
              // 心声补提有结果时补写回第一条消息（不走台词兜底，保持「心声宁缺毋滥」）
              if (i === 0 && !thoughtText && innerP) innerP.then(async r => {
                const v = String(r?.innerMonologue || '').trim();
                // 补提结果常常就是状态块的独白本身，别再把它冒充成「最近心声」造成整块复制
                if (!looksLikeThought(v)) return;
                const patched = { ...rec, extra: { ...(rec.extra || {}), thought: v } };
                await store.put('messages', patched);
                const k = msgs.findIndex(m => m.id === rec.id);
                if (k >= 0) msgs[k] = patched;
                emitMsgChange(chatId);
              }).catch(() => {});
            }
            // 线下动作（2026-12-28 实测）：逐条播放的气泡是 segments.js 画的，不经过 bubble() 的拆分，当轮动作还在气泡里；这里换成拆好的节点
            if (/[（(][^（）()]{2,}[）)]|[*＊][^*＊]{2,}[*＊]/.test(text)) {
              const r = segRecs[i] || rec; const k = msgs.findIndex(m => m.id === r.id);
              const nn = bubble({ ...r, _noGap: 1 }, k >= 0 ? k : msgs.length - 1, msgs, chat, me);
              if (nn) return nn;
            }
          },
        });
        runRoleTranslations(segRecs, segNodes);
        for (const act of cardX.acts) {
          try {
            if (act.resolve) {
              const hit = await Cards.resolveLatest(msgs, act.resolve, act.status);
              if (hit) { const old = wrap.querySelector(`[data-msg-id="${hit.id}"]`); const nn = bubble(hit, msgs.indexOf(hit), msgs, chat, me); const row = nn && (nn.matches('.msg-row-self, .msg-row-other') ? nn : nn.querySelector('.msg-row-self, .msg-row-other')); if (old && row) old.replaceWith(row); }
              continue;
            }
            const rec = { id: store.uid(), chatId, role: 'assistant', type: act.type, content: Cards.cardLine({ type: act.type, extra: act.extra }), extra: act.extra, createdAt: Date.now() };
            await store.put('messages', rec); msgs.push(rec);
            const nn = bubble(rec, msgs.length - 1, msgs, chat, me); if (nn) wrap.append(nn);
            await store.put('chats', { ...chat, preview: rec.type === 'voice' ? '［语音］' : rec.content.slice(0, 40), updatedAt: Date.now() });
            emitMsgChange(chatId); scrollChatBottom(wrap, { force: true });
          } catch (_) {}
        }
        window.fhBeep?.('receive');
        // 纯焦虑驱动：状态链里真有焦虑字段时才按阈值判定，否则沿用原有观察逻辑
        const inner = window.__pbInner;
        const fu = inner?.shouldFollowUp?.(inner.getStateChain?.(roleKey) || []);
        if (!inner || !fu || fu.reason === '无焦虑字段' || fu.ok) anxiety.arm(chatId, pidOfActive);
      } catch (err) {
        if (err.name === 'AbortError') {
          toast('已停止生成');
        } else {
          // Mio：出错把「···」气泡原地改成「请求失败：xxx」，不追加普通气泡
          const b = typing.querySelector('.msg-bubble-other');
          const msg = '请求失败：' + (err.message || err);
          if (b) b.textContent = msg; else typing.textContent = msg;
          toast(String(err.message || err), 3200);
        }
      } finally {
        abortCtrl = null;
        statusEl.textContent = '在线'; statusEl.classList.remove('typing');
        scrollBottom();
        paintReplyChip();
      }
    }

    // 首次打开必须落在最后一条：此时 scrollTop=0，消息一多 dist>100，
    // 普通 scrollChatBottom 的「上翻保护」会把置底拦截掉，所以这里直接强制置底。
    // 用双 rAF 等消息气泡布局完成后再量 scrollHeight，避免高度未定导致置底不到位。
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (wrap) wrap.scrollTop = wrap.scrollHeight;
    }));
  }

  // 某会话此刻是否线下：本会话 offlineMode 或本角色的「在场」开关（按角色存），绝不读全局快照
  function chatOffline(chat, roleId) {
    if (!chat) return false;
    try { if (chatPrefs.getChatPrefs(chat.id).offlineMode) return true; } catch (_) {}
    try { return !!window.pbLive?.presenceOn?.(roleId || chat.personaId || chat.id); } catch (_) { return false; }
  }

  function bubble(m, index, all, chat, me) {
    if (m.type === 'narration') return null;   // 聊天界面不再出现旁白行
    if (m.extra?.recalled) {
      const rn = el('div', { class: 'msg-recalled' });
      rn.dataset.msgId = m.id;
      rn.textContent = m.role === 'user' ? '你撤回了一条消息' : `${chat.title || 'TA'} 撤回了一条消息`;
      return rn;
    }
    const special = m.type === 'image' || m.type === 'transfer' || m.type === 'call' || Cards.CARD_TYPES.includes(m.type);
    const mine = m.role === 'user';
    const prev = all[index - 1];
    const gap = !m._noGap && (!prev || (m.createdAt - prev.createdAt > 5 * 60 * 1000));
    // 线下模式（2026-12-28 用户）：（动作/神态）不放气泡里——居中、在时间下面、灰色宋体一行；台词照常是气泡
    // 2026-12-29：只拆线下记录（m.offline）或此刻处于线下的会话；线上聊天里的括号照常留在气泡里
    if (!special && !m._actSplit && (m.offline || chatOffline(chat)) && (!m.type || m.type === 'text' || m.type === 'dialogue') && /[（(][^（）()]{2,}[）)]|[*＊][^*＊]{2,}[*＊]/.test(String(m.content || ''))) {
      const src = String(m.content || '');
      const acts = []; const speech = src.replace(/[（(]([^（）()]{2,})[）)]|[*＊]([^*＊]{2,})[*＊]/g, (_, a, b) => { acts.push(String(a || b).trim()); return ' '; }).replace(/\s{2,}/g, ' ').trim();
      const kids = [];
      if (gap) kids.push(el('div', { class: 'time-divider', text: fmtDivider(m.createdAt) }));
      acts.forEach(a => kids.push(el('div', { class: 'msg-act', text: a })));
      if (speech) { const inner = bubble({ ...m, content: speech, _actSplit: 1, _noGap: 1 }, index, all, chat, me); if (inner) kids.push(inner); }
      const g = el('div', { class: 'msg-act-group' }, kids);
      g.dataset.msgId = m.id;
      return g;
    }
    // 先构造气泡本体（无论是否显示时间分隔，内容都要填充）
    const node = el('div', { class: mine ? 'msg-row-self' : 'msg-row-other' });
    node.dataset.msgId = m.id;
    const av = mine ? avatarHtml(me.avatar, me.name || '我', 'msg-avatar avatar') : avatarHtml(chat.avatar, chat.title, 'msg-avatar avatar');
    const quote = m.extra?.quote;
    const quoteHtml = quote ? `<div class="msg-quote"><b>${escapeHtml(quote.name || '引用')}</b><span>${escapeHtml(String(quote.content || '').slice(0, 60))}</span></div>` : '';
    const fav = (store.kvGet('favoriteMessages', []) || []).includes(m.id);
    const showTime = store.kvGet('fhShowTime', true) !== false;
    const footer = showTime
      ? `<div class="msg-footer">${fmtTime(m.createdAt)}${m.extra?.edited ? ' · 已编辑' : ''}${fav ? ' · ★ 已收藏' : ''}</div>`
      : (fav ? `<div class="msg-footer">★ 已收藏</div>` : '');
    let inner;
    if (m.type === 'image') {
      // 识图接口写的描述很长，不压在图上，只标一个「已识图」；长按/点开图片时也不显示（描述是给 TA 看的）
      const cap = m.extra?.captionBy ? `<span class="fh-img-seen" title="${escapeHtml(m.extra.caption || '')}">已识图</span>` : m.extra?.caption ? `<span class="fh-img-cap">${escapeHtml(m.extra.caption)}</span>` : '';
      inner = `<div class="fh-imgmsg" data-mid="${escapeHtml(m.extra?.mediaId || '')}"><span class="fh-imgmsg-ph">图片</span>${cap}</div>`;
    } else if (m.type === 'transfer') {
      const amount = Number(m.extra?.amount || 0).toFixed(2);
      const note = m.extra?.note ? `<span class="fh-tr-note">${escapeHtml(m.extra.note)}</span>` : '';
      // 参考图 Pay Cash 黑卡（用户 IMG_2407–2409）；外形跟我们的气泡走，不带小尾巴。退还 = 金额划线
      const back = !!m.extra?.returned;
      // 照用户参考 IMG_2607/2608：Pay Cash 深灰卡，大号金额，备注一行；退还 = 灰色划线。状态只留一行小字（要能点收款）
      const st = back ? '已退还' : m.extra?.status === 'received' ? '已收款' : mine ? '待对方收款' : '点按收款';
      inner = `<div class="cc-pay cc-pay2${back ? ' is-back' : ''}${!back && m.extra?.status !== 'received' ? ' is-wait' : ''}"><div class="cc-pay__brand">${Cards.APPLE}Pay Cash</div>
        <div class="cc-pay__amt">¥${amount}</div>${m.extra?.note ? `<div class="cc-pay__note">备注：${escapeHtml(m.extra.note)}</div>` : ''}<div class="cc-pay__st2">${st}</div></div>`;
    } else if (Cards.CARD_TYPES.includes(m.type)) {
      inner = Cards.cardHtml(m, mine, chat, me);
    } else if (m.type === 'call') {
      // 通话记录卡（参考图 Music/Maps 卡的浅灰卡形式）：点一下回拨
      const x = m.extra || {};
      const inMiss = x.dir === 'in' && !x.duration;
      const title = x.kind === 'video' ? 'FaceTime 视频' : '语音通话';
      const sub = inMiss ? (x.missed ? '未接来电' : '已拒绝') : x.duration ? `通话时长 ${String(Math.floor(x.duration / 60)).padStart(2, '0')}:${String(x.duration % 60).padStart(2, '0')}` : '已取消';
      inner = `<button class="cc-call${inMiss ? ' is-miss' : ''}" data-callback="${x.kind === 'video' ? 'video' : 'voice'}"><span class="cc-call__ico"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="${x.kind === 'video' ? 'M2.5 7.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2zM16.5 10l5-3v10l-5-3z' : 'M6.6 2.8c.6-.3 1.3-.1 1.6.5l1.9 3.4c.3.6.2 1.3-.3 1.7L8.4 9.6c1.1 2.4 3.4 4.8 6 6l1.2-1.4c.4-.5 1.1-.6 1.7-.3l3.4 1.9c.6.3.8 1 .5 1.6l-1 2c-.5 1-1.6 1.6-2.7 1.4C10.4 19.8 4.2 13.6 3.2 6.5c-.2-1.1.4-2.2 1.4-2.7z'}"/></svg></span>
        <span class="cc-call__txt"><b>${title}</b><span>${sub}</span></span><span class="cc-call__src"><small>${x.kind === 'video' ? 'FACETIME' : 'VOICE CALL'}</small><i>回拨</i></span></button>`;
    } else {
      inner = `${quoteHtml}${escapeHtml(splitBubbleLines(m.content).join(' '))}`;
    }
    // 卡片 3D 翻转滑入（2026-12-27）：刚发出 / 刚收到的转账、亲属卡绕 Y 轴转一圈，中段露出磁条卡背
    if ((m.type === 'transfer' || m.type === 'familycard') && Date.now() - (m.createdAt || 0) < 4000) inner = inner.replace(/class="(cc-pay|cc-fam)/, 'class="$1 cc-flip-in');
    const col = `
      <div class="msg-col">
        <div class="${mine ? 'msg-bubble-self' : 'msg-bubble-other'} ${special ? 'fh-special-bubble' : ''}">${inner}</div>
        ${footer}
      </div>`;
    // 我方头像在气泡右侧（参考图 Mine），对方头像在气泡左侧
    node.innerHTML = mine ? `${col}${av}` : `${av}${col}`;
    if (m.type === 'image') {
      const mid = m.extra?.mediaId;
      const holder = node.querySelector('.fh-imgmsg');
      if (mid && holder) {
        store.getMedia(mid).then(rec => {
          if (rec?.blob && holder.isConnected) {
            const url = URL.createObjectURL(rec.blob);
            holder.style.backgroundImage = `url("${url}")`;
            const ph = holder.querySelector('.fh-imgmsg-ph'); if (ph) ph.remove();
          }
        }).catch(() => {});
      }
    }
    if (Cards.CARD_TYPES.includes(m.type) || m.type === 'transfer') {
      const cctx = { host: chatPage, chat, rerender: (mm) => { const nn = bubble(mm, all.indexOf(mm), all, chat, me); const row = nn && (nn.matches('.msg-row-self, .msg-row-other') ? nn : nn.querySelector('.msg-row-self, .msg-row-other')); if (row) node.replaceWith(row); } };
      if (m.type === 'transfer') Cards.bindTransfer(node, m, cctx); else Cards.bindCard(node, m, cctx);
    }
    if (m.type === 'call') node.querySelector('[data-callback]')?.addEventListener('click', async (e) => {
      const kind = e.currentTarget.dataset.callback;
      const { startCall } = await import('./chat/call-screen.js?v=20261229040116');
      startCall({ chat, kind, host: chatPage, msgs: all, onLogged: (rec) => { try { const w = chatPage.querySelector('#chatWrap'); if (w) { w.append(bubble(rec, all.length, all, chat, me)); scrollChatBottom(w, { force: true }); } all.push(rec); emitMsgChange(chat.id); } catch (_) {} } });
    });
    try { window.pbMsgEffects?.decorateBubble?.(node, m.id); } catch (_) {}
    if (!special) attachTranslationUI(node, m);
    if (!gap) return node;
    // 首条或间隔较久：前面加时间分隔（英文），整体作为一个片段返回
    const div = el('div', { class: 'time-divider', text: fmtDivider(m.createdAt) });
    const wrapNode = el('div', {}, [div, node]);
    wrapNode.dataset.msgId = m.id;
    return wrapNode;
  }

  // 单聊聊天设置（拆到 chat/solo-settings.js）
  function openSoloSettings(...a) { return soloApi.openSoloSettings(...a); } // 提升声明，避免先用后定义
  const soloApi = createSoloSettings({
    ctx, chatPage, morePage, renderMsg: (...a) => renderMsg(...a),
    reloadThread: (id) => showThread(id),
    reattachKeyboard: () => { if (currentWrap) detachKeyboard = attachKeyboard(chatPage, currentWrap, currentInput); },
  });

  function openClassicSettings(chat) {
    // 离开聊天页前解绑键盘适配，避免后台视口变化继续改聊天页布局
    if (detachKeyboard) { detachKeyboard(); detachKeyboard = null; }
    morePage.innerHTML = '';

    const bar = el('div', { class: 'more-top' });
    bar.innerHTML = `
      <div class="more-back" data-act="back">${icon('back')}</div>
      <div class="more-title">更多</div>
      <div class="more-top-spacer"></div>`;

    const body = el('div', { class: 'more-body has-chat-settings' });
    body.innerHTML = CHAT_SETTINGS_HTML;
    // 双语翻译设置接线（入口在三点里，不放系统设置）：即改即存，回聊天页立即生效
    wireChatSettings(body, chat);
    wireProactiveSettings(body);
    wireStateSettings(body, chat);
    wireFavorites(body, chat, currentChatId);
    wireChatDesignSettings(body, chat, ctx, chatPage, currentChatId);

    // 「聊天工具」四项：群聊/表情/时间/图片识别，复用共享面板，在 morePage 内开子页
    const openToolPanel = (title, build) => {
      morePage.innerHTML = '';
      const tbar = el('div', { class: 'more-top' });
      tbar.innerHTML = `<div class="more-back" data-act="back">${icon('back')}</div><div class="more-title">${title}</div><div class="more-top-spacer"></div>`;
      const tbody = el('div', { class: 'more-body fp-host' });
      try { tbody.append(build(ctx)); }
      catch (e) { tbody.append(el('p', { class: 'fh-hint', text: '面板加载失败：' + (e.message || e) })); }
      morePage.append(tbar, tbody);
      tbar.querySelector('[data-act="back"]').addEventListener('click', () => { openMore(chat); });
    };
    body.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => {
      const kind = b.dataset.tool;
      const map = {
        group: ['群聊 / @成员', () => panels.groupPanel(ctx)],
        sticker: ['表情包', () => panels.stickerPanel()],
        time: ['时间设置', () => panels.timePanel()],
        vision: ['图片识别', () => panels.visionPanel()],
      };
      const entry = map[kind];
      if (entry) openToolPanel(entry[0], entry[1]);
    }));

    morePage.append(bar, body);
    bar.querySelector('[data-act="back"]').addEventListener('click', () => { openSoloSettings(chat); });
    morePage.classList.add('active');
  }

  /** 三点入口：默认进 yyk 分组列表版；经典预览页从其中一项进入，层级不丢。 */
  function openMore(chat) {
    if (detachKeyboard) { detachKeyboard(); detachKeyboard = null; }
    openSoloSettings(chat);
  }

  async function chatMenu(chat) {
    const p = chatPage;
    const mask = el('div', { class: 'modal-mask show' });
    const sheet = el('div', { class: 'modal-sheet' });
    const hasBg = !!store.kvGet('chatBgId', '');
    sheet.innerHTML = `
      <h3>对话操作</h3>
      <div class="menu-list">
        <button class="menu-item" data-act="bg">${icon('camera')}<span>更换聊天背景</span></button>
        ${hasBg ? `<button class="menu-item" data-act="bgreset">${icon('refreshx')}<span>恢复默认背景</span></button>` : ''}
        <button class="menu-item" data-act="pin">${icon('star')}<span>${chat.pinned ? '取消置顶' : '置顶对话'}</span></button>
        <button class="menu-item menu-item--danger" data-act="del">${icon('trash')}<span>删除对话</span></button>
      </div>
      <div class="modal-row"><button class="btn-cancel" data-act="cancel">取消</button></div>`;
    mask.append(sheet);
    p.append(mask);
    const close = () => mask.remove();
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    sheet.querySelector('[data-act="bg"]').addEventListener('click', () => { close(); pickChatBg(); });
    const rst = sheet.querySelector('[data-act="bgreset"]');
    if (rst) rst.addEventListener('click', async () => {
      close();
      await store.kvSet('chatBgId', '');
      const wrap = chatPage.querySelector('#chatWrap');
      if (wrap) wrap.style.backgroundImage = '';
      toast('已恢复默认背景');
    });
    sheet.querySelector('[data-act="pin"]').addEventListener('click', async () => {
      close();
      await store.put('chats', { ...chat, pinned: chat.pinned ? 0 : 1, updatedAt: Date.now() });
      toast(chat.pinned ? '已取消置顶' : '已置顶');
      renderMsg();
    });
    sheet.querySelector('[data-act="del"]').addEventListener('click', async () => {
      close();
      const ok = await ctx.confirm('删除对话？', `「${chat.title}」的消息将一并删除`, { okText: '删除', danger: true });
      if (!ok) return;
      for (const m of (await store.getByIndex('messages', 'chatId', chat.id))) await store.del('messages', m.id);
      await store.del('chats', chat.id);
      toast('已删除对话');
      chatPage.classList.remove('active');
      renderMsg();
    });
  }

  // 输入框「+」号菜单：发送图片 / 转账 / 表情 / 聊天背景
  function plusMenu() {
    const p = chatPage;
    const mask = el('div', { class: 'modal-mask show' });
    const sheet = el('div', { class: 'modal-sheet' });
    const hasBg = !!store.kvGet('chatBgId', '');
    sheet.innerHTML = `
      <h3>添加</h3>
      <div class="menu-list">
        <button class="menu-item" data-act="image">${icon('camera')}<span>发送图片</span></button>
        <button class="menu-item" data-act="transfer">${icon('send')}<span>转账</span></button>
        <button class="menu-item" data-act="credp"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2.6"/><path d="M5 8.2c2.2 1.9 4.5 2.8 7 2.8s4.8-.9 7-2.8"/><circle cx="12" cy="11.2" r="1.9"/></svg><span>红包</span></button>
        <button class="menu-item" data-act="sticker">${icon('smile')}<span>表情包</span></button>
        <button class="menu-item" data-act="cvoice"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg><span>语音</span></button>
        <button class="menu-item" data-act="cmusic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="17.5" r="2.5"/><circle cx="17" cy="15.5" r="2.5"/><path d="M9.5 17.5V6l10-2v11.5"/></svg><span>分享音乐</span></button>
        <button class="menu-item" data-act="cloc"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-6.4-6.5-11.5a6.5 6.5 0 0 1 13 0C18.5 14.6 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.3"/></svg><span>发送位置</span></button>
        <button class="menu-item" data-act="cfam"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="10" r="3"/><circle cx="15.5" cy="10" r="3"/><path d="M3.5 19c.9-2.6 3-4 5.5-4s4.6 1.4 5.5 4M13 15.3c.8-.2 1.6-.3 2.5-.3 2.5 0 4.6 1.4 5.5 4"/></svg><span>亲属卡</span></button>
        <button class="menu-item" data-act="callvoice"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/></svg><span>语音通话</span></button>
        <button class="menu-item" data-act="callvideo"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5 21 7.5v9l-5.5-3"/></svg><span>视频通话</span></button>
        <button class="menu-item" data-act="bg">${icon('camera')}<span>更换聊天背景</span></button>
        ${hasBg ? `<button class="menu-item" data-act="bgreset">${icon('refreshx')}<span>恢复默认背景</span></button>` : ''}
      </div>
      <div class="modal-row"><button class="btn-cancel" data-act="cancel">取消</button></div>`;
    mask.append(sheet);
    p.append(mask);
    window.lgPlusMenu?.(mask, sheet, p.querySelector('[data-act="plus"]'));   // 02：iOS 信息式玻璃菜单
    const close = () => mask.remove();
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    sheet.querySelector('[data-act="bg"]').addEventListener('click', () => { close(); pickChatBg(); });
    sheet.querySelector('[data-act="image"]').addEventListener('click', () => { close(); sendImageMessage(); });
    sheet.querySelector('[data-act="transfer"]').addEventListener('click', () => { close(); transferSheet(); });
    sheet.querySelector('[data-act="sticker"]').addEventListener('click', () => { close(); stickerSheet(); });
    // 和 TA 打电话（仿 iPhone 电话界面）
    const doCall = async (kind) => {
      close(); if (!threadCtx) return;
      const { startCall } = await import('./chat/call-screen.js?v=20261229040116');
      startCall({ chat: threadCtx.chat, kind, host: chatPage, msgs: threadCtx.msgs, onLogged: async (rec) => {
        try {
          const { msgs: ms, chat: ch } = threadCtx;
          const wrap = chatPage.querySelector('#chatWrap');
          const me = (await store.kvAll()).namecard || {};
          me.avatar = await resolveMsgAvatar(me, ch.personaId);
          if (wrap) { wrap.append(bubble(rec, ms.length, ms, ch, me)); scrollChatBottom(wrap, { force: true }); }
          ms.push(rec); emitMsgChange(threadCtx.chatId);
        } catch (_) {}
      } });
    };
    sheet.querySelector('[data-act="callvoice"]').addEventListener('click', () => doCall('voice'));
    // 卡片：音乐 / 位置 / 亲属卡（cards.js）
    const sendCard = (type) => { close(); Cards.sendSheet(type, chatPage, async (extra) => {
      if (!threadCtx) return;
      const { chatId: cid, chat: ch, msgs: ms } = threadCtx;
      // 红包从零钱扣，流水进钱包
      if (type === 'redpacket') {
        try { const W = await import('../system/wallet.js?v=20261229040116'); const r = await W.payWithWalletBalance({ amount: extra.amount, title: `红包给 ${ch.title || 'TA'}`, detail: extra.greeting || '' }); if (!r.ok) { toast(r.error === '余额不足' ? '零钱不够，去钱包充值一下' : r.error); return; } } catch (_) {}
      }
      const rec = { id: store.uid(), chatId: cid, role: 'user', type, content: Cards.cardLine({ type, extra }), extra, createdAt: Date.now() };
      await store.put('messages', rec);
      const wrap = chatPage.querySelector('#chatWrap');
      const me = (await store.kvAll()).namecard || {};
      me.avatar = await resolveMsgAvatar(me, ch.personaId);
      if (wrap) { const nn = bubble(rec, ms.length, ms, ch, me); if (nn) wrap.append(nn); scrollChatBottom(wrap, { force: true }); }
      ms.push(rec); emitMsgChange(cid);
      await store.put('chats', { ...ch, preview: rec.type === 'voice' ? '［语音］' : rec.content.slice(0, 40), updatedAt: Date.now() });
      window.fhBeep?.('send');
    }); };
    sheet.querySelector('[data-act="cvoice"]').addEventListener('click', () => sendCard('voice'));
    sheet.querySelector('[data-act="cmusic"]').addEventListener('click', () => sendCard('music'));
    sheet.querySelector('[data-act="cloc"]').addEventListener('click', () => sendCard('location'));
    sheet.querySelector('[data-act="cfam"]').addEventListener('click', () => sendCard('familycard'));
    sheet.querySelector('[data-act="credp"]').addEventListener('click', () => sendCard('redpacket'));
    sheet.querySelector('[data-act="callvideo"]').addEventListener('click', () => doCall('video'));
    const rst = sheet.querySelector('[data-act="bgreset"]');
    if (rst) rst.addEventListener('click', async () => {
      close();
      await store.kvSet('chatBgId', '');
      const wrap = chatPage.querySelector('#chatWrap');
      if (wrap) wrap.style.backgroundImage = '';
      toast('已恢复默认背景');
    });
  }

  // 发送图片消息：图片存 media，消息 type=image，不触发 AI（与真·聊天一致：图片作为一条独立消息）
  function sendImageMessage() {
    if (!threadCtx) return;
    const { chatId, chat } = threadCtx; const msgs = threadCtx.msgs;
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.style.display = 'none';
    document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      try {
        const blob = await compressImageBlob(f, 1200, 0.82);
        const id = await store.saveMedia(blob, 'chat-image', blob.type || 'image/webp');
        const rec = { id: store.uid(), chatId, role: 'user', content: '[图片]', type: 'image',
          extra: { mediaId: id },
          createdAt: Date.now() };
        await store.put('messages', rec);
        // 识图接口：后台把图描述成文字存进 extra.caption（TA 回话前会等它）
        import('../system/vision.js?v=20261229040116').then(V => V.captionMessage(rec, blob)).catch(() => {});
        const wrap = chatPage.querySelector('#chatWrap');
        const me = (await store.kvAll()).namecard || {};
        me.avatar = await resolveMsgAvatar(me, chat.personaId);
        if (wrap) wrap.append(bubble(rec, msgs.length, msgs, chat, me));
        msgs.push(rec);
        emitMsgChange(chatId);
        await store.put('chats', { ...chat, preview: '[图片]', updatedAt: Date.now() });
        scrollBottomSafe();
        window.fhBeep?.('send');
      } catch (e) { toast('发送失败：' + (e.message || e)); }
    });
    input.click();
  }

  function scrollBottomSafe() {
    const wrap = chatPage.querySelector('#chatWrap');
    if (wrap) scrollChatBottom(wrap, { force: true });
  }

  // 转账弹层：输入金额与备注，作为一条结构化消息落到对话流
  function transferSheet() {
    if (!threadCtx) return;
    const { chatId, chat } = threadCtx; const msgs = threadCtx.msgs;
    const p = chatPage;
    const mask = el('div', { class: 'modal-mask show' });
    const sheet = el('div', { class: 'modal-sheet' });
    sheet.innerHTML = `
      <h3>转账</h3>
      <div class="fh-xfer-form">
        <label class="field"><span class="field__label">金额（¥）</span>
          <input class="input" id="xf-amt" type="number" min="0.01" step="0.01" placeholder="0.00" /></label>
        <label class="field"><span class="field__label">备注（可选）</span>
          <input class="input" id="xf-note" placeholder="例如：今天的奶茶" /></label>
      </div>
      <div class="xf-wallet"><span>零钱</span><b id="xf-bal">—</b><button data-act="topup">充值</button></div>
      <div class="modal-row"><button class="btn-cancel" data-act="cancel">取消</button><button class="modal-ok" data-act="ok">转账</button></div>`;
    mask.append(sheet); p.append(mask);
    // 钱包贯通：转账从零钱扣，流水进 walletTransactions
    let W = null;
    const showBal = () => { if (W) sheet.querySelector('#xf-bal').textContent = W.formatWalletAmount(W.getWalletBalance(W.loadWalletState()), 'CNY'); };
    import('../system/wallet.js?v=20261229040116').then(m => { W = m; showBal(); }).catch(() => {});
    sheet.querySelector('[data-act="topup"]').addEventListener('click', async () => {
      const v = parseFloat(prompt('充值金额（¥）', '200') || '');
      if (!W || !isFinite(v) || v <= 0) return;
      await W.creditWalletBalance(v, '零钱充值', '', '余额'); showBal(); toast(`已充值 ¥${v.toFixed(2)}`);
    });
    const close = () => mask.remove();
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    sheet.querySelector('[data-act="ok"]').addEventListener('click', async () => {
      const amt = parseFloat(sheet.querySelector('#xf-amt').value);
      const note = sheet.querySelector('#xf-note').value.trim();
      if (!isFinite(amt) || amt <= 0) { toast('请输入有效金额'); return; }
      if (W) { const r = await W.payWithWalletBalance({ amount: amt, title: `转账给 ${chat.title || 'TA'}`, detail: note }); if (!r.ok) { toast(r.error === '余额不足' ? '零钱不足，先充值' : r.error); return; } }
      close();
      const rec = { id: store.uid(), chatId, role: 'user', content: `[转账 ¥${amt.toFixed(2)}${note ? ' 备注：' + note : ''}]`, type: 'transfer',
        extra: { amount: amt, note }, createdAt: Date.now() };
      await store.put('messages', rec);
      const wrap = chatPage.querySelector('#chatWrap');
      const me = (await store.kvAll()).namecard || {};
      me.avatar = await resolveMsgAvatar(me, chat.personaId);
      if (wrap) wrap.append(bubble(rec, msgs.length, msgs, chat, me));
      msgs.push(rec);
      emitMsgChange(chatId);
      await store.put('chats', { ...chat, preview: `[转账] ¥${amt.toFixed(2)}`, updatedAt: Date.now() });
      scrollBottomSafe();
      window.fhBeep?.('send');
      toast(`已转账 ¥${amt.toFixed(2)}`);
    });
  }

  // 表情包弹层：从功能一览里自定义的表情 + 内置，点一下插入输入框
  function stickerSheet() {
    const p = chatPage;
    const mask = el('div', { class: 'modal-mask show' });
    const sheet = el('div', { class: 'modal-sheet' });
    const presets = [{ e: '🥹', d: '委屈' }, { e: '😌', d: '安心' }, { e: '🥰', d: '喜欢' }, { e: '😴', d: '困' },
      { e: '😎', d: '酷' }, { e: '🥺', d: '求你' }, { e: '😭', d: '哭' }, { e: '🤔', d: '思考' }];
    const all = [...(store.kvGet('fhStickers', []) || []), ...presets];
    sheet.innerHTML = `<h3>表情包</h3><div class="fh-sticker-grid" style="margin:12px 0">${
      all.map((s, i) => `<button class="fh-sticker" data-i="${i}" title="${escapeHtml(s.d || '')}"><span class="fh-sticker__emo">${escapeHtml(s.e)}</span></button>`).join('')
    }</div><div class="modal-row"><button class="btn-cancel" data-act="cancel">取消</button></div>`;
    mask.append(sheet); p.append(mask);
    const close = () => mask.remove();
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    sheet.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => {
      const s = all[Number(b.dataset.i)];
      const inp = chatPage.querySelector('.chat-textarea');
      if (inp) { inp.value += (inp.value ? '' : '') + s.e; inp.focus(); inp.dispatchEvent(new Event('input')); }
      close();
    }));
  }

  // 选一张图片作为全局聊天背景，Blob 存 IndexedDB，kv 记 mediaId
  function pickChatBg() {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.style.display = 'none';
    document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      try {
        const blob = await compressImageBlob(f, 1000, 0.82);
        const id = await store.saveMedia(blob, 'chat-bg', blob.type || 'image/webp');
        await store.kvSet('chatBgId', id);
        const wrap = chatPage.querySelector('#chatWrap');
        if (wrap) await applyChatBg(wrap);
        toast('聊天背景已更新');
      } catch (_) { toast('图片读取失败'); }
    });
    input.click();
  }

  async function applyChatBg(wrap) {
    const id = store.kvGet('chatBgId', '');
    wrap.style.backgroundImage = '';
    if (!id) { import('../system/global-glass.js?v=20261229040116').then(G => G.unmountChat()).catch(() => {}); return; }
    try {
      const rec = await store.getMedia(id);
      if (!rec) return;
      const url = URL.createObjectURL(rec.blob);
      wrap.style.backgroundImage = `url("${url}")`;
    } catch (_) {}
    // 全局液态玻璃：有聊天背景图就让气泡按背景折射（js/system/global-glass.js）
    import('../system/global-glass.js?v=20261229040116').then(G => G.mountChat(wrap)).catch(() => {});
  }

  function compressImageBlob(file, max, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(b => b ? resolve(b) : reject(new Error('toBlob')), 'image/webp', quality);
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // 打开面具管理子页（复用 Myself 所在 page 容器）
  // 铺平：隐藏底部 tab-bar，让面具页独占整屏，只留面具页自己的一个返回键。
  async function openMasks() {
    const p = pages.profile;
    const shell = p.closest('.app-shell');
    if (shell) shell.classList.add('is-masking');
    try {
      const { render: renderMasks } = await import('./masks.js?v=20261229040116');
      await renderMasks(p, ctx, () => renderProfile());
    } catch (e) {
      if (shell) shell.classList.remove('is-masking');
      toast('面具页加载失败：' + (e.message || e));
    }
  }

  // Myself 个人页（拆到 chat/profile-page.js）
  function renderProfile(...a) { return profileApi.renderProfile(...a); }
  const profileApi = createProfilePage({ ctx, pages, closeProfile: (...a) => closeProfile(...a), openMasks: (...a) => openMasks(...a) });

  // ============ 自动总结（喂给向量记忆）============
  let autoSummarizing = false;
  async function maybeAutoSummarize(pid, userText, aiText) {
    try {
      const { getMemConfig, summarizeChat } = await import('../memory-engine.js?v=20261229040116');
      const cfg = await getMemConfig();
      if (!cfg.memAuto) return;
      // 每个角色各数各的轮数（以前全局一个计数，几个角色轮着聊会互相串）
      const ck = 'memTurnCount:' + (pid || '_');
      const n = (store.kvGet(ck, 0) || 0) + 1;
      await store.kvSet(ck, n);
      if (n < Number(cfg.memFrequency || 15)) return;
      if (autoSummarizing) return;
      autoSummarizing = true;
      await store.kvSet(ck, 0); // 先清零，总结失败也重新计轮数，避免卡死
      try {
        // 取当前对话最近一段上下文来总结，而不是只总结最后一句，记忆更连贯
        let convo = [{ role: 'user', content: userText }, { role: 'assistant', content: aiText }];
        try {
          if (currentChatId) {
            const rows = await store.getByIndex('messages', 'chatId', currentChatId);
            const recent = rows.filter(m => m.content && (m.role === 'user' || m.role === 'assistant'))
              .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
              .slice(-40)
              .map(m => ({ role: m.role, content: m.content }));
            if (recent.length >= 2) convo = recent;
          }
        } catch (_) {}
        await summarizeChat(convo, pid, cfg.memScope, 'auto');
      } finally { autoSummarizing = false; }
    } catch (_) {}
  }

  // ===== 面具变更 → 讯息头像即时重算（实时渲染）=====
  // 不整页重绘：只把当前 DOM 里已经渲染出来的我方头像节点换成新头像，
  // 滚动位置、输入框内容、键盘状态、聊天历史全部保留。
  maskLiveUpdate = async () => {
    if (!document.contains(shell)) return;   // 窗口已关闭
    const me = (await store.kvAll()).namecard || {};
    const useMask = !!store.kvGet('msgAvatarUseMask', false);
    // 聊天页按当前对话绑定的面具取，其余页按当前激活角色取
    let pid = '';
    if (chatPage.classList.contains('active') && currentChatId) {
      const chats = await store.getAll('chats');
      pid = chats.find(c => c.id === currentChatId)?.personaId || '';
    }
    const src = await resolveMsgAvatar(me, pid);
    const paint = (node) => {
      if (!node) return;
      if (node.tagName === 'IMG') {
        if (src) node.src = src;
        else {
          const d = document.createElement('div');
          d.className = node.className + ' av';
          d.textContent = (me.name || '我').slice(0, 1);
          node.replaceWith(d);
        }
        return;
      }
      if (src) node.style.backgroundImage = `url('${src}')`;
      else { node.removeAttribute('style'); node.textContent = (me.name || '我').slice(0, 1); }
    };
    shell.querySelectorAll('.msg-row-self .msg-avatar, .me-mini-avatar, .profile-avatar, .pc-page img.av[data-img]').forEach(paint);
    // Myself 页的文案与面具行头像同步
    const val = shell.querySelector('.profile-row[data-act="avatar"] .val');
    if (val) val.textContent = useMask ? '与面具同用' : (me.avatar ? '已设置' : '从相册选择');
    const maskRow = shell.querySelector('.profile-row[data-act="mask"]');
    if (maskRow) {
      try {
        const { resolveActiveMask } = await import('../mask-engine.js?v=20261229040116');
        const activeP = (await store.getAll('personas')).find(x => x.active);
        const mask = await resolveActiveMask(activeP?.id || '');
        const n = maskRow.querySelector('.val');
        if (n) n.textContent = mask?.name || '默认';
        const av = maskRow.querySelector('.pf-mask-av');
        const ms = mask?.avatar || '';
        if (av) {
          if (ms.startsWith('data:')) { av.style.backgroundImage = `url('${ms}')`; av.classList.remove('avatar--placeholder'); }
          else { av.removeAttribute('style'); av.classList.add('avatar--placeholder'); }
        }
      } catch (_) {}
    }
  };

  badgesLive = refreshBadges;
  proactiveListLive = () => { if (activeTab === 'msg') renderMsg().catch(() => {}); };

  // 收藏列表「定位到聊天」：关浮层与设置页，必要时切会话，再滚到那条气泡并闪一下
  if (favLocateHandler) window.removeEventListener('favorite-locate', favLocateHandler);
  favLocateHandler = (e) => {
    const { chatId, msgId } = e.detail || {};
    if (!chatId || !msgId) return;
    document.querySelectorAll('.cs-fav-layer.on').forEach(x => x.classList.remove('on'));
    document.querySelectorAll('.more-body.fav-open').forEach(x => x.classList.remove('fav-open'));
    morePage.classList.remove('active');
    const flash = () => {
      const node = chatPage.querySelector(`[data-msg-id="${CSS.escape(msgId)}"]`);
      const b = node?.querySelector('.msg-bubble-self, .msg-bubble-other') || node;
      if (!b) return;
      b.scrollIntoView({ block: 'center' });
      b.classList.add('fav-flash');
      setTimeout(() => b.classList.remove('fav-flash'), 1800);
    };
    if (currentChatId === chatId && chatPage.classList.contains('active')) requestAnimationFrame(flash);
    else showThread(chatId).then(() => setTimeout(flash, 140)).catch(() => {});
  };
  window.addEventListener('favorite-locate', favLocateHandler);

  // 首次进入：显示讯息 tab
  renderMsg();
  refreshBadges();
}
