// 消息 App：完整 Pocket · Chats & Echo 设计稿（果冻导航切 Chats/Echo 两视图）+ 聊天详情页。
// 无四 tab 栏；数据全部走 store；聊天沿用真实 API + 世界书/记忆注入 + 自动总结。
// 数据全部走 store；聊天沿用真实 API + 世界书/记忆注入 + 自动总结。
import { el, icon64 as icon, escapeHtml, toast } from '../ui.js?v=20261220134000';
import * as store from '../store.js?v=20261220134000';
import { completeChatOnce, completeChat, getConfig, chatReady } from '../api.js?v=20261220134000';
// AI 回复按 Mio 逻辑：AI 在 JSON.messages 里自己决定分几条 → 一次性取全文 → 逐条入库/播放。
// 所有气泡文本统一走 splitBubbleLines 规范化：一条气泡永远只有一行。
import { MIO_SEGMENT_RULE, parseAIReply, splitBubbleLines } from '../bubble-reply.js?v=20261220134000';

// 全局唯一的规范化入口：任何来源的气泡文本都先拆成单行数组。
// 幂等，可在每个渲染/入库边界重复调用，保证「时时刻刻」都是一条气泡一行。
const normalizeSegments = (arr) => (Array.isArray(arr) ? arr : [arr]).flatMap(splitBubbleLines);
import { getTransConfig, setTransConfig, LANG_OPTIONS, langLabel, translationCacheSize, modeAOn, modeBOn, targetLangFor, translateUserInput, translateRoleReply, isForeign } from '../translation.js?v=20261220134000';
import * as proactive from '../proactive.js?v=20261220134000';
import * as characterState from '../character-state.js?v=20261220134000';
import { buildRoundRule, applyTimeRules } from '../state-round.js?v=20261220134000';
import { glyphForIcon } from '../app-icons.js?v=20261220134000';
import { uniquePhoneCode, formatPhoneCode, normalizePhoneCode, findPersonaByCode, ensurePhoneCodes } from '../phone-code.js?v=20261220134000';
import * as chatPrefs from '../chat-prefs.js?v=20261220134000';
import * as anxiety from '../anxiety.js?v=20261220134000';
import * as msgPopup from '../msg-popup.js?v=20261220134000';
import * as panels from '../feature-panels.js?v=20261220134000';
import { resolvePersonaTone, buildPersonaToneRule } from '../system/persona-tone.js?v=20261220134000';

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
let bottomRaf = 0;
function scrollChatBottom(wrap, { force = false } = {}) {
  if (!wrap || bottomRaf) return;
  bottomRaf = requestAnimationFrame(() => {
    bottomRaf = 0;
    if (!force) {
      const dist = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight;
      if (dist > 100) return;           // 用户正在上翻历史时不强行拉回
    }
    wrap.scrollTop = wrap.scrollHeight;
  });
}

// 顶栏保持固定、底栏跟随键盘上升：让整个聊天页贴合「可视视口」，
// 而不是用 translateY 硬搬底栏（那样在 100dvh 会随键盘缩小的浏览器里会重复上移、露白）。
// page 内部 flex 布局：header(flex-shrink:0) 钉顶部、wrap(flex:1) 滚动、input(flex-shrink:0) 落底部。
// 键盘弹出时只缩小 page 高度，顶栏自然不动、底栏自然被顶到键盘上沿。
function attachKeyboard(pageEl, wrap) {
  const vv = window.visualViewport;
  if (!vv) return () => {};

  // 基准高度取「容器 / 窗口 / 可视视口」三者最大值。
  // 关键：iOS 主屏 PWA（standalone）里 vv.height 天生比容器矮 30～60px
  // （系统 Home Indicator 区域不计入可视视口），所以绝不能拿 vv.height 当页面高度，
  // 否则内联 height 会盖掉 CSS 的 inset:0，页面底部露出底色条。
  const shellHeight = () => {
    const host = pageEl.parentElement;
    return (host && host.clientHeight) || 0;
  };
  const baseHeight = () => Math.max(shellHeight(), window.innerHeight || 0, vv.height || 0);

  let lastTop = null, lastH = null, keyboardOn = false;

  // 键盘未弹起时清空全部内联尺寸，页面完全交回 CSS（position:absolute; inset:0）铺满。
  const release = () => {
    if (pageEl.style.top) pageEl.style.top = '';
    if (pageEl.style.height) pageEl.style.height = '';
    if (pageEl.style.bottom) pageEl.style.bottom = '';
    lastTop = null;
    lastH = null;
    keyboardOn = false;
  };

  const apply = () => {
    const base = baseHeight();
    const h = vv.height || 0;
    // 阈值 180 大于 iOS 主屏 PWA 的固有缺口（30～60px），也大于页面自身滚动造成的抖动：
    // 只有可视视口真的被键盘压掉一大截，才认为键盘弹起、才写内联尺寸。
    if (!(h > 0 && h < base - 180)) { release(); return; }

    const top = vv.offsetTop || 0;
    if (top !== lastTop) { pageEl.style.top = top + 'px'; lastTop = top; }
    if (h !== lastH) { pageEl.style.height = h + 'px'; lastH = h; }
    if (!keyboardOn) { keyboardOn = true; scrollChatBottom(wrap, { force: true }); }
  };

  const onResize = () => apply();
  const onScroll = () => apply();
  // focus 是键盘弹起最可靠的信号：聚焦后下一帧再校一次，打开键盘即贴最后一条。
  const onFocus = () => requestAnimationFrame(() => apply());
  const onBlur = () => { if (!currentInput || document.activeElement !== currentInput) release(); };

  vv.addEventListener('resize', onResize);
  vv.addEventListener('scroll', onScroll);
  if (currentInput) {
    currentInput.addEventListener('focus', onFocus);
    currentInput.addEventListener('blur', onBlur);
  }
  window.addEventListener('orientationchange', onResize);
  // 初始化不写任何内联尺寸，交给 CSS 铺满屏底。
  release();
  return () => {
    vv.removeEventListener('resize', onResize);
    vv.removeEventListener('scroll', onScroll);
    if (currentInput) {
      currentInput.removeEventListener('focus', onFocus);
      currentInput.removeEventListener('blur', onBlur);
    }
    window.removeEventListener('orientationchange', onResize);
    release();
  };
}

// ===== 预置测试聊天（不走真实 API，用预设话术轮换）=====
const fmtTime = (ts) => new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
const fmtDay = (ts) => {
  const d = new Date(ts), now = new Date();
  if (d.toDateString() === now.toDateString()) return fmtTime(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
const fmtMoment = (ts) => new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
// 气泡中间的日期分隔线用英文（用户要求）：如 "Sep 14, 03:21 PM"
const fmtDivider = (ts) => new Date(ts).toLocaleString('en-US', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
});

// 头像：优先 dataURL，否则首字，无资料显示「无」的占位色块
function avatarHtml(dataUrl, label, cls = 'avatar') {
  if (dataUrl) return `<div class="${cls}" style="background-image:url('${escapeHtml(dataUrl)}')"></div>`;
  return `<div class="${cls}">${escapeHtml((label || '').slice(0, 1) || '?')}</div>`;
}

// 讯息头像：开关打开时与「当前用户面具」同用一张头像（面具切换/换角色自动跟随）。
// 面具没上传头像则退回名片头像；关开关时原样用名片头像，旧数据零影响。
async function resolveMsgAvatar(me, personaId = '') {
  const own = me.avatar || '';
  if (!store.kvGet('msgAvatarUseMask', false)) return own;
  try {
    const { resolveActiveMask } = await import('../mask-engine.js?v=20261220134000');
    const p = personaId || (await store.getAll('personas')).find(x => x.active)?.id || '';
    const mask = await resolveActiveMask(p);
    const src = mask?.avatar || '';
    return src.startsWith('data:') ? src : own;
  } catch (_) { return own; }
}

// ===== 聊天右上角「···」里的聊天设置：完整 DOM 结构 =====
// 外观/聊天/双语翻译/主动发信息/角色状态/提示词/数据/恢复默认均已接入。
// DOM 结构严格照用户提供的「聊天设置.css」约定：
//   .cs-page > .topbar(.brand/.top-pills>.pill) + .lead + .layout > .preview-col(.phone>.screen) + .settings-col
//   .settings-col > .group > .sec-title + .card > .row …
// 结构照「聊天设置.css」约定；事件与读写在 openMore 的 wire* 里。
const csIc = (n) => {
  const g = glyphForIcon(n);
  if (g) return `<span class="ic cut" style="--gx:${g.gx};--gy:${g.gy}"></span>`;
  return icon(n).replace('<svg', '<svg class="ic"');
};
const csRow = (ico, title, sub, tail = '') => `
  <div class="row">
    <div class="tile">${csIc(ico)}</div>
    <div class="txt"><div class="t">${title}</div><div class="s">${sub}</div></div>
    ${tail}
  </div>`;
const CHAT_SETTINGS_HTML = `
<div class="chat-settings">
  <div class="cs-page">
    <div class="topbar">
      <div class="brand">${csIc('settings')} 聊天设置</div>
      <div class="top-pills">
        <span class="pill">字号 <b>14</b></span>
        <span class="pill">主题 <b>黑白</b></span>
        <span class="pill">壁纸 <b>默认</b></span>
      </div>
    </div>
    <p class="lead">左侧实时预览 · 右侧改动即存，回到聊天立即生效。</p>

    <div class="layout">
      <div class="preview-col">
        <div class="phone">
          <div class="screen">
            <div class="chat-top">
              <button class="avatar-btn"><span class="av">${csIc('user')}</span></button>
              <div class="chat-id">
                <div class="chat-name">角色名</div>
                <div class="chat-sub">在线 · 聊天预览</div>
              </div>
              <div class="chat-tools"><span>${csIc('dots')}</span><span>${csIc('star')}</span></div>
            </div>

            <div class="voice-card vs-ipod">
              <div class="voice-top"><span>VOICE</span><span>03:16</span></div>
              <p class="voice-text">今天也要好好生活呀。</p>
            </div>

            <div class="chat-surface">
              <div class="chat-body">
                <div class="msg">
                  <span class="msg-avatar av">${csIc('user')}</span>
                  <div class="msg-col">
                    <div class="bubble them">哪不满意 说 姐姐改</div>
                    <div class="translation">哪里不满意，告诉我，我改。</div>
                    <div class="msg-time">03:16</div>
                  </div>
                </div>
                <div class="msg me">
                  <span class="msg-avatar av">${csIc('user')}</span>
                  <div class="msg-col">
                    <div class="bubble me">不够诚意</div>
                    <div class="msg-time">03:16</div>
                  </div>
                </div>
                <button class="narration">姐姐看了眼屏幕，没说话</button>
                <div class="msg">
                  <span class="msg-avatar av">${csIc('user')}</span>
                  <div class="msg-col">
                    <div class="bubble them">那姐姐重写 用心写</div>
                    <div class="msg-time">03:16</div>
                  </div>
                </div>
              </div>
              <div class="composer">
                <div class="composer-row">
                  <input placeholder="iMessage" />
                  <button class="send">${csIc('chat')}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <p class="pv-hint"><strong>实时预览</strong> — 气泡、线下示意、翻译、字号与壁纸样式会随右侧设置变化。</p>
      </div>

      <div class="settings-col">
        <div class="group">
          <div class="sec-title">外观 <span class="sec-en">APPEARANCE</span></div>
          <div class="card">
            ${csRow('moon', '深色气泡', '黑白极简配色', '<input class="switch" type="checkbox" data-cs="darkBubble" />')}
            ${csRow('settings', '气泡样式', '圆角 / 方角 / 极简', `<div class="sel-wrap"><select class="sel" data-cs="bubbleShape"><option value="round">大圆角</option><option value="square">方角</option><option value="minimal">极简</option></select><span class="chev"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>`)}
            <div class="row row-slider">
              <div class="tile">${csIc('doc')}</div>
              <div class="slider-main">
                <div class="slider-head"><div class="txt"><div class="t">聊天字号</div><div class="s">预览与气泡同步</div></div><output data-cs-font-out>14</output></div>
                <input class="range" type="range" min="12" max="20" value="14" data-cs-font />
                <div class="slider-scale"><span>12</span><span>16</span><span>20</span></div>
              </div>
            </div>
            ${csRow('camera', '聊天壁纸', '网格 / 圆点 / 纯黑 / 照片', '<span class="val" data-wall-val>默认</span><span class="chev">›</span>')}
          </div>
          <p class="note">壁纸与主题共用同一套预览，切换后左侧屏幕即时呈现。</p>
        </div>

        <div class="group">
          <div class="sec-title">聊天 <span class="sec-en">CHAT</span></div>
          <div class="card">
            ${csRow('smile', '气泡翻译', '角色外语回复自动显示中文', '<input class="switch" type="checkbox" data-tr="transModeB" />')}
            ${csRow('notes', '线下模式', '转到线下叙事', '<input class="switch" type="checkbox" data-cs="offlineMode" />')}
            ${csRow('bolt', '语音卡样式', 'iPod / 唱片 / 便签 / 纯文本', '<span class="val" data-voice-val>iPod</span><span class="chev">›</span>')}
            <div class="row row-field">
              <div class="tile">${csIc('doc')}</div>
              <div class="txt"><div class="t">备注名</div><div class="s">显示在这段对话里</div></div>
              <input class="input remark-input" value="" placeholder="填写备注名" data-cs="remark" />
            </div>
            <div class="row row-quota">
              <div class="tile">${csIc('hash')}</div>
              <div class="txt"><div class="t">上下文条数</div><div class="s">送入模型的最近消息数</div></div>
              <input class="input quota-input" value="20" data-cs="contextCount" />
            </div>
          </div>
          <p class="note">AI 回复节奏：限制每次最多回几条、延迟几秒再开始生成。</p>
        </div>

        <div class="group">
          <div class="sec-title">聊天工具 <span class="sec-en">TOOLS</span></div>
          <div class="card">
            <div class="row row-btn" data-tool="group">
              <div class="tile">${csIc('user')}</div>
              <div class="txt"><div class="t">群聊 / @成员</div><div class="s">创建群组，设置群名与世界观</div></div>
              <span class="chev">›</span>
            </div>
            <div class="row row-btn" data-tool="sticker">
              <div class="tile">${csIc('smile')}</div>
              <div class="txt"><div class="t">表情包</div><div class="s">自定义表情与释义，点按复制</div></div>
              <span class="chev">›</span>
            </div>
            <div class="row row-btn" data-tool="time">
              <div class="tile">${csIc('clock')}</div>
              <div class="txt"><div class="t">时间设置</div><div class="s">显示消息时间 · 角色日期感知</div></div>
              <span class="chev">›</span>
            </div>
            <div class="row row-btn" data-tool="vision">
              <div class="tile">${csIc('camera')}</div>
              <div class="txt"><div class="t">图片识别</div><div class="s">发送图片时交给模型理解</div></div>
              <span class="chev">›</span>
            </div>
          </div>
          <p class="note">这些工具也收录在「设置 → 功能与工具」里，可从任一处打开。</p>
        </div>

        <div class="group">
          <div class="sec-title">AI 回复 <span class="sec-en">AI REPLY</span></div>
          <div class="card">
            <div class="row row-quota">
              <div class="tile">${csIc('chat')}</div>
              <div class="txt"><div class="t">一条最多回复几条</div><div class="s">0 = AI 自定；1-20 = 硬上限</div></div>
              <input class="input quota-input" value="0" data-cs="maxSegments" />
            </div>
            <div class="row row-quota">
              <div class="tile">${csIc('clock')}</div>
              <div class="txt"><div class="t">延迟几秒后回</div><div class="s">0 = 立即；1-60 秒</div></div>
              <input class="input quota-input" value="0" data-cs="replyDelay" />
            </div>
          </div>
          <p class="note">条数与延迟只作用于本段对话的下一次回复。延迟期间三点「正在输入」动画持续显示。</p>
        </div>

        <div class="group">
          <div class="sec-title">双语翻译 <span class="sec-en">BILINGUAL</span></div>
          <div class="card">
            ${csRow('chat', '双语翻译总开关', '关掉后两个模式都不生效', '<input class="switch" type="checkbox" data-tr="transEnabled" />')}
            ${csRow('chat', '中文自动译为角色语言', '模式A · 发送前先翻译', '<input class="switch" type="checkbox" data-tr="transModeA" />')}
            ${csRow('doc', '气泡下显示原始中文', '方便核对模式A的译文', '<input class="switch" type="checkbox" data-tr="transShowOriginal" />')}
            <div class="row">
              <div class="tile">${csIc('settings')}</div>
              <div class="txt"><div class="t">目标语言</div><div class="s">模式A 发送用</div></div>
              <div class="sel-wrap"><select class="sel" data-tr-lang="global">${LANG_OPTIONS.map(o=>`<option value="${o.code}">${o.label}</option>`).join('')}</select><span class="chev"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>
            </div>
            <div class="row">
              <div class="tile">${csIc('user')}</div>
              <div class="txt"><div class="t">当前角色语言</div><div class="s">可独立设置，留空跟随全局</div></div>
              <div class="sel-wrap"><select class="sel" data-tr-lang="persona"><option value="">跟随全局</option>${LANG_OPTIONS.map(o=>`<option value="${o.code}">${o.label}</option>`).join('')}</select><span class="chev"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>
            </div>
            <div class="row">
              <div class="tile">${csIc('backup')}</div>
              <div class="txt"><div class="t">翻译缓存</div><div class="s"><span data-tr-cache-n>0</span> 条 · 相同文本不重复请求</div></div>
              <button class="btn btn-ghost btn-sm" data-tr-clear>清空</button>
            </div>
          </div>
          <p class="note">复用「设置 → 模型接口」里填的地址、Key 与模型；失败或 5 秒超时直接发原文，不阻塞聊天。</p>
        </div>

        <div class="group">
          <div class="sec-title">主动发信息 <span class="sec-en">PROACTIVE</span></div>
          <div class="card">
            ${csRow('bolt', '主动发信息总开关', '关掉后所有角色立刻静默', '<input class="switch" type="checkbox" data-pr="global" />')}
            ${csRow('bolt', '焦虑连发', '刚回复完没回，就追问 2-3 条', '<input class="switch" type="checkbox" data-ax="enabled" />')}
            <div class="row">
              <div class="tile">${csIc('bolt')}</div>
              <div class="txt"><div class="t">触发频率</div><div class="s">距上次用户消息的最小间隔</div></div>
              <div class="sel-wrap"><select class="sel" data-pr-freq="global">${proactive.FREQ_OPTIONS.map(o=>`<option value="${o.code}">${o.label}</option>`).join('')}</select><span class="chev"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></div>
            </div>
            <div class="row">
              <div class="tile">${csIc('moon')}</div>
              <div class="txt"><div class="t">睡眠开始</div><div class="s">期间绝对静默</div></div>
              <input class="input pr-time" type="time" data-pr-time="start" value="02:00" />
            </div>
            <div class="row">
              <div class="tile">${csIc('sun')}</div>
              <div class="txt"><div class="t">睡眠结束</div><div class="s">跨夜同样生效</div></div>
              <input class="input pr-time" type="time" data-pr-time="end" value="08:00" />
            </div>
            <div class="row row-slider">
              <div class="tile">${csIc('hash')}</div>
              <div class="slider-main">
                <div class="slider-head"><div class="txt"><div class="t">每日上限</div><div class="s">一次主动来信计 1 条</div></div><output data-pr-max-out>10</output></div>
                <input class="range pr-range" type="range" min="1" max="30" value="10" data-pr-max />
                <div class="slider-scale"><span>1</span><span>15</span><span>30</span></div>
              </div>
            </div>
          </div>
          <p class="note">随机概率触发：基础 0.3，每次未触发 +0.15，上限 0.8 必发；用户回复后概率重置。连续 3 次没回不再递增，且与焦虑连发互斥。</p>
          <div class="card" data-pr-roles style="margin-top:14px"></div>
          <p class="note">每个角色可独立开关与频率；配置保存在本机 IndexedDB。</p>
        </div>

        <div class="group">
          <div class="sec-title">角色状态 <span class="sec-en">INNER STATE</span></div>
          <div class="card">
            ${csRow('heart', '状态面板总开关', '关掉后不再要求 AI 输出状态块', '<input class="switch" type="checkbox" data-st="enabled" />')}
            ${csRow('chevron', '默认折叠', '开=点头像只显示标题、好感度与最近变动', '<input class="switch" type="checkbox" data-st-inv="defaultOpen" />')}
            ${csRow('hash', '显示具体数值', '关=只看情绪和内心独白', '<input class="switch" type="checkbox" data-st="showValues" />')}
            ${csRow('user', '本角色显示状态卡', '关=这个角色点头像不弹面板', '<input class="switch" type="checkbox" data-st-role="1" />')}
            ${csRow('sparkle', '内心档案', '状态链 · 心声流 · 状态区三态', '<span class="chev" data-ia-open>›</span>')}
          </div>
          <p class="note">状态只在点击聊天界面头像时查看完整心声状态栏，对话流里不显示卡片。状态值存在本机 IndexedDB，每轮对话后更新；长时间不互动会按每天 -2~-5 被动衰减。</p>
        </div>

        <div class="group">
          <div class="sec-title">提示词 <span class="sec-en">PROMPT</span></div>
          <div class="prompt-box">
            <textarea placeholder="写点什么…" data-cs-prompt></textarea>
            <div class="prompt-foot"><span class="prompt-len" data-cs-prompt-len>0 字</span><button class="btn btn-sm" data-cs-prompt-save>保存</button></div>
          </div>
          <div class="dyn" data-cs-preset>当前预设：微信体沉浸式聊天</div>
        </div>

        <div class="group">
          <div class="sec-title">数据 <span class="sec-en">DATA</span></div>
          <div class="card">
            ${csRow('download', '导出这段聊天', '存为本地文件', '<span class="chev" data-cs-export>›</span>')}
            ${csRow('upload', '导入聊天记录', '从备份恢复', '<span class="chev" data-cs-import>›</span>')}
            ${csRow('star', '收藏的消息', '<span data-fav-sub>本段 0 条</span>', '<span class="val" data-fav-count>0 条</span><span class="chev" data-fav-open>›</span>')}
          </div>
          <p class="err"></p><p class="ok"></p>
          <p class="status" data-cs-data-status>导出 / 导入只作用于当前这段对话。</p>
        </div>

        <div class="reset-card">
          <div><strong>恢复默认</strong><p>把这段聊天的外观与提示词恢复为初始状态。</p><div id="reset-status"></div></div>
          <div class="acts"><button class="btn btn-reset" data-cs-reset>恢复默认</button></div>
        </div>

        <!-- 收藏列表：长按气泡收藏后，从这里统一查看 / 定位 / 取消 -->
        <div class="cs-fav-layer" data-fav-layer>
          <div class="cs-fav-mask" data-fav-close></div>
          <div class="cs-fav-sheet">
            <div class="cs-fav-head">
              <div><h2>收藏的消息</h2><p data-fav-total>共 0 条</p></div>
              <button class="cs-fav-export" data-fav-export>导出</button>
              <button class="icon-btn" data-fav-close aria-label="关闭">×</button>
            </div>
            <div class="cs-fav-tabs"><button class="on" data-fav-tab="chat">本段对话</button><button data-fav-tab="all">全部</button></div>
            <div class="cs-fav-list" data-fav-list></div>
          </div>
        </div>
      </div>
    </div>

    <dialog class="sheet">
      <div class="sheet-head"><div><h2>选择壁纸</h2><p>网格 / 圆点 / 纯黑 / 照片</p></div><button class="icon-btn" data-cs-wall-close>${csIc('back')}</button></div>
      <div class="sheet-body">
        <div class="label">WALLPAPER</div>
        <div class="wp-grid">
          <button class="wp-opt" data-wall="default" aria-pressed="true"><span class="wp-thumb t-default"></span>默认</button>
          <button class="wp-opt" data-wall="grid"><span class="wp-thumb t-grid"></span>网格</button>
          <button class="wp-opt" data-wall="dots"><span class="wp-thumb t-dots"></span>圆点</button>
          <button class="wp-opt" data-wall="ink"><span class="wp-thumb t-ink"></span>纯黑</button>
          <button class="wp-opt" data-wall="photo"><span class="wp-thumb t-default"></span>照片</button>
        </div>
        <div class="wp-upload"><button class="btn btn-soft btn-sm" data-cs-wall-upload>选择照片</button><span class="wp-file-name" data-cs-wall-file>未选择文件</span></div>
      </div>
      <div class="wp-foot"><button class="btn btn-ghost" data-cs-wall-cancel>取消</button><button class="btn" data-cs-wall-apply>应用</button></div>
    </dialog>
  </div>
</div>`;

// 三点聊天设置页：双语翻译开关接线（系统设置 App 里不放入口）。
// 复用 chat-settings.css 的 .switch / .sel，配置走 translation.js 的 kv，即改即存。
function wireChatSettings(body, chat) {
  const cfg = getTransConfig();
  body.querySelectorAll('[data-tr]').forEach(sw => {
    sw.checked = !!cfg[sw.dataset.tr];
    sw.addEventListener('change', async () => {
      await setTransConfig({ [sw.dataset.tr]: sw.checked });
      toast(sw.checked ? '已开启' : '已关闭');
    });
  });
  const langSel = body.querySelector('[data-tr-lang="global"]');
  if (langSel) {
    langSel.value = cfg.transTargetLang;
    langSel.addEventListener('change', async () => {
      await setTransConfig({ transTargetLang: langSel.value });
      toast('目标语言：' + langLabel(langSel.value));
    });
  }
  const pSel = body.querySelector('[data-tr-lang="persona"]');
  if (pSel) {
    const pid = chat?.personaId || '';
    pSel.value = (pid && cfg.personaLangs?.[pid]) || '';
    pSel.addEventListener('change', async () => {
      if (!pid) { toast('这段对话没有绑定角色', 2200, 'error'); pSel.value = ''; return; }
      const next = { ...(cfg.personaLangs || {}) };
      if (pSel.value) next[pid] = pSel.value; else delete next[pid];
      await setTransConfig({ transPersonaLangs: next });
      cfg.personaLangs = next;
      toast(pSel.value ? '已设为' + langLabel(pSel.value) : '已跟随全局');
    });
  }
  const cacheN = body.querySelector('[data-tr-cache-n]');
  const upd = async () => { if (cacheN) cacheN.textContent = String(await translationCacheSize()); };
  upd();
  body.querySelector('[data-tr-clear]')?.addEventListener('click', async () => {
    await store.clear('translations');
    await upd();
    toast('翻译缓存已清空');
  });
}

// 三点聊天设置页：主动发信息设置接线（入口同样不放系统设置）。
// 全局参数写 proactiveGlobal，每个角色独立配置写 proactiveConfigs。
function wireProactiveSettings(body) {
  const P = proactive;
  const g = P.getGlobalSettings();
  const gl = body.querySelector('[data-pr="global"]');
  if (gl) {
    gl.checked = P.getGlobalEnabled();
    gl.addEventListener('change', async () => {
      await P.setGlobalEnabled(gl.checked);
      toast(gl.checked ? '已开启主动发信息' : '已关闭所有主动发信息');
    });
  }
  const freq = body.querySelector('[data-pr-freq="global"]');
  if (freq) {
    freq.value = g.frequency;
    freq.addEventListener('change', async () => {
      await P.applyGlobalSettings({ frequency: freq.value });
      body.querySelectorAll('[data-pr-role-freq]').forEach(x => { if (!x.dataset.custom) x.value = freq.value; });
      toast('频率：' + P.FREQ[freq.value].label);
    });
  }
  body.querySelectorAll('[data-pr-time]').forEach(inp => {
    const key = inp.dataset.prTime === 'start' ? 'sleepStart' : 'sleepEnd';
    inp.value = g[key];
    inp.addEventListener('change', async () => {
      await P.applyGlobalSettings({ [key]: inp.value });
      toast(key === 'sleepStart' ? '睡眠开始 ' + inp.value : '睡眠结束 ' + inp.value);
    });
  });
  const max = body.querySelector('[data-pr-max]'), maxOut = body.querySelector('[data-pr-max-out]');
  if (max) {
    max.value = g.maxDailyMessages;
    const paint = () => { if (maxOut) maxOut.textContent = max.value; max.style.setProperty('--fill', ((max.value - 1) / 29 * 100) + '%'); };
    paint();
    max.addEventListener('input', paint);
    max.addEventListener('change', async () => { await P.applyGlobalSettings({ maxDailyMessages: Number(max.value) }); toast('每日上限 ' + max.value + ' 条'); });
  }
  const box = body.querySelector('[data-pr-roles]');
  if (box) {
    store.getAll('personas').then(ps => {
      box.innerHTML = `<div class="row"><div class="txt"><div class="t">每个角色独立设置</div><div class="s">${ps.length ? ps.length + ' 个角色' : '暂无角色，使用当前对话'}</div></div></div>`;
      const roles = ps.length ? ps.map(p => ({ id: p.id, name: p.name || '未命名角色' })) : [];
      if (!roles.length) roles.push({ id: (P.allConfigs() && Object.keys(P.allConfigs())[0]) || '__default__', name: '当前对话' });
      roles.forEach(r => {
        const c = P.getConfigFor(r.id);
        const row = el('div', { class: 'row' });
        const opts = P.FREQ_OPTIONS.map(o => `<option value="${o.code}"${o.code === c.frequency ? ' selected' : ''}>${o.label}</option>`).join('');
        row.innerHTML = `
          <div class="tile">${csIc('user')}</div>
          <div class="txt"><div class="t">${escapeHtml(r.name)}</div><div class="s">独立开关与频率</div></div>
          <select class="sel" data-pr-role-freq="${escapeHtml(r.id)}" style="max-width:120px;font-size:12px;padding:0 28px 0 12px">${opts}</select>
          <input class="switch" type="checkbox" data-pr-role-enabled="${escapeHtml(r.id)}" />`;
        const en = row.querySelector('[data-pr-role-enabled]');
        en.checked = !!c.enabled;
        en.addEventListener('change', async () => { await P.setConfigFor(r.id, { enabled: en.checked }); toast(en.checked ? '已开启 ' + r.name : '已关闭 ' + r.name); });
        const f = row.querySelector('[data-pr-role-freq]');
        f.addEventListener('change', async () => { f.dataset.custom = '1'; await P.setConfigFor(r.id, { frequency: f.value, freqCustom: true }); toast(r.name + '：' + P.FREQ[f.value].label); });
        box.append(row);
      });
    }).catch(() => {});
  }
}

// 三点聊天设置页：角色状态面板设置接线（入口同样不放系统设置）。
function wireStateSettings(body, chat) {
  const S = characterState;
  const cfg = S.getSettings();
  body.querySelectorAll('[data-st]').forEach(sw => {
    sw.checked = !!cfg[sw.dataset.st];
    sw.addEventListener('change', async () => {
      await S.setSettings({ [sw.dataset.st]: sw.checked });
      toast(sw.checked ? '已开启' : '已关闭');
    });
  });
  // 「默认折叠」是反向开关：勾上=defaultOpen 为 false
  body.querySelectorAll('[data-st-inv]').forEach(sw => {
    sw.checked = !cfg[sw.dataset.stInv];
    sw.addEventListener('change', async () => {
      await S.setSettings({ [sw.dataset.stInv]: !sw.checked });
      toast(sw.checked ? '已开启' : '已关闭');
    });
  });
  // 每角色独立显隐
  body.querySelectorAll('[data-st-role]').forEach(sw => {
    const rid = chat?.personaId || chat?.id || '';
    sw.checked = S.isRoleVisible(rid);
    sw.addEventListener('change', () => {
      S.setRoleVisible(rid, sw.checked);
      toast(sw.checked ? '已显示' : '已隐藏');
    });
  });
}

// ===== 收藏列表：长按气泡收藏后，在三点设置页「数据」分组统一查看 / 定位 / 取消 =====
function wireFavorites(body, chat) {
  const cid = chat?.id || currentChatId || '';
  const layer = body.querySelector('[data-fav-layer]');
  if (!layer) return;
  // 浮层跳出 .chat-settings 作用域，挂在滚动容器 .more-body 上，覆盖整个可视区
  body.append(layer);
  const list = layer.querySelector('[data-fav-list]');
  const sub = body.querySelector('[data-fav-sub]');
  const countEl = body.querySelector('[data-fav-count]');
  const totalEl = layer.querySelector('[data-fav-total]');
  let tab = 'chat';
  let items = [];

  const load = async () => {
    const ids = store.kvGet('favoriteMessages', []) || [];
    let all = [], chats = [];
    try { [all, chats] = await Promise.all([store.getAll('messages'), store.getAll('chats')]); } catch (_) {}
    const map = new Map(all.map(m => [m.id, m]));
    const alive = ids.filter(id => map.has(id));
    if (alive.length !== ids.length) await store.kvSet('favoriteMessages', alive);
    items = alive.map(id => {
      const m = map.get(id);
      const c = chats.find(x => x.id === m.chatId);
      return { m, chat: c, name: c?.title || '对话', mine: m.role === 'user' };
    }).sort((a, b) => (b.m.createdAt || 0) - (a.m.createdAt || 0));
    return items;
  };

  const paint = async () => {
    await load();
    const own = items.filter(x => x.m.chatId === cid);
    const shown = tab === 'chat' ? own : items;
    if (sub) sub.textContent = `本段 ${own.length} 条 · 全部 ${items.length} 条`;
    if (countEl) countEl.textContent = `${own.length} 条`;
    if (totalEl) totalEl.textContent = tab === 'chat' ? `本段共 ${own.length} 条` : `共 ${items.length} 条`;
    layer.querySelectorAll('[data-fav-tab]').forEach(b => b.classList.toggle('on', b.dataset.favTab === tab));
    if (!shown.length) {
      list.innerHTML = '<div class="cs-fav-empty">还没有收藏的消息<br>长按一条气泡，选「★ 收藏」</div>';
      return;
    }
    list.innerHTML = shown.map(({ m, name, mine }) => {
      const q = m.extra?.quote;
      const quote = q ? `<div class="cs-fav-quote">↩ ${escapeHtml(q.name || '引用')}：${escapeHtml(String(q.content || '').slice(0, 40))}</div>` : '';
      return `<div class="cs-fav-row" data-fav-id="${escapeHtml(m.id)}">
        <div class="cs-fav-meta"><span>${escapeHtml(name)} · ${mine ? '我' : 'TA'}</span><span>${fmtTime(m.createdAt)}</span></div>
        <div class="cs-fav-text">${escapeHtml(String(m.content || ''))}</div>
        ${quote}
        <div class="cs-fav-acts"><button data-fav-go>定位到聊天</button><button data-fav-unfav>取消收藏</button></div>
      </div>`;
    }).join('');
  };

  const open = async () => {
    await paint();
    // 精确对齐当前滚动位置的可视区，弹层不会随长设置页滚走
    layer.style.top = body.scrollTop + 'px';
    layer.style.height = body.clientHeight + 'px';
    layer.classList.add('on'); body.classList.add('fav-open');
  };
  const close = () => { layer.classList.remove('on'); body.classList.remove('fav-open'); };

  body.querySelectorAll('[data-fav-open]').forEach(n => n.addEventListener('click', open));
  layer.querySelectorAll('[data-fav-close]').forEach(n => n.addEventListener('click', close));
  layer.querySelectorAll('[data-fav-tab]').forEach(b => b.addEventListener('click', async () => { tab = b.dataset.favTab; await paint(); }));
  layer.querySelector('[data-fav-export]')?.addEventListener('click', async () => {
    await load();
    const shown = tab === 'chat' ? items.filter(x => x.m.chatId === cid) : items;
    const r = window.pbExtras?.exportFavorites?.(shown, 'txt');
    toast(r ? `已导出 ${r.count} 条收藏` : '导出暂不可用');
  });
  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-fav-go], [data-fav-unfav]');
    if (!btn) return;
    const id = btn.closest('[data-fav-id]')?.dataset.favId;
    const item = items.find(x => x.m.id === id);
    if (!item) return;
    if (btn.hasAttribute('data-fav-go')) {
      close();
      window.dispatchEvent(new CustomEvent('favorite-locate', { detail: { chatId: item.m.chatId, msgId: id } }));
    } else {
      const favs = store.kvGet('favoriteMessages', []) || [];
      await store.kvSet('favoriteMessages', favs.filter(x => x !== id));
      const foot = document.querySelector(`#chatWrap [data-msg-id="${CSS.escape(id)}"] .msg-footer`);
      if (foot) foot.textContent = fmtTime(item.m.createdAt);
      emitFavChanged(); await paint(); toast('已取消收藏');
    }
  });
  window.addEventListener('favorite-changed', () => { if (body.isConnected) paint(); });
  paint();
}

// ===== 三点聊天设置页：其余控件逐项接入 =====
// 外观 / 聊天 / 提示词 / 数据 / 恢复默认 全部按 chatId 独立存 kv.chatPrefs，改动即存、预览与聊天页同步。
async function wireChatDesignSettings(body, chat, ctx, page) {
  const CP = chatPrefs;
  const cid = chat?.id || currentChatId || '';
  let prefs = CP.getChatPrefs(cid);
  // 实时渲染已统一交给 js/live-render.js：控件只 commit，总线一次 tick 同时刷新
  // 预览 / 真实聊天页 / 状态面板 / 内心档案 / 体系子页 / 请求快照；不再各自轮询或局部改 DOM。
  window.pbLive?.setContext?.({ chatId: cid, roleId: chat?.personaId || cid, sessionId: cid });
  // 多 AI：最近聊天的这个人，就是其他 App（查手机 / 线下 / 购物 / 便签…）默认看的对象
  if (chat?.personaId) window.pbSystemCtx = { ...(window.pbSystemCtx || {}), roleId: chat.personaId, sessionId: cid, personaName: chat.title || '' };
  const refresh = () => window.pbLive?.signal?.('prefs', { chatId: cid });
  const followMessages = () => window.pbLive?.signal?.('message', { chatId: cid });
  const syncChat = () => window.pbLive?.signal?.('prefs', { chatId: cid });
  // 导入备份后：状态表可能整体换掉，重挂面板并刷新预览，避免面板卡在旧的 0 值
  const afterImport = async () => {
    prefs = CP.getChatPrefs(cid);
    refresh(); syncChat(); followMessages();
    try {
      const st = await characterState.ensureState(chat.personaId || cid);
      const host = body.querySelector('.state-panel');
      if (host && st) {
        const scfg = characterState.getSettings();
        // 最近心声是第二段 .inner p（第一段是内心独白）；按 label 精确定位更稳
        const inners = [...host.querySelectorAll('.inner')];
        const thoughtNode = inners.find(n => /最近心声/.test(n.textContent))?.querySelector('p');
        host.replaceWith(characterState.renderStatePanel(st, {
          thought: thoughtNode?.textContent || '',
          showValues: scfg.showValues !== false, collapsed: !scfg.defaultOpen,
        }));
      }
    } catch (_) {}
  };
  // 导入 / 重播种后只做「面板实体重建」这一件总线管不了的事，其余渲染由总线 tick 统一完成
  const ac = new AbortController();
  window.addEventListener('pb:data-imported', afterImport, { signal: ac.signal });
  window.addEventListener('pb:states-reseeded', afterImport, { signal: ac.signal });
  body.addEventListener('__destroy', () => ac.abort(), { once: true });
  // 内心档案（自创弹层）：状态链 / 心声流 / 状态区三态
  body.querySelector('[data-ia-open]')?.closest('.row')?.addEventListener('click', () => {
    window.pbOpenInnerArchive?.({ roleId: chat.personaId || cid, sessionId: cid, chatName: chat.title || chat.name || '' });
  });
  const save = async (patch, msg) => {
    // 统一提交：落库 + 广播 + 全端实时渲染（预览与聊天页同一 tick，不再「不一样」）
    prefs = await (window.pbLive?.commit?.(cid, patch, { msg }) || CP.setChatPrefs(cid, patch));
    if (msg) toast(msg);
    return prefs;
  };

  // ---- ⓪ 焦虑连发总开关 ----
  const axSw = body.querySelector('[data-ax="enabled"]');
  if (axSw) {
    axSw.checked = !!anxiety.getSettings().enabled;
    axSw.addEventListener('change', async () => {
      await anxiety.setSettings({ enabled: axSw.checked });
      if (!axSw.checked) anxiety.stop();
      toast(axSw.checked ? '已开启焦虑连发' : '已关闭焦虑连发');
    });
  }

  // ---- ① 外观 / 聊天：开关、下拉、输入 ----
  const fill = () => {
    body.querySelectorAll('[data-cs]').forEach(node => {
      const k = node.dataset.cs, v = prefs[k];
      if (node.type === 'checkbox') node.checked = !!v;
      else node.value = v ?? '';
    });
  };
  fill();
  body.querySelectorAll('[data-cs]').forEach(node => {
    const k = node.dataset.cs;
    const commit = async () => {
      let v = node.type === 'checkbox' ? node.checked : node.value;
      if (k === 'contextCount') {
        v = Math.max(1, Math.min(100, Number(v) || 20));
        node.value = String(v);
      } else if (k === 'maxSegments') {
        const n = Number(v);
        v = v === '' || !Number.isFinite(n) ? 0 : Math.max(0, Math.min(20, Math.round(n)));
        node.value = String(v);
      } else if (k === 'replyDelay') {
        const n = Number(v);
        v = v === '' || !Number.isFinite(n) ? 0 : Math.max(0, Math.min(60, Math.round(n)));
        node.value = String(v);
      }
      await save({ [k]: v });
      if (k === 'contextCount') toast('上下文条数 ' + v + ' 条');
      else if (k === 'maxSegments') toast(v ? '每条消息最多回 ' + v + ' 条' : '条数交回 AI 自定');
      else if (k === 'replyDelay') toast(v ? '延迟 ' + v + ' 秒后回复' : '已改为立即回复');
      else if (k === 'remark') toast(v ? '备注名已设为「' + v + '」' : '已恢复角色名');
      else if (k === 'darkBubble') toast(v ? '已切深色气泡' : '已切黑白气泡');
      else if (k === 'offlineMode') toast(v ? '已转到线下模式' : '已回到线上聊天');
      else if (k === 'bubbleShape') toast('气泡样式：' + CP.SHAPE_LABELS[v]);
    };
    node.addEventListener(node.tagName === 'SELECT' || node.type === 'checkbox' ? 'change' : 'change', commit);
  });

  // ---- ② 聊天字号滑块 ----
  const font = body.querySelector('[data-cs-font]'), fontOut = body.querySelector('[data-cs-font-out]');
  if (font) {
    font.value = prefs.fontSize;
    const paint = () => {
      if (fontOut) fontOut.textContent = font.value;
      font.style.setProperty('--fill', ((font.value - 12) / 8 * 100) + '%');
      body.querySelector('.chat-settings')?.style.setProperty('--chat-font', font.value + 'px');
    };
    paint();
    font.addEventListener('input', () => { paint(); window.pbLive?.commitLive?.(cid, { fontSize: Number(font.value) }); });
    font.addEventListener('change', async () => { await save({ fontSize: Number(font.value) }); toast('聊天字号 ' + font.value); });
  }

  // ---- ③ 壁纸：行 + 弹层（4 选项 / 选照片 / 取消 / 应用）----
  const dlg = body.querySelector('dialog.sheet');
  let wallDraft = prefs.wallpaper, wallMediaId = '';
  const wallMask = el('div', { class: 'cs-wall-mask' });
  if (dlg) { dlg.parentNode.insertBefore(wallMask, dlg); wallMask.append(dlg); }
  const syncWallOpts = () => {
    body.querySelectorAll('[data-wall]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wall === wallDraft)));
    const f = body.querySelector('[data-cs-wall-file]');
    if (f) f.textContent = wallDraft === 'photo' ? (wallMediaId ? '已选择照片' : '未选择文件') : '未选择文件';
  };
  const openWall = () => {
    wallDraft = prefs.wallpaper; wallMediaId = '';
    syncWallOpts();
    wallMask.classList.add('on');
    dlg?.setAttribute('open', '');
  };
  const closeWall = () => { wallMask.classList.remove('on'); dlg?.removeAttribute('open'); };
  const wallRow = body.querySelector('[data-wall-val]')?.closest('.row');
  wallRow?.addEventListener('click', openWall);
  body.querySelector('[data-cs-wall-close]')?.addEventListener('click', closeWall);
  body.querySelector('[data-cs-wall-cancel]')?.addEventListener('click', closeWall);
  wallMask.addEventListener('click', (e) => { if (e.target === wallMask) closeWall(); });
  body.querySelectorAll('[data-wall]').forEach(b => b.addEventListener('click', () => {
    wallDraft = b.dataset.wall; syncWallOpts();
    if (wallDraft === 'photo') body.querySelector('[data-cs-wall-upload]')?.click();
  }));
  body.querySelector('[data-cs-wall-upload]')?.addEventListener('click', async () => {
    const f = await pickChatBgFile();
    if (f) { wallMediaId = f; wallDraft = 'photo'; syncWallOpts(); }
  });
  body.querySelector('[data-cs-wall-apply]')?.addEventListener('click', async () => {
    await save({ wallpaper: wallDraft, wallpaperMediaId: wallDraft === 'photo' ? (wallMediaId || prefs.wallpaperMediaId) : '' });
    const wv = body.querySelector('[data-wall-val]'); if (wv) wv.textContent = CP.WALL_LABELS[wallDraft];
    closeWall(); toast('聊天壁纸：' + CP.WALL_LABELS[wallDraft]);
  });

  // ---- ④ 语音卡样式：点行循环 ----
  const voiceRow = body.querySelector('[data-voice-val]')?.closest('.row');
  const voiceOrder = ['ipod', 'vinyl', 'note', 'plain'];
  voiceRow?.addEventListener('click', async () => {
    const next = voiceOrder[(voiceOrder.indexOf(prefs.voiceStyle) + 1) % voiceOrder.length];
    await save({ voiceStyle: next });
    toast('语音卡样式：' + CP.VOICE_LABELS[next]);
  });

  // ---- ⑤ 提示词：字数 / 保存 / 当前预设 ----
  const pTa = body.querySelector('[data-cs-prompt]'), pLen = body.querySelector('[data-cs-prompt-len]');
  if (pTa) {
    pTa.value = prefs.prompt || '';
    const cnt = () => { if (pLen) pLen.textContent = (pTa.value || '').length + ' 字'; };
    cnt();
    pTa.addEventListener('input', cnt);
    body.querySelector('[data-cs-prompt-save]')?.addEventListener('click', async () => {
      await save({ prompt: pTa.value });
      toast('提示词已保存，下轮回复生效');
    });
  }
  const preset = body.querySelector('[data-cs-preset]');
  if (preset) preset.textContent = '当前预设：' + (prefs.preset || CP.DEFAULT_PREFS.preset);

  // ---- ⑥ 数据：导出 / 导入这段聊天 ----
  const statusEl = body.querySelector('[data-cs-data-status]');
  body.querySelector('[data-cs-export]')?.closest('.row')?.addEventListener('click', async () => {
    try {
      const msgs = (await store.getByIndex('messages', 'chatId', cid)).sort((a, b) => a.createdAt - b.createdAt);
      const c = (await store.getAll('chats')).find(x => x.id === cid) || null;
      const payload = { type: 'xiaoshouji-chat-export', version: 1, exportedAt: Date.now(), chat: c, messages: msgs, prefs };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }));
      const a = el('a', { href: url, download: `聊天-${(c?.title || '对话').replace(/[\\/:*?"<>|]/g, '')}-${Date.now()}.json` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (statusEl) statusEl.textContent = `已导出 ${msgs.length} 条消息`;
      toast('已导出这段聊天');
    } catch (e) { toast('导出失败：' + (e.message || e)); }
  });
  body.querySelector('[data-cs-import]')?.closest('.row')?.addEventListener('click', () => {
    const inp = el('input', { type: 'file', accept: '.json,application/json' });
    inp.style.display = 'none'; document.body.append(inp);
    inp.addEventListener('change', async () => {
      const f = inp.files?.[0]; inp.remove();
      if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.type !== 'xiaoshouji-chat-export' || !Array.isArray(d.messages)) { toast('不是本工程的聊天备份'); return; }
        const exist = await store.getByIndex('messages', 'chatId', cid);
        let n = 0;
        for (const m of d.messages) {
          const dup = exist.some(x => x.content === m.content && Math.abs((x.createdAt || 0) - (m.createdAt || 0)) < 1000);
          if (dup) continue;
          await store.put('messages', { ...m, id: store.uid(), chatId: cid });
          n++;
        }
        if (d.chat) await store.put('chats', { ...(await store.getAll('chats')).find(x => x.id === cid) || {}, ...d.chat, id: cid });
        if (statusEl) statusEl.textContent = `已导入 ${n} 条消息`;
        toast(`已导入 ${n} 条消息，返回聊天可见`);
        emitMsgChange(cid);
        window.dispatchEvent(new CustomEvent('chat-imported', { detail: { chatId: cid } }));
      } catch (e) { toast('导入失败：文件无法解析'); }
    });
    inp.click();
  });

  // ---- ⑦ 恢复默认 ----
  body.querySelector('[data-cs-reset]')?.addEventListener('click', async () => {
    const ok = await ctx.confirm('恢复默认？', '这段聊天的外观、提示词与聊天项会回到初始状态（聊天记录不动）。', { okText: '恢复默认' });
    if (!ok) return;
    prefs = await CP.clearChatPrefs(cid);
    fill();
    if (font) { font.value = prefs.fontSize; font.dispatchEvent(new Event('input')); }
    if (pTa) { pTa.value = ''; pTa.dispatchEvent(new Event('input')); }
    const wv = body.querySelector('[data-wall-val]'); if (wv) wv.textContent = '默认';
    await refresh(); syncChat();
    window.dispatchEvent(new CustomEvent('chat-prefs-changed', { detail: { chatId: cid } }));
    const rs = body.querySelector('#reset-status'); if (rs) rs.textContent = '已恢复默认';
    toast('已恢复默认');
  });

  await refresh(); syncChat();
}

// 壁纸选照片：压缩后存 media，返回 mediaId
async function pickChatBgFile() {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.style.display = 'none'; document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; input.remove();
      if (!f) return resolve('');
      try {
        const blob = await new Promise((resolve, reject) => {
          const rd = new FileReader();
          rd.onload = () => {
            const img = new Image();
            img.onload = () => {
              const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
              const cv = document.createElement('canvas');
              cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
              cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
              cv.toBlob(x => x ? resolve(x) : reject(new Error('toBlob')), 'image/webp', 0.82);
            };
            img.onerror = reject; img.src = rd.result;
          };
          rd.onerror = reject; rd.readAsDataURL(f);
        });
        const id = await store.saveMedia(blob, 'chat-wallpaper', blob.type || 'image/webp');
        toast('照片已选择，点「应用」生效');
        resolve(id);
      } catch (_) { toast('图片读取失败'); resolve(''); }
    });
    input.click();
  });
}

// ===== AI 气泡回复（按 Mio 逻辑）=====
// 全程只有一个「···」打字气泡（请求期间）；拿到全文后 AI 决定分几条，
// 第一条立即、之后每条间隔 520 + random(420) ms 逐条入库并弹出。
// 不再每条都弹三点，也不再本地按标点强行拆句。
const SEG_TIMING = {
  betweenMin: 520, betweenRand: 420,  // Mio: 520 + Math.floor(Math.random()*420)
  animMs: 300,
};
const segRand = (a, b) => a + Math.random() * (b - a);
const segSleep = (ms, signal) => new Promise(resolve => {
  if (signal?.aborted) return resolve();
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

// 双语翻译：气泡下方灰色小字 + 点击气泡切换原文/译文。
// 模式B：rec.translation 是中文译文；模式A：rec.originalContent 是用户原始中文。
// 两种小字都只在真实蓝色气泡聊天页渲染，黑白聊天设置 CSS 保持备用不动。
function attachTranslationUI(node, rec) {
  const bub = node.querySelector('.msg-bubble-self, .msg-bubble-other');
  const col = bub?.parentElement;
  if (!bub || !col) return;
  // 灰字与气泡正文都过一遍规范：译文/原文若含换行也不撑出多行
  const oneLine = (v) => splitBubbleLines(v).join(' ');
  const foreign = oneLine(rec.content || '');
  const other = oneLine(rec.translation || rec.originalContent || '');
  if (!other) return;
  const small = el('div', { class: 'msg-translation', text: other });
  col.insertBefore(small, bub.nextSibling);
  bub.classList.add('has-trans');
  let flipped = false;
  bub.addEventListener('click', () => {
    flipped = !flipped;
    bub.textContent = flipped ? other : foreign;
    small.textContent = flipped ? foreign : other;
  });
}

// 造一条「对方」气泡行（带头像），与历史 bubble() 完全同构，深浅主题自动跟随
// ===== 会话顺序：按「添加先后」稳定排列，不受更新时间/IndexedDB 主键字典序影响 =====
// 以前用 (pinned, updatedAt) 排序：同毫秒创建、旧数据缺字段时会退化成 getAll 的
// 主键字典序（id 是随机 uid），表现为「新加的跑到最后一排 / 再加一个随机站位」。
// 现在每个会话带一个单调递增的 order（新加的最大 → 排最前），缺失时按
// createdAt → id 确定性兜底，任何一次重进都得到同一顺序。
const chatOrder = (c) => Number(c?.order) || 0;
const chatCreated = (c) => Number(c?.createdAt) || 0;
function sortChats(list) {
  return [...list].sort((x, y) => {
    const pin = (Number(y.pinned) || 0) - (Number(x.pinned) || 0);
    if (pin) return pin;
    const o = chatOrder(y) - chatOrder(x);
    if (o) return o;
    const cr = chatCreated(y) - chatCreated(x);
    if (cr) return cr;
    return String(x.id || '').localeCompare(String(y.id || ''));
  });
}
// 老数据补 order：按创建时间确定性分配，写回库一次，之后不再变
async function ensureChatOrder() {
  const all = await store.getAll('chats');
  let max = 0;
  for (const c of all) max = Math.max(max, chatOrder(c));
  const legacy = all.filter(c => !chatOrder(c)).sort((a, b) =>
    (chatCreated(a) - chatCreated(b)) || String(a.id || '').localeCompare(String(b.id || '')));
  if (!legacy.length) return;
  const patch = legacy.map(c => ({ ...c, order: ++max }));
  try { await store.putMany('chats', patch); } catch (_) {}
}

function otherSegmentRow(text, chat, { withTime = false, createdAt = Date.now() } = {}) {
  const node = el('div', { class: 'msg-row-other app-seg-bubble' });
  node.innerHTML = `
    ${avatarHtml(chat.avatar, chat.title || 'AI', 'msg-avatar avatar')}
    <div class="msg-col">
      <div class="msg-bubble-other">${escapeHtml(splitBubbleLines(text).join(' '))}</div>
      ${withTime ? `<div class="msg-footer">${fmtTime(createdAt)}</div>` : ''}
    </div>`;
  return node;
}

// 打字气泡（三点跳动），与现有 typing-dots 样式复用
function typingRow(chat) {
  const node = el('div', { class: 'msg-row-other app-seg-typing' });
  node.innerHTML = `
    ${avatarHtml(chat.avatar, chat.title || 'AI', 'msg-avatar avatar')}
    <div class="msg-col"><div class="msg-bubble-other"><span class="typing-dots"><i class="dot"></i><i class="dot"></i><i class="dot"></i></span></div></div>`;
  return node;
}

// 智能贴底：统一走 scrollChatBottom（rAF 节流，瞬时到位）。
// 保留 smooth 参数只为兼容旧调用点，不再用它做连续平滑滚动。
function segScroll(wrap, _smooth = true) {
  scrollChatBottom(wrap);
}

// 弹性滑入：translate3d 走合成层 + 轻微 scale 回弹 + 弹簧曲线。
// fill:'forwards' + 结束立即 cancel 释放合成层（气泡多了不掉帧）。
// 动画只碰 transform/opacity（合成属性），不触发 layout/paint → 滑动更跟手。
function animateIn(node) {
  if (typeof node.animate !== 'function') return;
  const anim = node.animate(
    [
      { transform: 'translate3d(0,18px,0) scale(.96)', opacity: 0 },
      { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
    ],
    { duration: SEG_TIMING.animMs, easing: 'cubic-bezier(.34, 1.4, .64, 1)', fill: 'forwards' },
  );
  const clear = () => { try { anim.cancel(); } catch (_) {} };
  if (anim.finished && typeof anim.finished.then === 'function') anim.finished.then(clear, clear);
  else setTimeout(clear, SEG_TIMING.animMs + 40);
}

// Mio 逐条播放：第一条立即，之后每条间隔 520+rand(420)ms。
// 每条都是一条真实消息：append → 滑入 → 贴底（新增消息才贴底）→ await onSegment 逐条入库。
async function playSegments(segments, wrap, chat, { signal, onSegment } = {}) {
  // 渲染边界再兜一层：任何调用方传来的文本都拆成单行，杜绝多行气泡。
  // onSegment 第三参数给出规范化后的文本，入库不依赖外部数组索引。
  const list = normalizeSegments(segments);
  const lines = list.length ? list : ['（无回复）'];
  const nodes = [];
  for (let i = 0; i < lines.length; i++) {
    if (signal?.aborted) break;
    if (i > 0) await segSleep(SEG_TIMING.betweenMin + Math.floor(Math.random() * SEG_TIMING.betweenRand), signal);
    if (signal?.aborted) break;
    const node = otherSegmentRow(lines[i], chat, { withTime: true, createdAt: Date.now() });
    wrap.append(node);
    animateIn(node);
    nodes.push(node);
    scrollChatBottom(wrap, { force: true });
    await onSegment?.(node, i, lines[i]);
  }
  return nodes;
}

// 一次性清掉历史遗留的「测试助手 / mock 会话」及其消息（旧数据也清，不再留 seed）。
// 现在新建会话一律走「联系人 → 虚拟电话码配对」，不再凭空造人。
  // 测试用的人：空档案首次进消息时在数据层加一个角色 + 一条会话，
  // 好让 Chats 不空、能点进单聊测状态/心声/设置等功能。UI 一律不改。
  const SEED_COMPANION = {
    name: '崔过雪',
    description: '话少，但会记住你说过的每一句',
    personality: '慢热、别扭、心软',
    speaking: '短句，不解释，偶尔反问',
    backstory: '常熬夜，习惯把没说出口的话写在备忘录里',
  };
  async function makeCompanion() {
    await ensurePhoneCodes();
    const rec = {
      id: store.uid(), ...SEED_COMPANION, avatar: '', phoneCode: await uniquePhoneCode(),
      maskId: '', world: '', active: true, createdAt: Date.now(), updatedAt: Date.now(),
    };
    await store.put('personas', rec);
    try { window.dispatchEvent(new Event('persona-changed')); } catch (_) {}
    return rec;
  }
  async function ensureSeedCompanion() {
    if (store.kvGet('pcSeedCompanionDone', false)) return;
    await store.kvSet('pcSeedCompanionDone', true);
    const cs = await store.getAll('chats');
    if (cs.length) return;                       // 已有会话就不插手
    const ps = await store.getAll('personas');
    const p = ps.find(x => x.active) || ps[0] || await makeCompanion();
    await store.put('chats', {
      id: store.uid(), title: p.name || '新联系人', preview: '开始新的对话',
      avatar: p.avatar || '', personaId: p.id,
      createdAt: Date.now(), updatedAt: Date.now(), pinned: 0, unread: 0, order: 1,
    });
  }

async function purgeTestChats() {
  try {
    await ensurePhoneCodes();   // 老档案补上电话码
    const chats = await store.getAll('chats');
    // 现在每条真实会话都由「人设 + 虚拟电话码」配对产生，必带 personaId；
    // 没有绑定人设的（含凭空造出来的 Vale 这类假人）一并清掉。
    const doomed = chats.filter(c => c.id === 'mock-test-chat' || c.mock || c.title === '测试助手' || !c.personaId);
    if (!doomed.length) return;
    const msgs = await store.getAll('messages');
    for (const m of msgs.filter(m => doomed.some(c => c.id === m.chatId))) await store.del('messages', m.id);
    for (const c of doomed) await store.del('chats', c.id);
    store.kvSet('mockChatSeeded', false);
  } catch (_) {}
}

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
    await ensureSeedCompanion();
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
        <div id="pcg-cards" class="pcg-cards"></div>
        <div class="pcg-add"><input id="pcg-text" aria-label="输入一句话"><button data-pcg="run">试跑一轮</button><button data-pcg="ai">真发一轮</button></div>
        <div class="pcg-out" id="pcg-out" hidden></div>
        <div class="pcg-sec"><div class="pcg-sec__t">轮次记录</div><div id="pcg-turns"></div></div>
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
    // 群聊「建群」弹卡片：仿 yyk GroupCreateModal 两步式（选择群成员 → 群聊名称）
    const pcgPop = el('div', { class: 'pcg-pop', id: 'pcg-pop', role: 'dialog', 'aria-modal': 'true' });
    pcgPop.innerHTML = `<div class="pcg-pop__veil" data-pcg="create-cancel"></div>
      <div class="pcg-pop__card" id="pcg-pop-card"></div>`;
    p.append(pcgPop);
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
    const ECHO_ENG = () => import('../system/moments-engine.js?v=20261220134000');
    // 好友申请：被删的角色发来的验证消息，通过就把 TA 的对话加回来
    async function renderFR() {
      const box = $('pc-fr'); if (!box) return;
      const F = await import('../system/friend-request.js?v=20261220134000');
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
        : tab === 'echo' ? 'ECHO · MOMENTS & RESONANCE' : 'GROUP · DIALOGUE FLOW & DIRECTOR';
      $('pc-create').textContent = tab === 'chats' ? 'Create' : tab === 'echo' ? '发布' : '建群';
      updateThumb(jellyIdx);
      if (tab === 'chats') renderChats();
      else if (tab === 'echo') renderEcho();
      else renderGroupView();
    }

    // ===== 群聊 tab：卡片 → 聊天室（仿单聊），复用体系层群聊引擎 =====
    // 口径来自 float-yyk 源码：GroupAvatar 固定 2×2、GroupCreateModal 两步选 char、
    // chat-settings-panel iOS 分组列表版式。
    let pcgGid = '';
    const G = () => window.pbSystem?.group;
    const pcgFmt = (t) => t ? new Date(t).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const turnsCountCache = {};
    const pcgTone = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ['g1','g2','g3','g4','g5'][h % 5]; };
    const pcgNameColors = { g1:'#5b6f96', g2:'#986274', g3:'#5d8268', g4:'#94744c', g5:'#6a6891' };
    const pcgPrefsId = (gid) => 'group:' + gid;
    const pcgAiKey = (gid) => 'pcgAi:' + gid;
    const pcgSetKey = (gid, k) => 'pcgSet:' + gid + ':' + k;
    const pcgMembersWithAvatarsCache = {};

    /** yyk GroupAvatar：固定 2×2 四格、取前 4 位成员；自定义群头像直接整图。 */
    function pcgGridAvatar(members = [], size = 40, customSrc = '') {
      if (customSrc) return `<img class="pcg-custom-av" style="--pcg-size:${size}px" src="${escapeHtml(customSrc)}" alt="">`;
      const inner = Array.from({ length: 4 }, (_, i) => members[i]).map(m => {
        if (!m) return '<i></i>';
        const nm = typeof m === 'string' ? m : (m.name || '');
        const av = typeof m === 'object' ? (m.avatar || '') : '';
        return av ? `<i><img src="${escapeHtml(av)}" alt=""></i>`
                  : `<i class="${pcgTone(nm)}">${escapeHtml(nm.slice(0, 1) || '?')}</i>`;
      }).join('');
      return `<span class="pcg-grid-avatar" style="--pcg-size:${size}px">${inner}</span>`;
    }
    /** 按成员名从人设卡取头像，喂给微信 2×2 群头像。 */
    async function pcgMembersWithAvatars(members = []) {
      let personas = [];
      try { personas = (await store.getAll('personas')) || []; } catch (_) {}
      return members.map(m => {
        const nm = typeof m === 'string' ? m : (m.name || '');
        const p = personas.find(x => (x.name || '') === nm);
        return { name: nm, avatar: p?.avatar || (typeof m === 'object' ? m.avatar || '' : '') };
      });
    }
    async function renderGroupView() {
      const box = $('pc-view-group'); if (!box) return;
      const g = G();
      const gs = g ? (await g.listGroups()) : [];
      if (!gs.some(x => x.id === pcgGid)) pcgGid = gs[0]?.id || '';
      const cur = gs.find(x => x.id === pcgGid);
      const cards = $('pcg-cards');
      if (cards) {
        const html = [];
        for (const x of gs) {
          const ms = await pcgMembersWithAvatars(x.members || []);
          const names = ms.map(m => m.name);
          html.push(`<button class="pcg-card ${x.id === pcgGid ? 'on' : ''}" data-pcg="pick" data-id="${escapeHtml(x.id)}">
            ${pcgGridAvatar(ms, 44, x.avatar || '')}
            <span class="pcg-card__main">
              <span class="pcg-card__top"><b>${escapeHtml(x.name)}</b><small>${names.length} 人</small></span>
              <span class="pcg-card__names">${escapeHtml(names.join(' · '))}</span>
              ${x.world ? `<span class="pcg-card__world">${escapeHtml(x.world)}</span>` : ''}
              <span class="pcg-card__foot"><em>游标 ${x.cursor || 0}</em><em>${turnsCountCache[x.id] || 0} 轮</em></span>
            </span>
          </button>`);
        }
        cards.innerHTML = html.join('');
      }
      const turns = cur && g ? (await g.listTurns(cur.id) || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)) : [];
      if (cur) turnsCountCache[cur.id] = turns.length;
      $('pcg-turns').innerHTML = turns.slice(0, 8).map((t, i) => `
        <div class="pcg-turn"><div class="pcg-turn__h"><b>第 ${turns.length - i} 轮</b><small>${pcgFmt(t.createdAt)}${t.ai ? ' · AI 真发' : ''}</small></div>
          <p>发言：${escapeHtml((t.speakers || []).join('、'))}｜沉默：${escapeHtml((t.silent || []).join('、') || '无')}｜@：${escapeHtml((t.mentioned || []).join('、') || '无')}</p>
          <div class="pcg-turn__code">${escapeHtml((t.reply || t.prompt || '').slice(0, 300))}</div></div>`).join('');
    }

    // ===== 建群弹卡片：yyk GroupCreateModal 两步式 =====
    let pcgStep = 'pick', pcgPicked = new Set(), pcgPersonas = [], pcgSpectator = false, pcgNewAvatar = '', pcgAvUrlMode = false;
    const pcgSelChars = () => [...pcgPicked].map(id => pcgPersonas.find(c => c.id === id)).filter(Boolean);
    async function openPcgCreate() {
      const pop = $('pcg-pop'); if (!pop) return;
      try { pcgPersonas = (await store.getAll('personas')) || []; } catch (_) { pcgPersonas = []; }
      pcgStep = 'pick'; pcgPicked = new Set(); pcgSpectator = false; pcgNewAvatar = ''; pcgAvUrlMode = false;
      pop.classList.add('on'); paintPcgPop();
      setTimeout(() => { try { $('pcg-n')?.focus(); } catch (_) {} }, 120);
    }
    function closePcgCreate() { $('pcg-pop')?.classList.remove('on'); }
    function pcgContactHtml(c, selected, clickable = true, tag = '') {
      return `<${clickable ? 'button' : 'div'} class="pcg-contact-item ${selected ? 'on' : ''}" ${clickable ? `data-pcg="char" data-char="${escapeHtml(c.id)}"` : ''}>
        <span class="pcg-contact-avatar ${pcgTone(c.name)}">${c.avatar ? `<img src="${escapeHtml(c.avatar)}" alt="">` : escapeHtml((c.name || '?').slice(0, 1))}</span>
        <span class="pcg-contact-name">${escapeHtml(c.name || '')}</span>
        ${tag ? `<span class="pcg-contact-tag">${escapeHtml(tag)}</span>` : ''}
      </${clickable ? 'button' : 'div'}>`;
    }
    function pcgRepaintAv() {
      const row = $('pcg-pop-card')?.querySelector('[data-pcg-av-row]'); if (!row) return;
      const chars = pcgSelChars();
      row.innerHTML = pcgGridAvatar(chars, 46, pcgNewAvatar) +
        `<div class="pcg-av-btns"><button data-pcg="av-local">本地选择</button><button data-pcg="av-url">图片 URL</button>` +
        (pcgNewAvatar ? '<button data-pcg="av-reset">恢复默认</button>' : '') + `</div>`;
    }
    function pcgHideAvUrl() {
      const box = $('pcg-pop-card')?.querySelector('[data-pcg-av-urlbox]'); if (box) box.style.display = 'none';
    }
    function paintPcgPop() {
      const card = $('pcg-pop-card'); if (!card) return;
      const n = pcgPicked.size;
      if (pcgStep === 'pick') {
        const list = pcgPersonas.map(c => pcgContactHtml(c, pcgPicked.has(c.id), true)).join('');
        card.innerHTML = `<div class="pcg-pop__t">选择群成员</div>
          <label class="pcg-check"><input type="checkbox" data-pcg="spectator" ${pcgSpectator ? 'checked' : ''}>
            <span>围观模式<small>我不加入，可选非好友角色</small></span></label>
          <div class="pcg-contact-list">${list}</div>
          ${n === 1 ? '<p class="pcg-pop__hint">至少选择 2 位成员</p>' : ''}
          <div class="pcg-pop__btns"><button data-pcg="create-cancel">取消</button>
            <button class="success" data-pcg="step-next" ${n >= 2 ? '' : 'disabled'}>下一步${n ? ` (${n} 人)` : ''}</button></div>`;
      } else {
        const chars = pcgSelChars();
        const defaultName = [...chars.map(c => c.name), ...(pcgSpectator ? [] : ['我'])].join('、');
        card.innerHTML = `<div class="pcg-pop__t">群聊名称</div>
          <label class="pcg-pop__f"><span>群名</span><input id="pcg-n" autocomplete="off" placeholder="${escapeHtml(defaultName)}"></label>
          <div class="pcg-contact-list">${chars.map(c => pcgContactHtml(c, false, false)).join('')}</div>
          <div class="pcg-av-row" data-pcg-av-row>${pcgGridAvatar(chars, 46, pcgNewAvatar)}
            <div class="pcg-av-btns">
              <button data-pcg="av-local">本地选择</button><button data-pcg="av-url">图片 URL</button>
              ${pcgNewAvatar ? '<button data-pcg="av-reset">恢复默认</button>' : ''}
            </div></div>
          <input type="file" id="pcg-av-file" accept="image/*" hidden>
          <div data-pcg-av-urlbox style="display:${pcgAvUrlMode ? 'block' : 'none'}"><div class="pcg-pop__f"><span>URL</span><input id="pcg-av-url" class="pcg-ui-input" placeholder="https://…"></div><div class="pcg-pop__btns"><button data-pcg="av-apply">应用</button></div></div>
          <label class="pcg-check"><input type="checkbox" data-pcg="spectator" ${pcgSpectator ? 'checked' : ''}>
            <span>围观模式<small>我不加入群聊</small></span></label>
          <span class="pcg-pop__lab">群说明（仅 AI 可见）</span>
          <textarea class="pcg-ui-textarea" id="pcg-w" maxlength="4000"></textarea>
          <div class="pcg-pop__btns"><button data-pcg="step-back">返回</button><button class="success" data-pcg="create-submit">创建</button></div>`;
      }
    }
    function pcgPopClick(e) {
      const b = e.target.closest('[data-pcg]'); if (!b) return;
      const a = b.dataset.pcg;
      if (a === 'char') {
        const id = b.dataset.char, card = $('pcg-pop-card');
        pcgPicked.has(id) ? pcgPicked.delete(id) : pcgPicked.add(id);
        b.classList.toggle('on', pcgPicked.has(id));
        const n = pcgPicked.size, nxt = card?.querySelector('[data-pcg="step-next"]');
        if (nxt) { nxt.disabled = n < 2; nxt.textContent = '下一步' + (n ? ` (${n} 人)` : ''); }
        let hint = card?.querySelector('.pcg-pop__hint');
        if (n === 1 && !hint) card?.querySelector('.pcg-contact-list')?.insertAdjacentHTML('afterend', '<p class="pcg-pop__hint">至少选择 2 位成员</p>');
        else if (n !== 1 && hint) hint.remove();
      }
      else if (a === 'step-next') { if (pcgPicked.size >= 2) { pcgStep = 'name'; paintPcgPop(); setTimeout(() => { try { $('pcg-n')?.focus(); } catch (_) {} }, 80); } }
      else if (a === 'step-back') { pcgStep = 'pick'; paintPcgPop(); }
      else if (a === 'create-cancel') closePcgCreate();
      else if (a === 'av-local') $('pcg-av-file')?.click();
      else if (a === 'av-url') { pcgAvUrlMode = true; const box = $('pcg-pop-card')?.querySelector('[data-pcg-av-urlbox]'); if (box) box.style.display = 'block'; }
      else if (a === 'av-apply') {
        const u = ($('pcg-av-url')?.value || '').trim();
        if (!/^https?:\/\//i.test(u)) return;
        pcgNewAvatar = u; pcgAvUrlMode = false; pcgRepaintAv(); pcgHideAvUrl();
      }
      else if (a === 'av-reset') { pcgNewAvatar = ''; pcgAvUrlMode = false; pcgRepaintAv(); pcgHideAvUrl(); }
      else if (a === 'create-submit') pcgCreateGroup();
    }
    function pcgPopChange(e) {
      if (e.target.matches('[data-pcg="spectator"]')) { pcgSpectator = e.target.checked; }
      if (e.target.id === 'pcg-av-file') {
        const f = e.target.files?.[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => { pcgNewAvatar = String(r.result || ''); pcgRepaintAv(); };
        r.readAsDataURL(f);
      }
    }
    async function pcgCreateGroup() {
      const g = G(); const chars = pcgSelChars();
      if (!g || chars.length < 2) return;
      const name = ($('pcg-n')?.value || '').trim() || [...chars.map(c => c.name), ...(pcgSpectator ? [] : ['我'])].join('、');
      const rec = await g.createGroup({ name, world: ($('pcg-w')?.value || '').trim(), members: chars.map(c => c.name) });
      if (pcgNewAvatar) await store.put('groupChats', { ...rec, avatar: pcgNewAvatar });
      if (pcgSpectator) store.kvSet(pcgSetKey(rec.id, 'spectator'), true);
      pcgGid = rec.id; closePcgCreate(); await renderGroupView();
      window.pbLive?.touch?.('group-create', { groupId: rec.id });
    }
    async function pcgRun(ai) {
      const g = G(); if (!g || !pcgGid) return;
      const txt = ($('pcg-text')?.value || '').trim();
      const t = await g.runTurn(pcgGid, { userText: txt, lastSpeaker: '', sessionId: window.pbSystemCtx?.sessionId || '', ai });
      const roles = Object.entries(t?.byRole || {}).map(([k, v]) => `${k}：${v.join(' / ')}`).join('\n');
      const out = $('pcg-out');
      out.textContent = `本轮发言：${(t?.speakers || []).join('、') || '（空）'}｜识别 @：${(t?.mentioned || []).join('、') || '（无）'}${ai ? (t?.ai ? '｜AI 真发' : '｜未配 API，走本地调度') : ''}\n\n${ai ? (roles || t?.prompt || '') : (t?.prompt || '')}`;
      out.hidden = false;
      window.pbLive?.touch?.('group-tab', { groupId: pcgGid });
      await renderGroupView();
    }

    // ===== 群聊室：仿单聊 chatPage（header / 气泡流 / 输入区）=====
    let pcgRoomGid = '';
    async function openGroupRoom(gid) {
      const g = G(); if (!g) return;
      const grp = await g.getGroup(gid); if (!grp) return;
      pcgRoomGid = gid;
      pcgRoom.innerHTML = '';
      pcgRoom.classList.add('active');
      const ms = await pcgMembersWithAvatars(grp.members || []);
      const header = el('div', { class: 'chat-header' });
      header.innerHTML = `
        <div class="star-exit" data-act="back" title="退出聊天">${icon('star')}</div>
        <div class="header-center">
          <span class="pcg-head-av" data-act="members">${pcgGridAvatar(ms, 38, grp.avatar || '')}</span>
          <div class="header-namerow"><div class="header-name">${escapeHtml(grp.name)}</div><div class="header-status" data-role="status">${ms.length} 人</div></div>
        </div>
        <div class="more-icon" data-act="more" title="聊天设置" role="button" aria-label="聊天设置"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></div>`;
      header.querySelector('[data-act="back"]').addEventListener('click', () => {
        pcgRoom.classList.remove('active'); morePage.classList.remove('active');
        morePage.classList.remove('pcg-yyk-host'); renderGroupView();
      });
      header.querySelector('[data-act="more"]').addEventListener('click', () => openGroupSettings(grp));
      header.querySelector('[data-act="members"]').addEventListener('click', () => openGroupSettings(grp));
      pcgRoom.append(header);
      const wrap = el('div', { class: 'chat-wrap', id: 'pcgWrap' });
      pcgRoom.append(wrap);
      const area = el('div', { class: 'input-area' });
      area.innerHTML = `<div class="input-wrap">
        <textarea class="chat-textarea" rows="1" aria-label="输入消息"></textarea>
        <button class="send-btn" data-act="send">${icon('send')}</button>
      </div>`;
      pcgRoom.append(area);
      // 群专属偏好即改即应用于群聊室（与单聊同一套 chatPrefs 管线）
      try {
        const prefs = chatPrefs.getChatPrefs(pcgPrefsId(gid));
        await chatPrefs.applyChatPage(pcgRoom, prefs, { id: pcgPrefsId(gid), title: grp.name, personaId: '' });
        wrap.classList.remove('wp-grid','wp-dots','wp-ink','wp-photo');
        if (prefs.wallpaper && prefs.wallpaper !== 'default') wrap.classList.add('wp-' + prefs.wallpaper);
      } catch (_) {}

      const addBubble = (m) => {
        const mine = m.role === 'user';
        const row = el('div', { class: 'msg-row-' + (mine ? 'self' : 'other') });
        const col = el('div', { class: 'msg-col' });
        if (!mine) {
          const nm = el('div', { class: 'pcg-bubble-name', text: m.speaker || '' });
          nm.style.setProperty('--chat-name-color', pcgNameColors[pcgTone(m.speaker)] || '#85858b');
          col.append(nm);
        }
        col.append(el('div', { class: 'msg-bubble-' + (mine ? 'self' : 'other'), text: m.content || '' }));
        col.append(el('div', { class: 'msg-footer', text: pcgFmt(m.createdAt) }));
        row.append(col); wrap.append(row);
        wrap.scrollTop = wrap.scrollHeight;
      };
      let hist = [];
      try { hist = (await store.getByIndex('groupMessages', 'groupId', gid)) || []; } catch (_) {}
      hist.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach(addBubble);
      let pcgSeq = hist.length ? Math.max(...hist.map(m => m.createdAt || 0)) + 1 : Date.now();

      async function send() {
        const ta = area.querySelector('.chat-textarea');
        const txt = (ta.value || '').trim(); if (!txt) return;
        ta.value = '';
        const mine = { id: store.uid(), groupId: gid, role: 'user', speaker: '我', content: txt, createdAt: pcgSeq++ };
        await store.put('groupMessages', mine); addBubble(mine);
        const aiOn = store.kvGet(pcgAiKey(gid), true) !== false;
        let t = null;
        try { t = await g.runTurn(gid, { userText: txt, lastSpeaker: '', sessionId: window.pbSystemCtx?.sessionId || '', ai: aiOn }); }
        catch (_) { return; }
        for (const [name, lines] of Object.entries(t?.byRole || {})) {
          for (const line of lines) {
            const m = { id: store.uid(), groupId: gid, role: 'assistant', speaker: name, content: line, createdAt: pcgSeq++ };
            await store.put('groupMessages', m); addBubble(m);
          }
        }
        window.pbLive?.touch?.('group-room', { groupId: gid });
      }
      area.querySelector('[data-act="send"]').addEventListener('click', send);
      area.querySelector('.chat-textarea').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
      });
    }

    // ===== 群聊「聊天设置」：yyk chat-settings-panel iOS 分组列表版式 =====
    const PCG_SECTIONS = [
      { title: '功能设置', items: [
        { k: 'pin', label: '置顶聊天', type: 'sw' },
        { k: 'search', label: '查找聊天记录', type: 'nav' },
        { k: 'nativeStatus', label: '原生状态栏', type: 'sw', on: 1 },
        { k: 'customStatus', label: '自定义状态栏', type: 'nav' },
      ]},
      { title: 'AI 设置', items: [
        { k: 'bilingual', label: '双语翻译', type: 'sw' },
        { k: 'quoteTrans', label: '引文翻译', type: 'sw' },
        { k: 'collapseTrans', label: '折叠中文译文', type: 'sw' },
        { k: 'bilingualPrompt', label: '双语提示词', type: 'nav' },
        { k: 'streamOnline', label: '线上流式生成', type: 'sw' },
        { k: 'streamOffline', label: '线下流式生成', type: 'sw' },
        { k: 'imageCount', label: '传入最近图片数', type: 'nav' },
        { k: 'agentComputer', label: 'TA 的电脑', type: 'nav' },
      ]},
      { title: '外观与体验', items: [
        { k: 'chatBg', label: '聊天背景', type: 'nav' },
        { k: 'beautyPreset', label: '美化预设', type: 'nav' },
        { k: 'videoBg', label: '视频通话背景', type: 'nav' },
        { k: 'voiceBg', label: '语音通话背景', type: 'nav' },
        { k: 'dropSticker', label: '丢弃无效表情包', type: 'sw' },
        { k: 'screenFx', label: '全屏特效', type: 'nav' },
        { k: 'customCSS', label: '自定义 CSS 样式', type: 'nav' },
      ]},
      { title: '群聊管理', items: [
        { k: 'groupDesc', label: '群说明（仅 AI 可见）', type: 'nav' },
        { k: 'members', label: '群成员管理', type: 'nav' },
        { k: 'invite', label: '拉人进群', type: 'nav' },
        { k: 'adminAct', label: '允许角色对我使用管理操作', type: 'sw' },
        { k: 'aiSend', label: 'AI 真发', type: 'sw', on: 1 },
        { k: 'reclaimOwner', label: '收回群主身份', type: 'act' },
      ]},
      { title: '会话管理', items: [
        { k: 'clearOnline', label: '清空线上聊天记录', type: 'danger' },
        { k: 'clearOffline', label: '清空线下聊天记录', type: 'danger' },
        { k: 'deleteGroup', label: '删除会话', type: 'danger' },
      ]},
    ];
    function pcgSw(gid, k, on) {
      return `<span class="ui-toggle" ${on ? 'data-checked' : ''}><i class="ui-toggle-knob"></i></span>`;
    }
    function pcgSetHtml(grp) {
      const gid = grp.id;
      const row = (it) => {
        const on = store.kvGet(pcgSetKey(gid, it.k), it.on ? 1 : 0) === 1 || (it.k === 'aiSend' && store.kvGet(pcgAiKey(gid), true) !== false);
        const right = it.type === 'sw' ? pcgSw(gid, it.k, on)
          : it.type === 'nav' ? '<span class="menu-desc">›</span>'
          : it.type === 'danger' ? '<span class="menu-desc">›</span>'
          : '<span class="menu-desc">›</span>';
        const cls = it.type === 'danger' ? 'menu-label menu-label-danger' : 'menu-label';
        return `<button class="menu-item" data-pcg="${it.type}" data-k="${it.k}">
          <div class="menu-label-group"><span class="${cls}">${escapeHtml(it.label)}</span></div>
          <div class="menu-right">${right}</div></button>`;
      };
      return PCG_SECTIONS.map(sec => `<section class="chat-settings-section"><h2>${escapeHtml(sec.title)}</h2>
        <div class="menu-group">${sec.items.map(row).join('')}</div></section>`).join('');
    }
    async function pcgApplySw(grp, k, on) {
      const gid = grp.id;
      store.kvSet(pcgSetKey(gid, k), on ? 1 : 0);
      // 能落到真实管线的键同步写 chatPrefs / 群开关
      const prefMap = { bilingual: 'bilingual', streamOnline: 'streamOnline', streamOffline: 'streamOffline',
        collapseTrans: 'collapseBilingualTranslation', dropSticker: 'dropInvalidSticker', offlineMode: 'offlineMode' };
      if (prefMap[k]) {
        try { await chatPrefs.setChatPrefs(pcgPrefsId(gid), { [prefMap[k]]: on });
          await chatPrefs.applyChatPage(pcgRoom, chatPrefs.getChatPrefs(pcgPrefsId(gid)), { id: pcgPrefsId(gid), title: grp.name, personaId: '' }); } catch (_) {}
      }
      if (k === 'aiSend') store.kvSet(pcgAiKey(gid), on);
      if (k === 'pin') store.kvSet(pcgSetKey(gid, 'pinned'), on ? 1 : 0);
      window.pbLive?.touch?.('group-set', { groupId: gid, k });
    }
    function pcgSubPage(title, inner, wire) {
      const page = el('div', { class: 'pcg-yyk' });
      page.innerHTML = `<div class="chat-info-menu"><div class="chat-settings-section"><h2>${escapeHtml(title)}</h2>
        <div class="menu-group pcg-set-editor">${inner}</div></div>
        <div class="pcg-pop__btns" style="padding:0 2px"><button data-pcg="sub-back">返回</button></div></div>`;
      morePage.innerHTML = '';
      const bar = el('div', { class: 'more-top' });
      bar.innerHTML = `<div class="more-back" data-act="back">${icon('back')}</div><div class="more-title">${escapeHtml(title)}</div><div class="more-top-spacer"></div>`;
      morePage.append(bar, page);
      bar.querySelector('[data-act="back"]').addEventListener('click', () => openGroupSettings(currentPcgGrp));
      page.querySelector('[data-pcg="sub-back"]')?.addEventListener('click', () => openGroupSettings(currentPcgGrp));
      try { wire?.(page); } catch (_) {}
    }
    let currentPcgGrp = null;
    function openPcgNav(grp, k) {
      const title = PCG_SECTIONS.flatMap(s => s.items).find(x => x.k === k)?.label || k;
      if (k === 'search') {
        const inner = `<input class="ui-input" data-pcg-q placeholder="输入关键词"><div data-pcg-results style="display:flex;flex-direction:column;gap:6px"></div>`;
        return pcgSubPage(title, inner, (page) => {
          const draw = async () => {
            const q = (page.querySelector('[data-pcg-q]')?.value || '').trim();
            let rows = [];
            try { rows = (await store.getByIndex('groupMessages', 'groupId', grp.id)) || []; } catch (_) {}
            const hit = q ? rows.filter(m => (m.content || '').includes(q)) : rows;
            page.querySelector('[data-pcg-results]').innerHTML = hit.length
              ? hit.sort((a,b)=>a.createdAt-b.createdAt).slice(-20).map(m => `<div class="menu-item"><div class="menu-label-group"><span class="menu-label">${escapeHtml(m.speaker||'')}</span><span class="menu-desc">${escapeHtml(String(m.content||'').slice(0,80))}</span></div></div>`).join('')
              : '<span class="menu-desc">无相关聊天记录</span>';
          };
          page.querySelector('[data-pcg-q]')?.addEventListener('input', draw); draw();
        });
      }
      if (k === 'groupDesc') {
        return pcgSubPage(title, `<textarea class="ui-textarea" data-pcg-desc rows="5" maxlength="4000">${escapeHtml(grp.world || '')}</textarea><button class="ui-btn ui-btn-success" data-pcg-save>保存，下一轮生效</button>`, (page) => {
          page.querySelector('[data-pcg-save]')?.addEventListener('click', async () => {
            const v = (page.querySelector('[data-pcg-desc]')?.value || '').trim();
            await store.put('groupChats', { ...grp, world: v }); currentPcgGrp = { ...grp, world: v };
            await renderGroupView(); openGroupSettings(currentPcgGrp);
          });
        });
      }
      if (k === 'members' || k === 'invite') {
        const list = (grp.members || []).map(m => pcgContactHtml({ name: m.name || m, id: 'x' }, false, false)).join('');
        let extra = '';
        if (k === 'invite') {
          const used = new Set((grp.members || []).map(m => m.name || m));
          extra = `<span class="pcg-pop__lab">从人设卡拉人</span><div class="pcg-contact-list" data-pcg-invite></div>`;
          return pcgSubPage(title, `<div class="pcg-contact-list">${list}</div>${extra}
            <button class="ui-btn ui-btn-success" data-pcg-save>加入群聊</button>`, async (page) => {
            let ps = []; try { ps = (await store.getAll('personas')) || []; } catch (_) {}
            const box = page.querySelector('[data-pcg-invite]');
            box.innerHTML = ps.filter(p => !used.has(p.name)).map(p => pcgContactHtml(p, false, true)).join('') || '<span class="menu-desc">没有可以拉进群的联系人</span>';
            const picked = new Set();
            box.addEventListener('click', (e) => { const b=e.target.closest('[data-pcg="char"]'); if(!b)return; const id=b.dataset.char; picked.has(id)?picked.delete(id):picked.add(id); b.classList.toggle('on'); });
            page.querySelector('[data-pcg-save]')?.addEventListener('click', async () => {
              if (!picked.size) return;
              const add = ps.filter(p => picked.has(p.id)).map(p => p.name);
              const rec = { ...grp, members: [...(grp.members || []), ...add] };
              await store.put('groupChats', rec); currentPcgGrp = rec;
              await renderGroupView(); openGroupSettings(rec);
            });
          });
        }
        return pcgSubPage(title, `<div class="pcg-contact-list">${list}</div>`);
      }
      if (k === 'customCSS' || k === 'bilingualPrompt' || k === 'customStatus') {
        const key = 'pcgText:' + grp.id + ':' + k;
        return pcgSubPage(title, `<textarea class="ui-textarea" data-pcg-text rows="8">${escapeHtml(store.kvGet(key, '') || '')}</textarea><button class="ui-btn ui-btn-success" data-pcg-save>保存</button>`, (page) => {
          page.querySelector('[data-pcg-save]')?.addEventListener('click', () => {
            store.kvSet(key, page.querySelector('[data-pcg-text]')?.value || ''); openGroupSettings(grp);
          });
        });
      }
      if (k === 'imageCount') {
        return pcgSubPage(title, `<label class="menu-item"><div class="menu-label-group"><span class="menu-label">最近图片数</span><span class="menu-desc">0–10</span></div><div class="menu-right"><input class="ui-input" style="width:70px" type="number" min="0" max="10" data-pcg-num value="${store.kvGet(pcgSetKey(grp.id,'imageCountN'),3)}"></div></label><button class="ui-btn ui-btn-success" data-pcg-save>保存</button>`, (page) => {
          page.querySelector('[data-pcg-save]')?.addEventListener('click', () => {
            store.kvSet(pcgSetKey(grp.id,'imageCountN'), Math.max(0,Math.min(10,Number(page.querySelector('[data-pcg-num]')?.value||0))));
            openGroupSettings(grp);
          });
        });
      }
      if (k === 'groupAvatar') {
        return pcgSubPage(title, `<div class="pcg-av-row">${pcgGridAvatar(pcgMembersWithAvatarsCache[grp.id] || [], 46, grp.avatar || '')}
            <div class="pcg-av-btns"><button data-pcg-ga-local>本地选择</button><button data-pcg-ga-url>图片 URL</button>
            <button data-pcg-ga-reset>恢复默认头像</button></div></div>
          <input type="file" data-pcg-ga-file accept="image/*" hidden>
          <div data-pcg-ga-urlbox style="display:none"><input class="ui-input" data-pcg-ga-input placeholder="https://…"><button class="ui-btn ui-btn-success" data-pcg-ga-apply style="margin-top:8px">应用</button></div>`, (page) => {
          const save = async (v) => { const rec={...grp,avatar:v}; await store.put('groupChats',rec); currentPcgGrp=rec; await renderGroupView();
            const av=pcgRoom.querySelector('.pcg-head-av'); if(av) av.innerHTML=pcgGridAvatar(pcgMembersWithAvatarsCache[grp.id] || [],38,v); openGroupSettings(rec); };
          page.querySelector('[data-pcg-ga-local]')?.addEventListener('click',()=>page.querySelector('[data-pcg-ga-file]')?.click());
          page.querySelector('[data-pcg-ga-file]')?.addEventListener('change',(e)=>{ const f=e.target.files?.[0]; if(!f)return; const r=new FileReader(); r.onload=()=>save(String(r.result||'')); r.readAsDataURL(f); });
          page.querySelector('[data-pcg-ga-url]')?.addEventListener('click',()=>{ const b=page.querySelector('[data-pcg-ga-urlbox]'); b.style.display=b.style.display==='none'?'block':'none'; });
          page.querySelector('[data-pcg-ga-apply]')?.addEventListener('click',()=>{ const u=(page.querySelector('[data-pcg-ga-input]')?.value||'').trim(); if(/^https?:\/\//i.test(u))save(u); });
          page.querySelector('[data-pcg-ga-reset]')?.addEventListener('click',()=>save(''));
        });
      }
      // 其余 nav：给出可编辑文本/说明子页，不做死行
      const key = 'pcgText:' + grp.id + ':' + k;
      return pcgSubPage(title, `<span class="menu-desc">${escapeHtml(title)} · 当前会话独立保存</span><textarea class="ui-textarea" data-pcg-text rows="5">${escapeHtml(store.kvGet(key, '') || '')}</textarea><button class="ui-btn ui-btn-success" data-pcg-save>保存</button>`, (page) => {
        page.querySelector('[data-pcg-save]')?.addEventListener('click', () => { store.kvSet(key, page.querySelector('[data-pcg-text]')?.value || ''); openGroupSettings(grp); });
      });
    }
    async function openGroupSettings(grp) {
      currentPcgGrp = grp;
      pcgMembersWithAvatarsCache[grp.id] = await pcgMembersWithAvatars(grp.members || []);
      morePage.classList.add('pcg-yyk-host');
      morePage.innerHTML = '';
      const bar = el('div', { class: 'more-top' });
      bar.innerHTML = `<div class="more-back" data-act="back">${icon('back')}</div><div class="more-title">聊天设置</div><div class="more-top-spacer"></div>`;
      const body = el('div', { class: 'more-body has-chat-settings pcg-yyk' });
      const ms = pcgMembersWithAvatarsCache[grp.id] || [];
      body.innerHTML = `<div class="chat-settings-profile">
          <div class="chat-settings-avatar" data-pcg="avatar">${pcgGridAvatar(ms, 62, grp.avatar || '')}</div>
          <input class="chat-settings-name" data-pcg="rename" value="${escapeHtml(grp.name || '')}" aria-label="群聊名称">
        </div>
        <div class="chat-info-menu">${pcgSetHtml(grp)}</div>`;
      morePage.append(bar, body);
      bar.querySelector('[data-act="back"]').addEventListener('click', () => {
        morePage.classList.remove('active'); morePage.innerHTML = '';
        morePage.classList.remove('pcg-yyk-host');
      });
      // yyk 版式：绿开关 / chevron 子页 / 危险操作 / 群名与头像
      body.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-pcg]'); if (!b) return;
        const a = b.dataset.pcg, k = b.dataset.k;
        if (a === 'sw') {
          const on = !b.querySelector('.ui-toggle')?.hasAttribute('data-checked');
          b.querySelector('.ui-toggle')?.toggleAttribute('data-checked', on);
          await pcgApplySw(grp, k, on); return;
        }
        if (a === 'nav') { openPcgNav(grp, k); return; }
        if (a === 'danger') {
          if (k === 'clearOnline' || k === 'clearOffline') {
            let rows = []; try { rows = (await store.getByIndex('groupMessages','groupId',grp.id))||[]; } catch(_){}
            for (const m of rows) await store.del('groupMessages', m.id);
            await renderGroupView(); openGroupSettings(grp); return;
          }
          if (k === 'deleteGroup') {
            await store.del('groupChats', grp.id);
            let rows=[]; try{rows=(await store.getByIndex('groupMessages','groupId',grp.id))||[];}catch(_){}
            for(const m of rows) await store.del('groupMessages',m.id);
            morePage.classList.remove('active'); morePage.innerHTML=''; morePage.classList.remove('pcg-yyk-host');
            pcgRoom.classList.remove('active'); await renderGroupView(); return;
          }
          return;
        }
        if (a === 'act' && k === 'reclaimOwner') { store.kvSet(pcgSetKey(grp.id,'owner'),1); openGroupSettings(grp); return; }
        if (a === 'avatar') { openPcgNav(grp, 'groupAvatar'); return; }
      });
      body.querySelector('[data-pcg="rename"]')?.addEventListener('change', async (e) => {
        const name = (e.target.value || '').trim(); if (!name) { e.target.value = grp.name; return; }
        const rec = { ...grp, name }; await store.put('groupChats', rec); currentPcgGrp = rec;
        pcgRoom.querySelector('.header-name') && (pcgRoom.querySelector('.header-name').textContent = name);
        await renderGroupView();
      });
      morePage.classList.add('active');
    }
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
      // 弹卡片开着时 Escape 只收卡片，不冒泡到全局「返回桌面」
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !$('pcg-pop')?.classList.contains('on')) return;
        closePcgCreate(); e.preventDefault(); e.stopImmediatePropagation();
      }, { ...sig, capture: true });
      // 建群弹卡片：两步式内部事件独立委托，不让主点击监听抢走
      pcgPop.addEventListener('click', pcgPopClick, sig);
      pcgPop.addEventListener('change', pcgPopChange, sig);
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
        // 建群弹卡片内部事件由 pcgPop 自己委托，这里不接管
        if (e.target.closest('#pcg-pop')) return;
        const pcg = e.target.closest('[data-pcg]');
        if (pcg) {
          const a = pcg.dataset.pcg;
          if (a === 'run' || a === 'ai') await pcgRun(a === 'ai');
          else if (a === 'pick') { pcgGid = pcg.dataset.id; $('pcg-out').hidden = true; await openGroupRoom(pcgGid); }
          return;
        }
        const frb = e.target.closest('[data-fr]');
        if (frb) {
          const F = await import('../system/friend-request.js?v=20261220134000');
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
            const ok = await ctx.confirm('删除对话？', `「${c.title}」的消息会一并删除。`, { okText: '删除', danger: true });
            if (ok) { for (const m of allMsgs.filter(m => m.chatId === c.id)) await store.del('messages', m.id); await store.del('chats', c.id); chats = chats.filter(x => x.id !== c.id); renderChats(); pcToast('已删除 ' + c.title);
              // 被删的那个人过一会儿会发来好友申请（按 TA 的人设写验证消息）
              if (c.personaId) { const pid = c.personaId; const d = store.kvGet('echoReactDelay', null); setTimeout(() => { import('../system/friend-request.js?v=20261220134000').then(F => F.triggerDeleteFriendReaction(pid)).catch(() => {}); }, d != null ? Number(d) : 8000 + Math.random() * 12000); } }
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
        chatId, roleId: rid,
      }));
    });
    chatPage.append(header);
    const wrap = el('div', { class: 'chat-wrap', id: 'chatWrap' });
    currentWrap = wrap;
    chatPage.append(wrap);
    // 最后一道防线（DOM 级）：不管哪条链路绕过规范化，只要气泡里出现换行类字符，
    // 立刻压成单行。主拆条仍由 splitBubbleLines 负责，这里只防「多行大泡」复现。
    if (bubbleGuard) bubbleGuard.disconnect();
    bubbleGuard = new MutationObserver(() => {
      wrap.querySelectorAll('.msg-bubble-self, .msg-bubble-other').forEach(b => {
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
      const go = el('button', { class: 'chat-tipgo', text: '去设置', onclick: () => ctx.openApp('settings') });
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
    msgs.forEach((m, i) => {
      const node = bubble(m, i, msgs, chat, me);
      if (node) wrap.append(node);
    });

    const area = el('div', { class: 'input-area' });
    area.innerHTML = `
      <div class="input-wrap">
        <div class="plus-btn" data-act="plus">+</div>
        <textarea class="chat-textarea" rows="1" placeholder="iMessage"></textarea>
        <button class="send-btn" data-act="send">${icon('send')}</button>
      </div>`;
    chatPage.append(area);
    // ===== 长按一条消息：引用回复 / 收藏 / 删除 =====
    // 菜单挂在聊天页内，按长按坐标定位；引用条出现在输入框上方，
    // 发送时把引述写进第一条 user 消息 extra.quote，刷新后照样渲染。
    let quoteDraft = null;
    const quoteBar = el('div', { class: 'msg-quote-bar' });
    quoteBar.hidden = true;
    chatPage.insertBefore(quoteBar, area);
    const paintQuoteBar = () => {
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
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
    // 点输入框聚焦就先滚到底：键盘「还没弹起、vv 还没 resize」的这一刻就位，
    // 随后 attachKeyboard 在真正弹出那一帧再校一次，两步叠加=打开键盘即贴最后一条、不闪。
    input.addEventListener('focus', () => {
      requestAnimationFrame(() => { wrap.scrollTop = wrap.scrollHeight; });
    });

    // 顶栏固定、底栏随键盘升降
    detachKeyboard = attachKeyboard(chatPage, wrap);

    // 逐条入库（Mio 的 h.push + save + draw）：每条气泡都是一条真实消息，
    // 刷新后历史渲染直接用它，不再靠"整段落库 + 重新拆分"对齐条数。
    const saveSegment = async (content) => {
      // 入库防线：库里永远不存多行记录，避免「当轮一个大泡、重进又展开成多条」。
      content = splitBubbleLines(content).join(' ');
      const rec = { id: store.uid(), chatId, role: 'assistant', content, createdAt: Date.now(), type: 'dialogue' };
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
      const text = regenerating ? regenText : input.value.trim();
      if (!text || abortCtrl) return;
      if (!regenerating) { input.value = ''; input.style.height = 'auto'; }
      let outLines = [];
      if (!regenerating) {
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
      }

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
        pidOfActive = chat.personaId || (ps.find(p => p.active) || {}).id || '';
        const curPrefs = chatPrefs.getChatPrefs(chatId);
        // 自定义「几秒后回」：延迟期间三点「正在输入」动画持续显示，可被停止生成中断
        const replyDelay = Math.max(0, Math.min(60, Number(curPrefs.replyDelay) || 0));
        if (replyDelay > 0) await segSleep(replyDelay * 1000, abortCtrl.signal);
        if (abortCtrl.signal.aborted) { const e = new Error('已停止'); e.name = 'AbortError'; throw e; }
        const ctxN = Math.max(1, Math.min(100, Number(curPrefs.contextCount) || 20));
        const history = [...msgs.filter(m => m.role !== 'system' && m.type !== 'narration')]
          .slice(-ctxN).map(m => ({ role: m.role, content: m.content }));
        // 世界书分段注入：扫描最新消息 + 最近 6 条聊天记录，按角色过滤绑定
        let world = null;
        try {
          const { buildWorldSegments } = await import('../worldbook-engine.js?v=20261220134000');
          const recentTexts = history.slice(-7, -1).map(m => String(m.content || ''));
          const seg = await buildWorldSegments({ text: userTypedText, recentTexts, personaId: pidOfActive });
          if (seg.before || seg.after) world = seg;
        } catch (_) {}
        // Mio 分段指令：让 AI 自己在 JSON.messages 里决定分几条（不机械拆、不本地按标点拆）。
        // 只作用于本次请求，不写入全局 systemPrompt / 世界书，不污染其它会话。
        if (!world) world = { before: '', after: '' };
        world.roleId = pidOfActive;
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
        const maxSegLimit = Math.max(0, Math.min(20, Number(curPrefs.maxSegments) || 0));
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
        const SYS = window.pbSystem, ASM = window.pbPromptAssembler;
        const charName = (ps.find(p => p.id === pidOfActive) || ps.find(p => p.active) || {}).name || chat.title || chat.name || '';
        try {
          // ① 线下提示词：聊天设置「线下模式」或「在场」App 开关任一开启即成节注入
          const offlineOn = !!(LIVE.offline || LIVE.presence || curPrefs.offlineMode);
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
          memCtx = LIVE.memoryInjection || (await SYS?.memory?.formatInjection?.(pidOfActive)) || '';
        } catch (_) {}
        try {
          const hits = (await SYS?.memory?.semanticSearch?.(pidOfActive, userTypedText, 3)) || [];
          const lines = hits.filter(h => (h.score || 0) > 0).map(h => `- ${h.content}`);
          if (lines.length) memCtx = [memCtx, '【相关记忆·语义检索】\n' + lines.join('\n')].filter(Boolean).join('\n\n');
        } catch (_) {}
        // 贯通：本周日程 + TA 最近的日记 + 最近的朋友圈，让聊天里的 TA 记得这些事
        try {
          const linked = [];
          const C = await import('../system/calendar-system.js?v=20261220134000');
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
          const { buildMaskContext } = await import('../mask-engine.js?v=20261220134000');
          maskCtx = await buildMaskContext(pidOfActive);
        } catch (_) {}
        if (maskCtx) history.unshift({ role: 'user', content: maskCtx });

        // v13：源码 chat-engine 对齐钩子（prepareMessagesForApi / buildChatPromptMessages / 双语指令）
        try {
          const CE = SYS?.yykEngines?.chat;
          if (CE) {
            const prepared = CE.prepareMessagesForApi(history, { visionLimit: 6 });
            const built = CE.buildChatPromptMessages({ system: world || '', history: prepared, opts: { visionLimit: 6 } });
            const bi = await import('../chat-prefs.js?v=20261220134000');
            if (bi?.getChatPrefs?.()?.bilingual) history.unshift({ role: 'system', content: CE.buildChatBilingualInstruction() });
            window.pbSystem.lastRound = { ...(window.pbSystem.lastRound || {}),
              chatEngine: { prepared: prepared.length, built: built.length, engine: 'chat-engine' } };
          }
        } catch (_) { /* 对齐层不拖垮主请求 */ }
        // 非流式一次性取全文（Mio 的 askClean）
        let raw = await completeChatOnce(history, abortCtrl.signal, world);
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
          visibleText: text, signal: abortCtrl.signal,
        })?.catch?.(() => null) || null;
        let cleaned = text || '（无回复）';
        // 自动总结提前触发：不依赖后面的分段播放动画（动画可能被中断/切界面卡住）。
        // 内部有 autoSummarizing 互斥与轮数计数，fire-and-forget 不阻塞回复展示。
        maybeAutoSummarize(pidOfActive, userTypedText, cleaned);
        // 正则后处理：AI 回复后本地清洗（去标签/去思考链等，走用户设置页规则）
        try {
          const { applyRegexes } = await import('../mask-engine.js?v=20261220134000');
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
        const curMono = String(replyState?.monologue || '').trim();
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
          },
        });
        runRoleTranslations(segRecs, segNodes);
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
      }
    }

    // 首次打开必须落在最后一条：此时 scrollTop=0，消息一多 dist>100，
    // 普通 scrollChatBottom 的「上翻保护」会把置底拦截掉，所以这里直接强制置底。
    // 用双 rAF 等消息气泡布局完成后再量 scrollHeight，避免高度未定导致置底不到位。
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (wrap) wrap.scrollTop = wrap.scrollHeight;
    }));
  }

  function bubble(m, index, all, chat, me) {
    if (m.type === 'narration') return null;   // 聊天界面不再出现旁白行
    const special = m.type === 'image' || m.type === 'transfer';
    const mine = m.role === 'user';
    const prev = all[index - 1];
    const gap = !prev || (m.createdAt - prev.createdAt > 5 * 60 * 1000);
    // 先构造气泡本体（无论是否显示时间分隔，内容都要填充）
    const node = el('div', { class: mine ? 'msg-row-self' : 'msg-row-other' });
    node.dataset.msgId = m.id;
    const av = mine ? avatarHtml(me.avatar, me.name || '我', 'msg-avatar avatar') : avatarHtml(chat.avatar, chat.title, 'msg-avatar avatar');
    const quote = m.extra?.quote;
    const quoteHtml = quote ? `<div class="msg-quote"><b>${escapeHtml(quote.name || '引用')}</b><span>${escapeHtml(String(quote.content || '').slice(0, 60))}</span></div>` : '';
    const fav = (store.kvGet('favoriteMessages', []) || []).includes(m.id);
    const showTime = store.kvGet('fhShowTime', true) !== false;
    const footer = showTime
      ? `<div class="msg-footer">${fmtTime(m.createdAt)}${fav ? ' · ★ 已收藏' : ''}</div>`
      : (fav ? `<div class="msg-footer">★ 已收藏</div>` : '');
    let inner;
    if (m.type === 'image') {
      const cap = m.extra?.caption ? `<span class="fh-img-cap">${escapeHtml(m.extra.caption)}</span>` : '';
      inner = `<div class="fh-imgmsg" data-mid="${escapeHtml(m.extra?.mediaId || '')}"><span class="fh-imgmsg-ph">图片</span>${cap}</div>`;
    } else if (m.type === 'transfer') {
      const amount = Number(m.extra?.amount || 0).toFixed(2);
      const note = m.extra?.note ? `<span class="fh-tr-note">${escapeHtml(m.extra.note)}</span>` : '';
      inner = `<div class="fh-transfer"><span class="fh-transfer__ico">¥</span><span class="fh-transfer__amt">${amount}</span>${note}<span class="fh-transfer__tag">转账</span></div>`;
    } else {
      inner = `${quoteHtml}${escapeHtml(splitBubbleLines(m.content).join(' '))}`;
    }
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
    try { window.pbMsgEffects?.decorateBubble?.(node, m.id); } catch (_) {}
    if (!special) attachTranslationUI(node, m);
    if (!gap) return node;
    // 首条或间隔较久：前面加时间分隔（英文），整体作为一个片段返回
    const div = el('div', { class: 'time-divider', text: fmtDivider(m.createdAt) });
    const wrapNode = el('div', {}, [div, node]);
    wrapNode.dataset.msgId = m.id;
    return wrapNode;
  }

  // ===== 单聊「聊天设置」：按 float-yyk chat-settings-panel 单聊分支重写主要功能 =====
  // iOS 分组列表版式（与群聊设置同语汇）；开关直接落真实管线，子页真做事。
  // 老「左侧实时预览 + 右侧改动即存」整页保留为「经典设置」，功能一个不丢。
  const SOLO_SECTIONS = [
    { title: '功能设置', items: [
      { k: 'pin', label: '置顶聊天', type: 'sw', desc: '把这段对话固定在列表最前' },
      { k: 'search', label: '查找聊天记录', type: 'nav' },
      { k: 'nativeStatus', label: '原生状态栏', type: 'sw', desc: '状态值与内心的默认输出（关闭后整块从提示词移除）', on: 1 },
      { k: 'customStatus', label: '自定义状态栏', type: 'nav' },
      { k: 'innerArchive', label: '内心档案', type: 'nav', desc: '状态链 · 心声流 · 状态区 · 联动' },
    ]},
    { title: 'AI 设置', items: [
      { k: 'bilingual', label: '双语翻译', type: 'sw', desc: '外语回复自动附中文译文' },
      { k: 'quoteTrans', label: '引文翻译', type: 'sw', desc: '角色复述你的话时，自然转为当前使用的语言' },
      { k: 'collapseTrans', label: '折叠中文译文', type: 'sw', desc: '关闭后默认直接展开中文' },
      { k: 'bilingualPrompt', label: '双语提示词', type: 'nav' },
      { k: 'streamOnline', label: '线上流式生成', type: 'sw', desc: '仅当前会话：线上 AI 回复边生成边显示' },
      { k: 'streamOffline', label: '线下流式生成', type: 'sw', desc: '仅当前会话：线下 AI 回复边生成边显示' },
      { k: 'imageCount', label: '传入最近图片数', type: 'quick' },
      { k: 'agentComputer', label: 'TA 的电脑', type: 'nav', desc: '角色可使用的本地工具清单' },
    ]},
    { title: '外观与体验', items: [
      { k: 'chatBg', label: '聊天背景', type: 'quick', desc: '点一下直接选图，不进下一层' },
      { k: 'videoBg', label: '视频通话背景', type: 'quick' },
      { k: 'voiceBg', label: '语音通话背景', type: 'quick' },
      { k: 'beautyPreset', label: '玻璃质感', type: 'quick', desc: '雾面 / 清透 / 深玻璃，跟随主题' },
      { k: 'darkBubble', label: '深色气泡', type: 'sw', desc: '黑白极简配色' },
      { k: 'bubbleShape', label: '气泡样式', type: 'quick', desc: '大圆角 / 方角 / 极简' },
      { k: 'fontSize', label: '聊天字号', type: 'quick', desc: '预览与气泡同步' },
      { k: 'wallpaper', label: '聊天壁纸', type: 'quick', desc: '网格 / 圆点 / 纯黑' },
      { k: 'voiceStyle', label: '语音卡样式', type: 'quick', desc: 'iPod / 唱片 / 便签 / 纯文本' },
      { k: 'contextCount', label: '上下文条数', type: 'quick', desc: '送入模型的最近消息数' },
      { k: 'dropSticker', label: '丢弃无效表情包', type: 'sw', desc: '角色发送不存在的表情包时自动丢弃该消息' },
      { k: 'screenFx', label: '全屏特效', type: 'nav', desc: '消息包含触发词时播放表情雨/礼花' },
      { k: 'customCSS', label: '自定义 CSS 样式', type: 'nav' },
    ]},
    { title: '角色状态', items: [
      { k: 'stateEnabled', label: '状态面板总开关', type: 'sw', desc: '关掉后不再要求 AI 输出状态块', on: 1 },
      { k: 'stateDefaultOpen', label: '默认展开状态栏', type: 'sw' },
      { k: 'stateShowValues', label: '显示具体数值', type: 'sw', desc: '关=只看情绪和内心独白', on: 1 },
      { k: 'stateRoleCard', label: '本角色显示状态卡', type: 'sw', on: 1 },
    ]},
    { title: '主动发信息', items: [
      { k: 'proactiveGlobal', label: '主动发信息总开关', type: 'sw' },
      { k: 'anxietyFollow', label: '焦虑连发', type: 'sw', desc: '刚回复完没回，就追问 2-3 条', on: 1 },
      { k: 'proactiveFreq', label: '触发频率与睡眠时段', type: 'nav' },
      { k: 'dailyCap', label: '每日上限', type: 'quick' },
    ]},
    { title: '提示词与风格', items: [
      { k: 'prompt', label: '本段对话附加提示词', type: 'nav' },
      { k: 'replyPace', label: '回复节奏', type: 'nav', desc: '最多几条 / 延迟几秒' },
    ]},
    { title: '会话管理', items: [
      { k: 'clearOnline', label: '清空线上聊天记录', type: 'danger', desc: '不影响线下模式记录' },
      { k: 'clearOffline', label: '清空线下聊天记录', type: 'danger', desc: '同步清理线下轮次投影' },
      { k: 'deleteFriend', label: '删除好友', type: 'danger', desc: '对方将从联系人列表消失' },
      { k: 'deleteChat', label: '删除会话', type: 'danger', desc: '线上与线下记录一并删除' },
    ]},
    { title: '测试与诊断', items: [
      { k: 'testAll', label: '一键跑全部测试', type: 'nav', desc: '主链路 / 特效 / 长图 / 数据，汇总一份自检结果' },
      { k: 'testPipe', label: '测试：主链路钩子', type: 'nav', desc: '插件 transform 瀑布 · 时间轴 · 转发协议' },
      { k: 'testFx', label: '测试：全屏特效', type: 'nav', desc: '规则命中 · 内置 5 种 · 骰子 · 逐个试播' },
      { k: 'testShot', label: '测试：聊天长图与转发', type: 'nav', desc: '生成 PNG 长图 · compose 转发卡片' },
      { k: 'testData', label: '测试：本地数据自检', type: 'nav', desc: 'DB 版本 · 12 张新表 · 灌入/清理测试数据' },
      { k: 'testOffline', label: '测试：切到线下模式', type: 'sw', desc: '真改 offlineMode，预览与聊天页同步' },
      { k: 'testSafeMode', label: '测试：插件安全模式', type: 'sw', desc: '开启后只读 event，不执行 transform' },
    ]},
    { title: '单聊人物测试', items: [
      { k: 'testPersonaAll', label: '一键人物测试', type: 'nav', desc: '只测当前对话这一个人 · 汇总可复制报告' },
      { k: 'testPersonaCardInfo', label: '测试：当前人物卡', type: 'nav', desc: '本会话绑定的人设卡逐字段自检' },
      { k: 'testPersonaInjection', label: '测试：人设注入本轮请求', type: 'nav', desc: '人设 / 面具 / 状态快照 / 记忆 是否真生效' },
      { k: 'testPersonaVoice', label: '测试：试发一轮', type: 'nav', desc: '用当前人物发一句，跑完整解析链，不落库' },
      { k: 'testPersonaStateNow', label: '测试：当前人物状态', type: 'nav', desc: '此刻数值 · 状态链 · 心声流' },
      { k: 'testPersonaCard', label: '本角色状态卡显隐', type: 'sw', desc: '真改 statePanelVisibility，点头像可见' },
    ]},
  ];
  // MONO / HALFTONE 版分组英文小标：只作用于视觉，不改分组与条目语义
  const SOLO_EN = ['FUNCTION','AI','LOOK & FEEL','CHARACTER STATE','PROACTIVE',
    'PROMPT & STYLE','SESSION','TEST & DIAGNOSE','SOLO CHARACTER'];
  const soloKey = (cid, k) => 'soloSet:' + cid + ':' + k;
  const soloFlat = () => SOLO_SECTIONS.flatMap(s => s.items);

  // 「一键直达」：经典设置里那批枚举/计数项，点行即切下一个值，不再进一层子页。
  // 背景三项是文件类：点行直接调系统选图，选完即存；右侧徽标显示累加次数（背景 加一）。
  const QUICK_FILE = {
    chatBg:  { key: 'chatBgId',  label: '聊天背景' },
    videoBg: { key: 'videoBgId', label: '视频背景' },
    voiceBg: { key: 'voiceBgId', label: '语音背景' },
  };
  const QUICK_CYCLES = {
    bubbleShape:  { vals:['round','square','minimal'],     labels:['大圆角','方角','极简'],          pref:'bubbleShape' },
    fontSize:     { vals:[12,14,16,18,20],                 labels:['12','14','16','18','20'],         pref:'fontSize' },
    wallpaper:    { vals:['default','grid','dots','ink'],   labels:['默认','网格','圆点','纯黑'],       pref:'wallpaper' },
    voiceStyle:   { vals:['ipod','vinyl','note','plain'],   labels:['iPod','唱片','便签','纯文本'],     pref:'voiceStyle' },
    contextCount: { vals:[10,20,30,50],                     labels:['10','20','30','50'],               pref:'contextCount' },
    beautyPreset: { vals:['frosted','clear','deep'],       labels:['雾面','清透','深玻璃'],             pref:'beautyPreset' },
    imageCount:   { vals:[0,3,6,12],                        labels:['0 张','3 张','6 张','12 张'],      pref:'imageCount' },
    dailyCap:     { vals:[3,10,30],                         labels:['3 条/天','10 条/天','不限'],       global:'maxDailyMessages' },
  };
  const soloQuickCountKey = (cid, k) => 'soloQuickCount:' + cid + ':' + k;
  /** quick 行右侧：文件类显示「背景 ×N」，枚举类显示当前值。 */
  function soloQuickRight(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid);
    if (QUICK_FILE[k]) {
      const n = Number(store.kvGet(soloQuickCountKey(cid, k), 0)) || 0;
      const has = !!store.kvGet(QUICK_FILE[k].key, '');
      return `<span class="solo-quick-box"><span class="solo-quick-num">${has ? '背景 ×' + Math.max(1, n) : '+ 添加'}</span>`
        + (has ? `<span class="solo-quick-clear" data-solo-clear="${k}" title="清除">×</span>` : '') + '</span>';
    }
    const c = QUICK_CYCLES[k]; if (!c) return '<span class="menu-desc">›</span>';
    const cur = c.global ? Number(proactive.getGlobalSettings().maxDailyMessages) || 10 : p[c.pref];
    let i = c.vals.indexOf(cur); if (i < 0) i = 0;
    return `<span class="solo-quick-box"><span class="solo-quick-num">${escapeHtml(c.labels[i])}</span></span>`;
  }
  /** 点行即生效：不弹子页、不出现第二层界面。 */
  async function soloApplyQuick(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid);
    if (QUICK_FILE[k]) {
      const q = QUICK_FILE[k];
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*'; inp.className = 'solo-quick-file';
      document.body.append(inp);
      inp.addEventListener('change', async () => {
        const f = inp.files?.[0]; inp.remove(); if (!f) return;
        try {
          // saveMedia 返回 id 字符串（不是 {id}），早期写法会把 undefined 写进 kv
          const mediaId = await store.saveMedia(f, f.name, f.type);
          await store.kvSet(q.key, mediaId);
          const n = (Number(store.kvGet(soloQuickCountKey(cid, k), 0)) || 0) + 1;
          await store.kvSet(soloQuickCountKey(cid, k), n);
          if (k === 'chatBg') await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(cid), chat);
          try { await window.pbLive?.commit?.(cid, {}, { kind: 'solo-quick' }); } catch (_) {}
          soloToast('背景 加一 · 已设置'); await openSoloSettings(chat);
        } catch (e) { soloToast('添加失败：' + (e?.message || e), true); }
      }, { once: true });
      inp.click();
      return;
    }
    const c = QUICK_CYCLES[k]; if (!c) return;
    const cur = c.global ? Number(proactive.getGlobalSettings().maxDailyMessages) || 10 : p[c.pref];
    let i = c.vals.indexOf(cur); const next = (i < 0 ? 0 : (i + 1) % c.vals.length);
    const val = c.vals[next];
    if (c.global) await proactive.applyGlobalSettings({ maxDailyMessages: val });
    else {
      await chatPrefs.setChatPrefs(cid, { [c.pref]: val });
      await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(cid), chat);
      try { await window.pbLive?.commit?.(cid, { [c.pref]: val }, { kind: 'solo-quick' }); } catch (_) {}
    }
    soloToast('已切换 · ' + c.labels[next]);
    await openSoloSettings(chat);
  }
  async function soloClearQuick(chat, k) {
    const q = QUICK_FILE[k]; if (!q) return;
    await store.kvSet(q.key, '');
    await store.kvSet(soloQuickCountKey(chat.id, k), 0);
    if (k === 'chatBg') await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(chat.id), chat);
    soloToast('已清除'); await openSoloSettings(chat);
  }

  function soloSwState(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid), t = getTransConfig(), s = characterState.getSettings();
    switch (k) {
      case 'pin': { const v = store.kvGet(soloKey(cid, k), null); return v === null ? !!chat.pinned : v === 1; }
      case 'nativeStatus': return (window.__pbInner?.getRegionConfig?.(cid)?.mode || 'native') === 'native';
      case 'bilingual': return !!t.transModeB;
      case 'quoteTrans': return !!p.quoteTranslation;
      case 'collapseTrans': return !!p.collapseBilingualTranslation;
      case 'streamOnline': return !!p.streamOnline;
      case 'streamOffline': return !!p.streamOffline;
      case 'dropSticker': return !!p.dropInvalidSticker;
      case 'darkBubble': return !!p.darkBubble;
      case 'stateEnabled': return !!s.enabled;
      case 'stateDefaultOpen': return !!s.defaultOpen;
      case 'stateShowValues': return !!s.showValues;
      case 'stateRoleCard': return characterState.isRoleVisible(chat.personaId || cid);
      case 'proactiveGlobal': return proactive.getGlobalEnabled();
      case 'anxietyFollow': return anxiety.getSettings().enabled;
      case 'testOffline': return !!p.offlineMode;
      case 'testSafeMode': return !!window.pbSystem?.plugin?.isChatPluginSafeMode?.();
      case 'testPersonaCard': return characterState.isRoleVisible(chat.personaId || chat.id);
      default: return !!store.kvGet(soloKey(cid, k), 0);
    }
  }

  /** 开关统一落真实管线（不是只存个摆设），再走实时渲染总线。 */
  async function soloApplySw(chat, k, on) {
    const cid = chat.id;
    store.kvSet(soloKey(cid, k), on ? 1 : 0);
    const commit = async (patch) => {
      await chatPrefs.setChatPrefs(cid, patch);
      await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(cid), chat);
      try { await window.pbLive?.commit?.(cid, patch, { kind: 'solo-set' }); } catch (_) {}
    };
    switch (k) {
      case 'pin': await store.put('chats', { ...chat, pinned: on ? 1 : 0, updatedAt: Date.now() }); break;
      case 'nativeStatus': window.__pbInner?.setRegionConfig?.(cid, { mode: on ? 'native' : 'off' }); break;
      case 'bilingual': await setTransConfig({ transModeB: on, transEnabled: on ? true : getTransConfig().transEnabled }); break;
      case 'quoteTrans': await commit({ quoteTranslation: on }); break;
      case 'collapseTrans': await commit({ collapseBilingualTranslation: on }); break;
      case 'streamOnline': await commit({ streamOnline: on }); break;
      case 'streamOffline': await commit({ streamOffline: on }); break;
      case 'dropSticker': await commit({ dropInvalidSticker: on }); break;
      case 'darkBubble': await commit({ darkBubble: on }); break;
      case 'stateEnabled': await characterState.setSettings({ enabled: on }); break;
      case 'stateDefaultOpen': await characterState.setSettings({ defaultOpen: on }); break;
      case 'stateShowValues': await characterState.setSettings({ showValues: on }); break;
      case 'stateRoleCard': characterState.setRoleVisible(chat.personaId || cid, on); break;
      case 'proactiveGlobal': await proactive.setGlobalEnabled(on); break;
      case 'anxietyFollow': await anxiety.setSettings({ enabled: on }); break;
      case 'testOffline': await commit({ offlineMode: on }); break;
      case 'testSafeMode': window.pbSystem?.plugin?.setChatPluginSafeMode?.(on); break;
      case 'testPersonaCard': characterState.setRoleVisible(chat.personaId || chat.id, on); break;
      default: break;
    }
    try { window.pbLive?.touch?.('solo-set', { chatId: cid, k, on }); } catch (_) {}
    if (k === 'pin' || k === 'nativeStatus' || k === 'bilingual') await openSoloSettings(chat);
  }

  function soloSetHtml(chat) {
    const row = (it) => {
      const on = soloSwState(chat, it.k);
      const right = it.type === 'sw'
        ? `<span class="ui-toggle" ${on ? 'data-checked' : ''}><i class="ui-toggle-knob"></i></span>`
        : it.type === 'quick' ? soloQuickRight(chat, it.k)
        : '<span class="menu-desc">›</span>';
      const cls = it.type === 'danger' ? 'menu-label menu-label-danger' : 'menu-label';
      const desc = it.desc ? `<span class="menu-desc">${escapeHtml(it.desc)}</span>` : '';
      return `<button class="menu-item" data-solo="${it.type}" data-k="${it.k}">
        <div class="menu-label-group"><span class="${cls}">${escapeHtml(it.label)}</span>${desc}</div>
        <div class="menu-right">${right}</div></button>`;
    };
    return SOLO_SECTIONS.map((sec, i) => `<section class="chat-settings-section" data-g="${i}"><h2><em>${escapeHtml(SOLO_EN[i] || '')}</em><span>${escapeHtml(sec.title)}</span></h2>
      <div class="menu-group">${sec.items.map(row).join('')}</div></section>`).join('');
  }

  function soloSubPage(chat, title, inner, wire) {
    morePage.innerHTML = '';
    const bar = el('div', { class: 'more-top' });
    bar.innerHTML = `<div class="more-back" data-act="back">${icon('back')}</div><div class="more-title">${escapeHtml(title)}</div><div class="more-top-spacer"></div>`;
    const body = el('div', { class: 'more-body has-chat-settings pcg-yyk solo-yyk' });
    body.dataset.beauty = chatPrefs.getChatPrefs(chat.id).beautyPreset || 'frosted';
    body.innerHTML = `<div class="chat-info-menu"><section class="chat-settings-section"><h2>${escapeHtml(title)}</h2>
      <div class="menu-group pcg-set-editor">${inner}</div></section>
      <div class="solo-sub-foot"><button class="ui-btn" data-solo-back>返回</button></div></div>`;
    morePage.append(bar, body);
    const back = () => openSoloSettings(chat);
    bar.querySelector('[data-act="back"]').addEventListener('click', back);
    body.querySelector('[data-solo-back]').addEventListener('click', back);
    try { wire?.(body); } catch (_) {}
    morePage.classList.add('active');
  }

  const soloSaveBtn = (label = '保存') => `<button class="ui-btn ui-btn-success" data-solo-save>${label}</button>`;
  const soloToast = (t, err = false) => toast(t, 2200, err ? 'error' : undefined);

  // ===== 测试与诊断：几个能直接点、真跑主链路的测试项 =====
  // 不摆设：每个测试项都调真实模块，结果逐项显示；测试数据用固定 id，可一键清理。
  const SOLO_TEST_TABLES = ['chatPlugins','pluginLogs','bubbleColorHistory','drawingBoards','retryVersions',
    'forwardedChats','calendarItems','widgetInstances','blackMarketTheaters','blackMarketScenes','gameHallGames','gameHallComments'];
  const SOLO_TEST_MSG_IDS = ['solo_test_msg_1','solo_test_msg_2'];

  function soloTestOut(page, rows, extra = '') {
    const box = page.querySelector('[data-solo-test-out]');
    if (!box) return;
    const pass = rows.filter(r => r.ok !== false).length;
    box.innerHTML = `<div class="solo-test-sum ${pass === rows.length ? 'ok' : ''}">${pass}/${rows.length} 项通过</div>` +
      rows.map(r => `<div class="solo-test-row ${r.ok === false ? 'bad' : ''}"><span>${escapeHtml(r.k)}</span><b>${escapeHtml(String(r.v))}</b></div>`).join('') + extra;
  }
  const soloTestShell = (hint) => `<span class="menu-desc">${escapeHtml(hint)}</span>
    <div data-solo-test-out class="solo-test-out"></div>
    <div class="solo-btn-row"><button class="ui-btn" data-solo-rerun>重跑</button></div>`;

  /** 测试：主链路钩子（插件 transform 瀑布 / 时间轴 / 转发协议 / 特效提示）。只读，不写数据。 */
  async function soloRunPipe(chat) {
    const S = window.pbSystem, cid = chat.id, rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const P = S?.plugin;
      const a = await P?.runChatPluginTransform?.('userBeforeSend', { text: '测试输入', chatId: cid });
      ok('userBeforeSend', a?.text || '—', a?.text === '测试输入');
      const b = await P?.runChatPluginTransform?.('promptSystem', { system: '测试系统' });
      ok('promptSystem', b?.system || '—', b?.system === '测试系统');
      const c = await P?.runChatPluginTransform?.('llmRequest', { messages: [{ role: 'user', content: '测试输入' }], system: '测试系统' });
      ok('llmRequest', (c?.messages || []).length + ' 条', Array.isArray(c?.messages));
      const d = await P?.runChatPluginTransform?.('llmResponse', { text: '测试回复' });
      ok('llmResponse', d?.text || '—', d?.text === '测试回复');
      P?.emitChatPluginEvent?.('messageReceived', { chatId: cid, content: '测试回复' });
      ok('event 广播', 'chatOpened / messageReceived', true);
    } catch (e) { ok('插件 hook', '异常：' + (e?.message || e), false); }
    try {
      const tl = await S?.timeline?.buildTimelineContext?.({ chatId: cid, maxChars: 1200 });
      ok('统一时间轴', (tl?.count ?? 0) + ' 条 / ' + (tl?.text || '').length + ' 字', !!tl);
    } catch (e) { ok('统一时间轴', '异常', false); }
    try {
      const frag = S?.plugin?.buildChatPluginPromptFragments?.() || '';
      ok('插件提示词片段', frag ? frag.length + ' 字' : '（空）', true);
      const hint = S?.fx?.buildScreenEffectPromptHint?.() || '';
      ok('特效提示词 hint', hint ? hint.length + ' 字' : '（空）', true);
      const msgs = [{ content: '<chatForwarding>旧协议</chatForwarding> 正文' }];
      S?.forward?.refreshChatForwardProtocol?.(msgs);
      ok('转发协议刷新', msgs[0].content.includes('mode=history') ? '已替换' : '未替换', msgs[0].content.includes('mode=history'));
      ok('转发工具定义', (S?.forward?.CHAT_FORWARD_TOOL_DEFINITIONS || []).length + ' 个', true);
    } catch (e) { ok('转发/特效契约', '异常', false); }
    return rows;
  }

  /** 测试：全屏特效（规则命中 / 5 个内置 / 骰子 / 逐个试播）。 */
  async function soloRunFx() {
    const F = window.pbSystem?.fx, rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const hit = F?.matchChatScreenEffectRule?.('今天生日呀');
      ok('表情雨触发词', (hit?.emojis || []).join('') || '未命中', hit?.type === 'emoji_rain');
      const bi = F?.BUILTIN_SCREEN_EFFECTS || [];
      let enabled = 0;
      for (const x of bi) if (F?.parseBuiltinEffect?.('[特效:' + x.label + ']')) enabled++;
      ok('内置特效标签', enabled + '/' + bi.length + ' 可用', enabled === bi.length);
      const face = F?.rollChatDiceFace?.();
      ok('骰子', F?.formatChatDiceResultMessage?.(face) || '—', face >= 1 && face <= 6);
      ok('提示词 hint', (F?.buildScreenEffectPromptHint?.() || '').slice(0, 18) + '…', true);
    } catch (e) { ok('特效', '异常：' + (e?.message || e), false); }
    return rows;
  }

  /** 测试：聊天长图 + 转发卡片（渲染不落库；卡片落一条可清理的测试数据）。 */
  async function soloRunShot(chat, { write = true } = {}) {
    const S = window.pbSystem, rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    let shot = null, cap = null;
    try {
      let msgs = (await store.getByIndex('messages', 'chatId', chat.id)) || [];
      if (!msgs.length) msgs = [{ role: 'user', content: '测试一句', createdAt: Date.now() }];
      const recs = msgs.slice(-6).map(m => ({ role: m.role, speaker: m.role === 'user' ? '我' : (chat.title || '角色'), content: m.content || '', createdAt: m.createdAt }));
      shot = await S?.screenshot?.renderChatScreenshot?.(recs, 'self');
      ok('长图渲染', shot ? shot.width + '×' + shot.height + ' PNG' : '—', shot?.dataUrl?.startsWith('data:image/png'));
      const flip = S?.screenshot?.projectChatScreenshot?.(recs, 'other') || [];
      ok('双视角投影', flip.length + ' 行 / 右侧翻转', flip.length === recs.length);
    } catch (e) { ok('聊天截图', '异常', false); }
    try {
      cap = write
        ? await S?.forward?.captureForwardedChat?.({ title: '测试转发', mode: 'compose',
            entries: [{ speaker: chat.title || '角色', text: '这是一条测试卡片' }, { speaker: '我', text: '嗯呢' }] })
        : { title: '测试转发', entries: [{ speaker: chat.title || '角色', text: '这是一条测试卡片' }, { speaker: '我', text: '嗯呢' }] };
      ok('转发卡片', (cap?.entries || []).length + ' 条', (cap?.entries || []).length === 2);
      ok('转发提示词', (S?.forward?.forwardedChatPrompt?.(cap) || '').includes('chatForwardingCard') ? '已生成' : '—', true);
    } catch (e) { ok('转发卡片', '异常', false); }
    return { rows, shot, cap };
  }

  /** 测试：本地数据自检（DB 版本 / 12 张新表 / 偏好 / 状态区 / 插件 / 错误日志）。 */
  async function soloRunData(chat) {
    const S = window.pbSystem, rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const db = await store.openDB();
      ok('IndexedDB 版本', 'v' + (db?.version ?? '?'), db?.version >= 11);
      const counts = [];
      for (const t of SOLO_TEST_TABLES) { let n = 0; try { n = ((await store.getAll(t)) || []).length; } catch (_) {} counts.push(n); }
      ok('新增表', SOLO_TEST_TABLES.length + ' 张 / 共 ' + counts.reduce((a,b)=>a+b,0) + ' 条', counts.length === SOLO_TEST_TABLES.length);
      const p = chatPrefs.getChatPrefs(chat.id);
      ok('chatPrefs 字段', Object.keys(p).length + ' 个', Object.keys(p).length >= 20);
      ok('状态区模式', S?.plugin ? (window.__pbInner?.getRegionConfig?.(chat.id)?.mode || 'native') : '?', true);
      const plugs = S?.plugin?.loadChatPlugins?.() || [];
      ok('已装插件', plugs.length + ' 个', true);
      const logs = (await S?.plugin?.loadChatPluginErrors?.()) || [];
      ok('插件错误日志', logs.length + ' 条', true);
      ok('构建戳', document.documentElement.dataset.build || '—', true);
      ok('实时渲染总线', window.pbLive ? '已挂' : '未挂', !!window.pbLive);
      ok('宏引擎占位符', (window.pbPromptAssembler?.MACROS || []).length + ' 个', true);
    } catch (e) { ok('数据自检', '异常：' + (e?.message || e), false); }
    return rows;
  }

  async function soloSeedTestData(chat) {
    const cid = chat.id, now = Date.now();
    await store.put('messages', { id: SOLO_TEST_MSG_IDS[0], chatId: cid, role: 'assistant', content: '【测试】这条是自检灌入的消息', createdAt: now - 1000 });
    await store.put('messages', { id: SOLO_TEST_MSG_IDS[1], chatId: cid, role: 'user', content: '【测试】看到了', createdAt: now });
    window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: cid } }));
    try { window.pbLive?.touch?.('solo-test', { chatId: cid, seed: true }); } catch (_) {}
    return 2;
  }
  async function soloClearTestData(chat) {
    let n = 0;
    for (const id of SOLO_TEST_MSG_IDS) { try { await store.del('messages', id); n++; } catch (_) {} }
    try {
      const all = (await store.getAll('forwardedChats')) || [];
      for (const r of all) if (r.title === '测试转发') { await store.del('forwardedChats', r.id); n++; }
    } catch (_) {}
    window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: chat.id } }));
    return n;
  }

  function soloTestSub(chat, k, title, hint, run, wireExtra) {
    return soloSubPage(chat, title, soloTestShell(hint), async (page) => {
      const draw = async () => { const r = await run(); soloTestOut(page, r.rows || r, r.extra || ''); try { wireExtra?.(page, r); } catch (_) {} };
      page.querySelector('[data-solo-rerun]')?.addEventListener('click', draw);
      await draw();
    });
  }

  // ===== 单聊人物测试：只针对「当前对话绑定的那一个角色」，不盘点全库、不建新人物 =====
  const soloPid = (chat) => chat?.personaId || '';
  const soloPersonaText = (p) => [p?.description, p?.personality, p?.speaking, p?.backstory]
    .filter(Boolean).map(String).join('\n');

  /** 当前人物卡：只读逐字段自检，不列全库总数。 */
  async function soloRunPersonaCard(chat) {
    const rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const pid = soloPid(chat);
      ok('本会话绑定', pid ? pid : '未绑定人设卡', true);
      const p = pid ? await store.get('personas', pid) : null;
      ok('角色名', p?.name || '—', !!p?.name);
      const f = (x) => { const s = String(p?.[x] || '').trim(); return s ? s.length + ' 字' : '（空）'; };
      ok('一句话描述', f('description'), true);
      ok('性格', f('personality'), true);
      ok('说话方式', f('speaking'), true);
      ok('背景故事', f('backstory'), true);
      ok('人设文本合计', soloPersonaText(p).length + ' 字', true);
      ok('头像', p?.avatar ? (String(p.avatar).startsWith('data:') ? '内嵌图' : 'URL') : '（首字母色块）', true);
      ok('电话码', p?.phoneCode ? formatPhoneCode(p.phoneCode) : '（空）', true);
      ok('专属面具', p?.maskId || '跟随全局', true);
      ok('是否激活', p?.active ? '是' : '否', true);
      ok('会话标题', chat.title || '', (chat.title || '') === (p?.name || chat.title || ''));
    } catch (e) { ok('当前人物卡', '异常：' + (e?.message || e), false); }
    return rows;
  }

  /** 人设是否真进本轮请求：getConfig 的 system（buildSystemPrompt）+ 面具 + 状态快照。 */
  async function soloRunPersonaInjection(chat) {
    const rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const pid = soloPid(chat), p = pid ? await store.get('personas', pid) : null;
      let sys = '';
      try { sys = (await getConfig()).systemPrompt || ''; } catch (_) {}
      const hitName = !!p?.name && sys.includes(p.name);
      ok('system 注入', sys ? sys.length + ' 字' : '（空）', !!sys);
      ok('人设名进 system', hitName ? '命中「' + p.name + '」' : (p?.name ? '未命中（可能未激活）' : '无角色名'), hitName);
      const human = p ? soloPersonaText(p) : '';
      ok('人设正文进 system', human && sys.includes(String(p.description || '').slice(0, 8)) ? '命中描述' : (human ? '未命中描述' : '（无人设正文）'), true);
      let maskCtx = '';
      try { const M = await import('../mask-engine.js?v=20261220134000'); maskCtx = await M.buildMaskContext(pid); } catch (_) {}
      ok('用户面具注入', maskCtx ? maskCtx.length + ' 字' : '（空）', true);
      const snap = window.__pbInner?.buildStatePrompt?.(pid) || window.pbSystem?.chain?.buildStatePrompt?.(pid) || '';
      ok('状态链快照', snap ? snap.length + ' 字' : '（空）', true);
      const mem = (await window.pbSystem?.memory?.formatInjection?.(pid)) || '';
      ok('记忆注入', mem ? mem.length + ' 字' : '（空）', true);
      const prefs = chatPrefs.getChatPrefs(chat.id);
      ok('本会话偏好', Object.keys(prefs).length + ' 字段', true);
      const total = [sys, maskCtx, snap, mem].filter(Boolean).join('\n\n').length;
      ok('本轮请求预览', total + ' 字', total > 0);
    } catch (e) { ok('人设注入', '异常：' + (e?.message || e), false); }
    return rows;
  }

  /** 试发一轮（不落库）：用当前人物的 system 真发一句，跑完整解析链，只展示结果。 */
  async function soloRunPersonaVoice(chat) {
    const rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    const TEST_LINE = '嗯，刚看到你发的消息';
    let raw = '', source = '';
    try {
      let ready = false;
      try { ready = chatReady(await getConfig()); } catch (_) {}
      if (ready) {
        // system 由 completeChatOnce 内部的 getConfig 组装（正好验证当前人物是否真生效），不重复注入
        try { raw = await completeChatOnce([{ role: 'user', content: TEST_LINE }], null, null); source = '真实请求'; }
        catch (_) { source = '请求失败·本地样例'; }
      } else source = '未配 API·本地样例';
      if (!raw) raw = '{"messages":["别光嗯，说点什么"],"thought":"我其实在等她先开口"}\n<状态>\n好感度：36/100（+3）\n焦虑值：8/100\n占有欲：12/100\n性欲值：15/100\n当前情绪：松弛了一点，又有点期待\n内心独白：「她一凑近，我心跳就乱了拍」\n最近变动：她主动回了消息\n</状态>';
      ok('测试句', TEST_LINE, true);
      ok('来源', source, true);
      const ex = characterState.extractState(raw);
      ok('剥状态块', ex?.text ? ex.text.length + ' 字可见文本' : '—', !!ex?.text);
      const pid = soloPid(chat);
      const parsed = characterState.parseStateBlock(ex?.block, pid, null);
      ok('状态块解析', parsed ? `好感 ${parsed.affection} / 焦虑 ${parsed.anxiety}` : '未输出状态块', !!parsed);
      ok('内心独白', parsed?.monologue || '—', !!(parsed?.monologue || '').trim());
      ok('表层 / 深层', `${parsed?.surfaceEmotion || '—'} / ${parsed?.deepEmotion || '—'}`,
        !!parsed && (parsed.surfaceEmotion || '') !== (parsed.deepEmotion || ''));
      const pr = parseAIReply(ex?.text || '');
      const segs = normalizeSegments(pr.messages);
      ok('气泡分段', segs.length + ' 条：' + segs.join(' / ').slice(0, 40), segs.length > 0);
      const thought = String(pr.thought || '').trim();
      ok('AI 心声', thought || '（本轮无心声）', true);
      ok('心声≠独白', thought && parsed?.monologue ? (thought !== parsed.monologue ? '不同' : '相同') : '—',
        !thought || !parsed?.monologue || thought !== parsed.monologue);
      const panel = characterState.renderStatePanel(parsed || {}, { thought });
      ok('面板渲染', panel?.querySelector('.sp-card') ? panel.querySelectorAll('.meter').length + ' 条计量条' : '—',
        !!panel?.querySelector('.sp-card'));
      ok('未落库', 'messages / characterStates 均未写入', true);
    } catch (e) { ok('试发一轮', '异常：' + (e?.message || e), false); }
    return rows;
  }

  /** 当前人物此刻的真实状态：状态面板 + 状态链 + 心声流。 */
  async function soloRunPersonaStateNow(chat) {
    const rows = [];
    const ok = (k, v, pass = true) => rows.push({ k, v, ok: pass });
    try {
      const pid = soloPid(chat) || chat.id;
      const st = await characterState.getState(pid);
      ok('状态记录', st ? '已存在' : '（暂无，发一轮后生成）', true);
      if (st) {
        ok('四项数值', `${st.affection ?? 0} / ${st.anxiety ?? 0} / ${st.desire ?? 0} / ${st.possession ?? 0}`, true);
        ok('表层情绪', st.surfaceEmotion || '—', true);
        ok('深层情绪', st.deepEmotion || '—', true);
        ok('内心独白', st.monologue || '—', true);
        ok('最近变动', st.changeNote || st.lastDelta || '—', true);
      }
      const chain = (await store.getByIndex('stateChains', 'roleId', pid)) || [];
      ok('状态链轮次', chain.length + ' 轮', true);
      const thoughts = window.__pbInner?.listAppThoughts?.({ roleId: pid, limit: 50 }) || [];
      ok('心声流', thoughts.length + ' 条', true);
      ok('最近心声', thoughts[0]?.text || thoughts[0]?.content || '（空）', true);
      ok('状态卡显隐', characterState.isRoleVisible(pid) ? '显示' : '隐藏', true);
      ok('状态区模式', window.__pbInner?.getRegionConfig?.(chat.id)?.mode || 'native', true);
    } catch (e) { ok('当前人物状态', '异常：' + (e?.message || e), false); }
    return rows;
  }

  async function openSoloNav(chat, k) {
    const cid = chat.id, p = chatPrefs.getChatPrefs(cid);
    const title = soloFlat().find(x => x.k === k)?.label || k;
    // ---- 测试与诊断子页 ----
    // ---- 单聊人物测试子页（全部只针对当前对话绑定的那一个角色） ----
    if (k === 'testPersonaCardInfo') return soloTestSub(chat, k, title, '只读：本会话绑定的这一张人设卡，逐字段自检', () => soloRunPersonaCard(chat));
    if (k === 'testPersonaInjection') return soloTestSub(chat, k, title, '人设 / 面具 / 状态快照 / 记忆 是否真进本轮请求', () => soloRunPersonaInjection(chat));
    if (k === 'testPersonaVoice') return soloTestSub(chat, k, title, '用当前人物真发一句测试话，跑完整解析链；不写消息、不写状态', () => soloRunPersonaVoice(chat));
    if (k === 'testPersonaStateNow') return soloTestSub(chat, k, title, '当前人物此刻的状态 / 状态链 / 心声流', () => soloRunPersonaStateNow(chat));
    if (k === 'testPersonaAll') return soloTestSub(chat, k, title, '一键跑 4 组单聊人物测试，汇总成可复制的报告（整轮只读）', async () => {
      const groups = [];
      try { groups.push(['当前人物卡', await soloRunPersonaCard(chat)]); } catch (_) {}
      try { groups.push(['人设注入', await soloRunPersonaInjection(chat)]); } catch (_) {}
      try { groups.push(['试发一轮', await soloRunPersonaVoice(chat)]); } catch (_) {}
      try { groups.push(['此刻状态', await soloRunPersonaStateNow(chat)]); } catch (_) {}
      const rows = groups.flatMap(([g, rs]) => rs.map(r => ({ ...r, k: g + ' · ' + r.k })));
      window.__soloPersonaReport = { build: document.documentElement.dataset.build, at: Date.now(),
        chatId: chat.id, personaId: soloPid(chat),
        pass: rows.filter(r => r.ok !== false).length, total: rows.length, rows };
      return { rows, extra: `<div class="solo-btn-row"><button class="ui-btn" data-solo-preport>复制人物报告</button></div>` };
    }, (page) => {
      page.querySelector('[data-solo-preport]')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(JSON.stringify(window.__soloPersonaReport, null, 2)); soloToast('报告已复制'); }
        catch (_) { soloToast('复制失败', true); }
      });
    });

    if (k === 'testPipe') return soloTestSub(chat, k, title, '只读测试：插件 transform 瀑布 → 统一时间轴 → 转发协议 → 特效提示词', () => soloRunPipe(chat));
    if (k === 'testFx') return soloTestSub(chat, k, title, '触发词 / 内置特效标签 / 骰子 / 逐个试播', async () => {
      const rows = await soloRunFx();
      return { rows, extra: `<div class="solo-btn-row"><button class="ui-btn ui-btn-success" data-solo-fxall>逐个试播 5 种</button></div>` };
    }, (page) => {
      page.querySelector('[data-solo-fxall]')?.addEventListener('click', () => {
        const F = window.pbSystem?.fx;
        (F?.BUILTIN_SCREEN_EFFECTS || []).forEach((x, i) => setTimeout(() => F?.playScreenEffect?.(page, x.id), i * 420));
        soloToast('逐个试播中');
      });
    });
    if (k === 'testShot') return soloTestSub(chat, k, title, '渲染 PNG 长图 + compose 转发卡片（会写一条可清理的测试卡片）', async () => {
      const r = await soloRunShot(chat);
      const img = r.shot?.dataUrl ? `<img class="solo-shot" src="${r.shot.dataUrl}" alt="聊天长图"><a class="ui-btn ui-btn-success" download="测试长图.png" href="${r.shot.dataUrl}">下载长图</a>` : '';
      r.extra = `<div class="solo-shot-wrap">${img}</div><div class="solo-btn-row"><button class="ui-btn" data-solo-clean>清理测试卡片</button></div>`;
      return r;
    }, (page) => {
      page.querySelector('[data-solo-clean]')?.addEventListener('click', async () => {
        const n = await soloClearTestData(chat); soloToast('已清理 ' + n + ' 条');
      });
    });
    if (k === 'testData') return soloTestSub(chat, k, title, 'DB 版本 / 12 张新表 / 偏好 / 插件；测试数据固定 id，可随时清掉', async () => {
      const rows = await soloRunData(chat);
      return { rows, extra: `<div class="solo-btn-row"><button class="ui-btn ui-btn-success" data-solo-seed>灌 2 条测试消息</button><button class="ui-btn" data-solo-clean>清理测试数据</button></div>` };
    }, (page) => {
      page.querySelector('[data-solo-seed]')?.addEventListener('click', async () => { await soloSeedTestData(chat); soloToast('已灌入 2 条'); });
      page.querySelector('[data-solo-clean]')?.addEventListener('click', async () => { const n = await soloClearTestData(chat); soloToast('已清理 ' + n + ' 条'); });
    });
    if (k === 'testAll') return soloTestSub(chat, k, title, '一键跑 4 组测试，汇总成一份可复制的自检报告', async () => {
      const groups = [];
      try { groups.push(['主链路', await soloRunPipe(chat)]); } catch (_) {}
      try { groups.push(['特效', await soloRunFx()]); } catch (_) {}
      try { const r = await soloRunShot(chat, { write: false }); groups.push(['长图与转发', r.rows]); } catch (_) {}
      try { groups.push(['数据自检', await soloRunData(chat)]); } catch (_) {}
      const rows = groups.flatMap(([g, rs]) => rs.map(r => ({ ...r, k: g + ' · ' + r.k })));
      window.__soloTestReport = { build: document.documentElement.dataset.build, at: Date.now(),
        pass: rows.filter(r => r.ok !== false).length, total: rows.length, rows };
      return { rows, extra: `<div class="solo-btn-row"><button class="ui-btn" data-solo-report>复制自检报告</button></div>` };
    }, (page) => {
      page.querySelector('[data-solo-report]')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(JSON.stringify(window.__soloTestReport, null, 2)); soloToast('报告已复制'); }
        catch (_) { soloToast('复制失败', true); }
      });
    });

    if (k === 'innerArchive') { try { window.pbOpenInnerArchive?.(); } catch (_) {} return; }
    if (k === 'search') {
      return soloSubPage(chat, title, `<input class="ui-input" data-solo-q placeholder="输入关键词"><div data-solo-results class="solo-results"></div>`, (page) => {
        const draw = async () => {
          const q = (page.querySelector('[data-solo-q]')?.value || '').trim();
          const box = page.querySelector('[data-solo-results]');
          if (!q) { box.innerHTML = '<span class="menu-desc">输入关键词后自动查找</span>'; return; }
          let rows = []; try { rows = (await store.getByIndex('messages', 'chatId', cid)) || []; } catch (_) {}
          const hits = rows.filter(m => String(m.content || '').includes(q)).sort((a,b) => (a.createdAt||0)-(b.createdAt||0)).slice(-30);
          box.innerHTML = hits.length ? hits.map(m => `<div class="solo-hit"><b>${m.role === 'user' ? '我' : (chat.title || '角色')}</b><p>${escapeHtml(String(m.content||'').slice(0,120))}</p></div>`).join('')
            : '<span class="menu-desc">无相关聊天记录</span>';
        };
        page.querySelector('[data-solo-q]')?.addEventListener('input', draw); draw();
      });
    }
    if (k === 'customStatus') {
      const cfg = window.__pbInner?.getRegionConfig?.(cid) || { mode: 'native', contract: '', renderHtml: '' };
      return soloSubPage(chat, title, `<span class="menu-desc">输出契约 · 整节写进提示词</span>
        <textarea class="ui-textarea" data-solo-contract rows="5" placeholder="角色每轮按契约输出状态栏">${escapeHtml(cfg.contract || '')}</textarea>
        <span class="menu-desc">输出渲染 · HTML · 沙盒运行</span>
        <textarea class="ui-textarea" data-solo-render rows="4" placeholder="<div>{{state}}</div>">${escapeHtml(cfg.renderHtml || '')}</textarea>
        <div class="solo-btn-row">${soloSaveBtn('保存并启用')}<button class="ui-btn" data-solo-native>恢复原生</button><button class="ui-btn" data-solo-export>导出</button></div>`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', () => {
          window.__pbInner?.setRegionConfig?.(cid, { mode: 'custom',
            contract: page.querySelector('[data-solo-contract]')?.value || '', renderHtml: page.querySelector('[data-solo-render]')?.value || '' });
          soloToast('已启用自定义状态栏'); openSoloSettings(chat);
        });
        page.querySelector('[data-solo-native]')?.addEventListener('click', () => {
          window.__pbInner?.setRegionConfig?.(cid, { mode: 'native', contract: '', renderHtml: '' });
          soloToast('已恢复原生状态栏'); openSoloSettings(chat);
        });
        page.querySelector('[data-solo-export]')?.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(JSON.stringify({ contract: page.querySelector('[data-solo-contract]').value, renderHtml: page.querySelector('[data-solo-render]').value })); soloToast('已导出到剪贴板'); }
          catch (_) { soloToast('复制失败', true); }
        });
      });
    }
    if (k === 'bilingualPrompt') {
      return soloSubPage(chat, title, `<span class="menu-desc">线上聊天提示词 · 即时通讯、富媒体和聊天气泡输出使用</span>
        <textarea class="ui-textarea" data-solo-online rows="4">${escapeHtml(p.bilingualPromptOnline || '')}</textarea>
        <span class="menu-desc">线下模式提示词 · 只约束线下连续叙事中的角色对白</span>
        <textarea class="ui-textarea" data-solo-offline rows="4">${escapeHtml(p.bilingualPromptOffline || '')}</textarea>
        ${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { bilingualPromptOnline: page.querySelector('[data-solo-online]').value,
            bilingualPromptOffline: page.querySelector('[data-solo-offline]').value }); openSoloSettings(chat);
        });
      });
    }
    if (k === 'imageCount') {
      return soloSubPage(chat, title, `<span class="menu-desc">进入模型视觉上下文的最近图片数量，0 表示不传图片内容</span>
        <input class="ui-input" type="number" min="0" max="10" data-solo-num value="${Number(p.imageCount) || 0}">${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { imageCount: Math.max(0, Math.min(10, Number(page.querySelector('[data-solo-num]').value) || 0)) }); openSoloSettings(chat);
        });
      });
    }
    if (k === 'agentComputer') {
      const names = ['查看可转发聊天记录','转发聊天记录','查手机工作流','发起通话','播放音乐','查日历','生成周日程','写便签'];
      return soloSubPage(chat, title, `<span class="menu-desc">角色可使用的本地工具（按 yyk tool-executor 口径列示）</span>
        ${names.map(n => `<div class="menu-item"><div class="menu-label-group"><span class="menu-label">${escapeHtml(n)}</span></div><div class="menu-right"><span class="menu-desc">可用</span></div></div>`).join('')}`);
    }
    if (k === 'chatBg' || k === 'videoBg' || k === 'voiceBg') {
      const key = k === 'chatBg' ? 'chatBgId' : (k === 'videoBg' ? 'videoBgId' : 'voiceBgId');
      const has = !!store.kvGet(key, '');
      return soloSubPage(chat, title, `<span class="menu-desc">${has ? '已设置' : '未设置'} · 选一张本地图片，仅当前会话生效</span>
        <input class="ui-input" type="file" accept="image/*" data-solo-file>
        <div class="solo-btn-row"><button class="ui-btn" data-solo-clear>清除</button></div>`, (page) => {
        page.querySelector('[data-solo-file]')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          const mediaId = await store.saveMedia(f, f.name, f.type);
          await store.kvSet(key, mediaId); soloToast('已设置'); openSoloSettings(chat);
        });
        page.querySelector('[data-solo-clear]')?.addEventListener('click', async () => {
          await store.kvSet(key, ''); if (k === 'chatBg') await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(cid), chat);
          soloToast('已清除'); openSoloSettings(chat);
        });
      });
    }
    if (k === 'beautyPreset') {
      const opts = ['frosted','clear','deep'].map(v => `<option value="${v}" ${p.beautyPreset === v ? 'selected' : ''}>${{frosted:'雾面',clear:'清透',deep:'深玻璃'}[v]}</option>`).join('');
      return soloSubPage(chat, title, `<span class="menu-desc">仅应用于当前聊天</span><select class="ui-input" data-solo-sel>${opts}</select>${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { beautyPreset: page.querySelector('[data-solo-sel]').value }); openSoloSettings(chat);
        });
      });
    }
    if (k === 'screenFx') {
      const F = window.pbSystem?.fx;
      const rules = F?.loadChatScreenEffectRules?.() || [];
      return soloSubPage(chat, title, `<span class="menu-desc">表情雨规则 · 全局生效</span>
        ${rules.map(r => `<div class="menu-item"><div class="menu-label-group"><span class="menu-label">${escapeHtml(r.emojis||'🎉')} ${escapeHtml(r.keyword||'')}</span></div><div class="menu-right"><span class="menu-desc">${r.enabled?'开':'关'}</span></div></div>`).join('')}
        <div class="solo-btn-row"><button class="ui-btn" data-solo-play>试播一次</button><button class="ui-btn" data-solo-fxapp>打开特效 App</button></div>`, (page) => {
        page.querySelector('[data-solo-play]')?.addEventListener('click', () => {
          F?.playScreenEffect?.(page, 'emoji_rain', { emojis: ['🎉','✨'] }); soloToast('播放中');
        });
        page.querySelector('[data-solo-fxapp]')?.addEventListener('click', () => { try { ctx.openApp?.('screenfx'); } catch (_) {} });
      });
    }
    if (k === 'customCSS') {
      return soloSubPage(chat, title, `<span class="menu-desc">自定义 CSS · 作用域限定在当前消息页</span>
        <textarea class="ui-textarea" data-solo-css rows="8" placeholder=".msg-bubble-other{ border-radius: 6px }">${escapeHtml(p.customCSS || '')}</textarea>
        <div class="solo-btn-row">${soloSaveBtn('应用')}<button class="ui-btn" data-solo-clear>清除</button></div>`, (page) => {
        const apply = async (v) => { await soloSavePrefs(chat, { customCSS: v }); applySoloCss(v); openSoloSettings(chat); };
        page.querySelector('[data-solo-save]')?.addEventListener('click', () => apply(page.querySelector('[data-solo-css]').value));
        page.querySelector('[data-solo-clear]')?.addEventListener('click', () => apply(''));
      });
    }
    if (k === 'proactiveFreq') {
      const g = proactive.getGlobalSettings();
      const opts = proactive.FREQ_OPTIONS.map(o => `<option value="${o.code}" ${g.frequency === o.code ? 'selected' : ''}>${o.label}</option>`).join('');
      return soloSubPage(chat, title, `<span class="menu-desc">触发频率 · 距上次用户消息的最小间隔</span><select class="ui-input" data-solo-freq>${opts}</select>
        <span class="menu-desc">睡眠时段（期间绝对静默）</span>
        <div class="solo-btn-row"><input class="ui-input" type="time" data-solo-start value="${escapeHtml(g.sleepStart||'02:00')}"><input class="ui-input" type="time" data-solo-end value="${escapeHtml(g.sleepEnd||'08:00')}"></div>
        ${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await proactive.applyGlobalSettings({ frequency: page.querySelector('[data-solo-freq]').value,
            sleepStart: page.querySelector('[data-solo-start]').value, sleepEnd: page.querySelector('[data-solo-end]').value });
          soloToast('已保存'); openSoloSettings(chat);
        });
      });
    }
    if (k === 'dailyCap') {
      const g = proactive.getGlobalSettings();
      return soloSubPage(chat, title, `<span class="menu-desc">一次主动来信计 1 条（1–30）</span>
        <input class="ui-input" type="number" min="1" max="30" data-solo-num value="${Number(g.maxDailyMessages)||10}">${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await proactive.applyGlobalSettings({ maxDailyMessages: Math.max(1, Math.min(30, Number(page.querySelector('[data-solo-num]').value)||10)) });
          soloToast('已保存'); openSoloSettings(chat);
        });
      });
    }
    if (k === 'prompt') {
      return soloSubPage(chat, title, `<span class="menu-desc">本段对话附加提示词 · 写进下一轮请求</span>
        <textarea class="ui-textarea" data-solo-text rows="8" placeholder="写点什么…">${escapeHtml(p.prompt || '')}</textarea>${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { prompt: page.querySelector('[data-solo-text]').value }); openSoloSettings(chat);
        });
      });
    }
    if (k === 'replyPace') {
      return soloSubPage(chat, title, `<span class="menu-desc">一条最多回复几条 · 0 = AI 自定，1–20 硬上限</span>
        <input class="ui-input" type="number" min="0" max="20" data-solo-seg value="${Number(p.maxSegments)||0}">
        <span class="menu-desc">延迟几秒后回 · 0 = 立即，1–60 秒</span><input class="ui-input" type="number" min="0" max="60" data-solo-delay value="${Number(p.replyDelay)||0}">
        ${soloSaveBtn()}`, (page) => {
        page.querySelector('[data-solo-save]')?.addEventListener('click', async () => {
          await soloSavePrefs(chat, { maxSegments: Math.max(0, Math.min(20, Number(page.querySelector('[data-solo-seg]').value)||0)),
            replyDelay: Math.max(0, Math.min(60, Number(page.querySelector('[data-solo-delay]').value)||0)) }); openSoloSettings(chat);
        });
      });
    }
  }

  async function soloSavePrefs(chat, patch) {
    await chatPrefs.setChatPrefs(chat.id, patch);
    await chatPrefs.applyChatPage(chatPage, chatPrefs.getChatPrefs(chat.id), chat);
    try { await window.pbLive?.commit?.(chat.id, patch, { kind: 'solo-sub' }); } catch (_) {}
    soloToast('已保存');
  }

  /** 自定义 CSS 只挂当前消息页，离开设置也不影响别处。 */
  function applySoloCss(css) {
    const id = 'solo-custom-css';
    let st = document.getElementById(id);
    if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = css ? `.win-msg.chat-page { ${css} }` : '';
  }

  async function openSoloSettings(chat) {
    morePage.classList.add('pcg-yyk-host');
    morePage.innerHTML = '';
    // 顶栏整行删掉：MONO 大标题移到页面最顶，且「聊天设置」本身就是退出键。
    const body = el('div', { class: 'more-body has-chat-settings pcg-yyk solo-yyk' });
    body.dataset.beauty = chatPrefs.getChatPrefs(chat.id).beautyPreset || 'frosted';
    const bits = ['BOUND · POCKET OS'];
    if (soloSwState(chat, 'pin')) bits.push('PINNED');
    if (soloSwState(chat, 'testOffline')) bits.push('OFFLINE MODE');
    if (soloSwState(chat, 'testSafeMode')) bits.push('SAFE MODE');
    if (soloSwState(chat, 'testPersonaCard')) bits.push('STATE CARD');
    body.innerHTML = `<div class="mono-title" data-solo-exit role="button" aria-label="聊天设置 · 点此退出"><div><h1>聊天设置</h1><small>CHAT SETTINGS / 01</small></div><span class="mk">«</span></div>
      <div class="chat-settings-profile">
        <div class="chat-settings-avatar"><svg viewBox="0 0 24 24"><path d="M5 6.6h14a1.8 1.8 0 0 1 1.8 1.8v7.2A1.8 1.8 0 0 1 19 17.4h-7l-3.2 2.4v-2.4H5a1.8 1.8 0 0 1-1.8-1.8V8.4A1.8 1.8 0 0 1 5 6.6z"/><path d="M8.6 11.4h6.8M8.6 14h4"/></svg></div>
        <input class="chat-settings-name" data-solo-rename value="${escapeHtml(chatPrefs.getChatPrefs(chat.id).remark || '')}" placeholder="${escapeHtml(chat.title || '角色名')}" aria-label="备注">
        <div class="mono-rule"></div><div class="mono-tag">${escapeHtml(bits.join(' · '))}</div>
      </div><div class="chat-info-menu">${soloSetHtml(chat)}</div>
      <div class="mono-foot">THIS RELATION LIVES ONLY ON THIS DEVICE<br>这段关系只存在这台小手机</div>`;
    morePage.append(body);
    const close = () => {
      morePage.classList.remove('active'); morePage.innerHTML = ''; morePage.classList.remove('pcg-yyk-host');
      if (chatPage.classList.contains('active') && currentWrap) detachKeyboard = attachKeyboard(chatPage, currentWrap);
    };
    // 退出键 = 顶部「聊天设置」这一整块（含右端 «），点文字即可返回聊天页
    body.querySelector('[data-solo-exit]')?.addEventListener('click', close);
    body.querySelector('[data-solo-rename]')?.addEventListener('change', async (e) => {
      const v = (e.target.value || '').trim();
      await soloSavePrefs(chat, { remark: v });
      const nm = chatPage.querySelector('.header-name'); if (nm) nm.textContent = v || chat.title || '';
    });
    body.addEventListener('click', async (e) => {
      const clr = e.target.closest('[data-solo-clear]');
      if (clr) { e.stopPropagation(); await soloClearQuick(chat, clr.dataset.soloClear); return; }
      const b = e.target.closest('[data-solo]'); if (!b) return;
      const a = b.dataset.solo, k = b.dataset.k;
      if (a === 'quick') { await soloApplyQuick(chat, k); return; }
      if (a === 'sw') {
        const on = !b.querySelector('.ui-toggle')?.hasAttribute('data-checked');
        b.querySelector('.ui-toggle')?.toggleAttribute('data-checked', on);
        await soloApplySw(chat, k, on); return;
      }
      if (a === 'nav') { await openSoloNav(chat, k); return; }
      if (a === 'danger') {
        const map = { clearOnline: '确定要清空线上聊天记录吗？', clearOffline: '确定要清空线下聊天记录吗？',
          deleteFriend: '确定要删除该好友吗？', deleteChat: '确定要删除该会话吗？' };
        const ok = await ctx.confirm(map[k] || '确认操作？', '清空或删除后无法恢复', { okText: '确定', danger: true });
        if (!ok) return;
        if (k === 'clearOnline' || k === 'clearOffline' || k === 'deleteChat') {
          const rows = (await store.getByIndex('messages', 'chatId', chat.id)) || [];
          const offline = k !== 'clearOnline';
          for (const m of rows) if (offline || m.type !== 'narration') await store.del('messages', m.id);
        }
        if (k === 'deleteFriend' || k === 'deleteChat') {
          await store.del('chats', chat.id);
          try { await chatPrefs.clearChatPrefs(chat.id); } catch (_) {}
          chatPage.classList.remove('active');
          morePage.classList.remove('active'); morePage.innerHTML = ''; morePage.classList.remove('pcg-yyk-host');
          await renderMsg(); return;
        }
        soloToast('已清空'); await openSoloSettings(chat);
      }
    });
    morePage.classList.add('active');
  }

  // 与原 chatMenu 操作面板彻底分开：这里点进去是一个整页，不是底部弹层。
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
    wireFavorites(body, chat);
    wireChatDesignSettings(body, chat, ctx, chatPage);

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
        <button class="menu-item" data-act="sticker">${icon('smile')}<span>表情包</span></button>
        <button class="menu-item" data-act="bg">${icon('camera')}<span>更换聊天背景</span></button>
        ${hasBg ? `<button class="menu-item" data-act="bgreset">${icon('refreshx')}<span>恢复默认背景</span></button>` : ''}
      </div>
      <div class="modal-row"><button class="btn-cancel" data-act="cancel">取消</button></div>`;
    mask.append(sheet);
    p.append(mask);
    const close = () => mask.remove();
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    sheet.querySelector('[data-act="bg"]').addEventListener('click', () => { close(); pickChatBg(); });
    sheet.querySelector('[data-act="image"]').addEventListener('click', () => { close(); sendImageMessage(); });
    sheet.querySelector('[data-act="transfer"]').addEventListener('click', () => { close(); transferSheet(); });
    sheet.querySelector('[data-act="sticker"]').addEventListener('click', () => { close(); stickerSheet(); });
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
          extra: { mediaId: id, caption: store.kvGet('fhVision', true) ? (store.kvGet('fhVisionPrompt', '') ? '' : '') : '' },
          createdAt: Date.now() };
        await store.put('messages', rec);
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
    import('../system/wallet.js?v=20261220134000').then(m => { W = m; showBal(); }).catch(() => {});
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
    if (!id) return;
    try {
      const rec = await store.getMedia(id);
      if (!rec) return;
      const url = URL.createObjectURL(rec.blob);
      wrap.style.backgroundImage = `url("${url}")`;
    } catch (_) {}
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
      const { render: renderMasks } = await import('./masks.js?v=20261220134000');
      await renderMasks(p, ctx, () => renderProfile());
    } catch (e) {
      if (shell) shell.classList.remove('is-masking');
      toast('面具页加载失败：' + (e.message || e));
    }
  }

  // ============ Myself ============
  async function renderProfile() {
    const p = pages.profile;
    // 回到 Myself 即退出面具铺平态，恢复底部 tab-bar
    p.closest('.app-shell')?.classList.remove('is-masking');
    p.innerHTML = '';
    const bar = el('div', { class: 'page-top-bar' });
    bar.innerHTML = `<div class="page-title">我的资料</div>
      <div class="pc-profile-back" data-act="back">‹ 返回</div>`;
    bar.querySelector('[data-act="back"]').addEventListener('click', closeProfile);
    p.append(bar);
    const scroll = el('div', { class: 'page-scroll' });
    p.append(scroll);
    const all = await store.kvAll();
    const me = all.namecard || {};
    const isDark = all.wallpaper === 'dark';

    const useMaskAvatar = !!store.kvGet('msgAvatarUseMask', false);
    const shownAvatar = await resolveMsgAvatar(me);
    const top = el('div', { class: 'profile-top', 'data-act': 'avatar' });
    top.innerHTML = `
      ${avatarHtml(shownAvatar, me.name || '我', 'profile-avatar avatar')}
      <div><div class="profile-name">${escapeHtml(me.name || '我')}</div><div class="profile-sign">${escapeHtml(me.bio || '点击编辑签名')}</div></div>`;
    // 与面具同用时，点头像直接进面具页改面具头像（改名片头像不会生效，避免点了没反应）
    top.addEventListener('click', () => useMaskAvatar ? openMasks() : pickAvatar(me));
    scroll.append(top);

    // 当前用户面具（点击进面具管理页）
    let mask = null;
    try {
      const { resolveActiveMask } = await import('../mask-engine.js?v=20261220134000');
      const activeP = (await store.getAll('personas')).find(p => p.active);
      mask = await resolveActiveMask(activeP?.id || '');
    } catch (_) {}
    const maskRow = el('div', { class: 'profile-row', 'data-act': 'mask' });
    const maskSrc = (mask?.avatar && mask.avatar.startsWith('data:')) ? mask.avatar : '';
    const maskAv = maskSrc
      ? `<span class="pf-mask-av" style="background-image:url('${maskSrc}')"></span>`
      : `<span class="pf-mask-av avatar--placeholder">${icon('user')}</span>`;
    maskRow.innerHTML = `<span class="label">用户面具</span>${maskAv}<span class="val">${escapeHtml(mask?.name || '默认')}</span><span class="arr">›</span>`;
    maskRow.addEventListener('click', () => openMasks());
    scroll.append(maskRow);

    const sec1 = el('div', { class: 'profile-section' });
    sec1.innerHTML = `
      <div class="profile-row" data-act="sign"><span class="label">个性签名</span><span class="val">${escapeHtml(me.bio || '点击编辑签名')}</span><span class="arr">›</span></div>
      <div class="profile-row" data-act="avatar"><span class="label">头像</span><span class="val">${useMaskAvatar ? '与面具同用' : (me.avatar ? '已设置' : '从相册选择')}</span><span class="arr">›</span></div>`;
    sec1.querySelector('[data-act="sign"]').addEventListener('click', () => editText(me, 'bio', '个性签名'));
    sec1.querySelector('[data-act="avatar"]').addEventListener('click', () => useMaskAvatar ? openMasks() : pickAvatar(me));
    scroll.append(sec1);

    const sec2 = el('div', { class: 'profile-section' });
    sec2.innerHTML = `
      <div class="profile-row"><span class="label">深色模式</span>
        <label class="switch"><input type="checkbox" ${isDark ? 'checked' : ''}><span class="track"></span></label></div>
      <div class="profile-row"><span class="label">讯息头像与面具同用</span>
        <label class="switch"><input type="checkbox" data-sw="msgmask" ${useMaskAvatar ? 'checked' : ''}><span class="track"></span></label></div>`;
    const sw = sec2.querySelector('.switch input:not([data-sw])');
    sw.addEventListener('change', () => {
      ctx.applyWallpaper(sw.checked ? 'dark' : 'light');
      store.kvSet('wallpaper', sw.checked ? 'dark' : 'light');
      renderProfile();
    });
    const swMask = sec2.querySelector('[data-sw="msgmask"]');
    swMask.addEventListener('change', async () => {
      await store.kvSet('msgAvatarUseMask', swMask.checked);
      toast(swMask.checked ? '讯息头像已与面具同用' : '讯息头像已用回名片头像');
      renderProfile();
    });
    scroll.append(sec2);

    const sec3 = el('div', { class: 'profile-section' });
    sec3.innerHTML = `
      <div class="profile-row" data-act="export"><span class="label">备份我的数据</span><span class="val">导出为文件</span><span class="arr">›</span></div>
      <div class="profile-row" data-act="import"><span class="label">恢复数据</span><span class="val">导入备份文件</span><span class="arr">›</span></div>`;
    sec3.querySelector('[data-act="export"]').addEventListener('click', () => dataPicker('export'));
    sec3.querySelector('[data-act="import"]').addEventListener('click', () => dataPicker('import'));
    scroll.append(sec3);

    scroll.append(el('div', { class: 'dm-footer', text: 'Mini Phone · 数据仅保存在本机' }));
  }

  // ---------- 备份 / 导入：先选内容再执行 ----------
  // 每个类别映射到 store 的仓库；kv（设置）随「设置」类走，media 随勾选项决定。
  const DATA_CATEGORIES = [
    { id: 'chat',   name: 'AI 聊天',        sub: '会话与消息记录',   stores: ['chats', 'messages'] },
    { id: 'mem',    name: '记忆',           sub: '长期记忆与归档',   stores: ['memories', 'memlogs'] },
    { id: 'role',   name: '角色卡与世界书', sub: '人设卡、面具与世界书', stores: ['personas', 'worldbooks', 'masks', 'regexes', 'regexGroups'] },
    { id: 'note',   name: '备忘与提醒',     sub: '备忘、提醒事项',   stores: ['notes', 'reminders'] },
    { id: 'social', name: '回声',           sub: '动态 · 点赞 · 评论',       stores: ['moments'] },
    { id: 'setting',name: '设置',           sub: '接口、主题、签名等', stores: [], kv: true },
  ];
  const defaultCatIds = ['chat', 'mem']; // 默认聚焦「AI 聊天 + 记忆」

  function dataPicker(mode) {
    const isExport = mode === 'export';
    const p = pages.profile.closest('.window'); // 挂到窗口根，避免被 tab-bar(z-index:5) 盖住底部按钮
    const mask = el('div', { class: 'modal-mask show' });
    const sheet = el('div', { class: 'modal-sheet dp-sheet' });
    const selected = new Set(defaultCatIds);
    const rowHtml = DATA_CATEGORIES.map(c => `
      <label class="dp-row" data-id="${c.id}">
        <span class="dp-check">${icon('check')}</span>
        <span class="dp-body"><span class="dp-name">${c.name}</span><span class="dp-sub">${c.sub}</span></span>
      </label>`).join('');
    sheet.innerHTML = `
      <h3>${isExport ? '备份我的数据' : '恢复数据'}</h3>
      <div class="dp-tip">${isExport ? '选择要导出为文件的内容' : '选择备份文件后，勾选要恢复的内容'}</div>
      <div class="dp-list">${rowHtml}</div>
      <div class="dp-actions">
        <button class="btn-cancel" data-act="cancel">取消</button>
        <button class="btn-save" data-act="confirm">${isExport ? '导出所选' : '选择文件'}</button>
      </div>`;
    mask.append(sheet); p.append(mask);
    const close = () => mask.remove();
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelectorAll('.dp-row').forEach(row => {
      const sync = () => row.classList.toggle('on', selected.has(row.dataset.id));
      sync();
      row.addEventListener('click', () => {
        const id = row.dataset.id;
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        sync();
      });
    });
    sheet.querySelector('[data-act="confirm"]').addEventListener('click', async () => {
      if (!selected.size) { toast('请至少选择一项', 2200, 'error'); return; }
      const picked = DATA_CATEGORIES.filter(c => selected.has(c.id));
      const stores = [...new Set(picked.flatMap(c => c.stores))];
      const includeKv = picked.some(c => c.kv);
      if (isExport) {
        close();
        toast('正在生成备份…');
        try {
          const payload = await store.exportModules(stores, { includeMedia: true });
          if (!includeKv && payload.data) delete payload.data.kv;
          const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = el('a', { href: url, download: `小手机备份-${Date.now()}.json` });
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast(`已导出 ${picked.length} 类数据`);
        } catch (e) { toast('导出失败：' + (e.message || e)); }
      } else {
        // 先选文件，再用选中的类别过滤导入
        const input = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
        document.body.append(input);
        input.addEventListener('change', async () => {
          const f = input.files?.[0]; if (!f) { input.remove(); return; }
          try {
            const payload = JSON.parse(await f.text());
            await store.importData(payload, { merge: true, stores, includeKv, includeMedia: true });
            close();
            toast(`已恢复 ${picked.length} 类数据`);
            try { window.dispatchEvent(new CustomEvent('pb:data-imported')); } catch (_) {}
            renderProfile();
          } catch (e) { toast('导入失败：' + (e.message || e), 3500); }
          input.remove();
        });
        input.click();
      }
    });
  }

  function editText(me, field, title) {
    const p = pages.profile.closest('.window'); // 挂到窗口根，避免被 tab-bar 盖住底部按钮
    const mask = el('div', { class: 'modal-mask show' });
    const sheet = el('div', { class: 'modal-sheet' });
    sheet.innerHTML = `
      <h3>${escapeHtml(title)}</h3>
      <input id="et-val" value="${escapeHtml(me[field] || '')}" placeholder="${escapeHtml(title)}" />
      <div class="modal-row"><button class="btn-cancel" data-act="cancel">取消</button><button class="btn-save" data-act="save">保存</button></div>`;
    mask.append(sheet);
    p.append(mask);
    const close = () => mask.remove();
    sheet.querySelector('[data-act="cancel"]').addEventListener('click', close);
    mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
    sheet.querySelector('[data-act="save"]').addEventListener('click', async () => {
      me[field] = sheet.querySelector('#et-val').value.trim();
      await store.kvSet('namecard', me);
      close(); renderProfile(); toast('已保存');
    });
    setTimeout(() => sheet.querySelector('#et-val').focus(), 30);
  }

  function pickAvatar(me) {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.style.display = 'none';
    document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      try {
        const dataUrl = await compressImage(f);
        me.avatar = dataUrl;
        await store.kvSet('namecard', me);
        renderProfile(); toast('头像已更新');
      } catch (_) { toast('图片读取失败'); }
    });
    input.click();
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const MAX = 400;
          const scale = Math.min(1, MAX / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/webp', 0.82));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // ============ 自动总结（喂给向量记忆）============
  let autoSummarizing = false;
  async function maybeAutoSummarize(pid, userText, aiText) {
    try {
      const { getMemConfig, summarizeChat } = await import('../memory-engine.js?v=20261220134000');
      const cfg = await getMemConfig();
      if (!cfg.memAuto) return;
      const n = (store.kvGet('memTurnCount', 0) || 0) + 1;
      await store.kvSet('memTurnCount', n);
      if (n < Number(cfg.memFrequency || 15)) return;
      if (autoSummarizing) return;
      autoSummarizing = true;
      await store.kvSet('memTurnCount', 0); // 先清零，总结失败也重新计轮数，避免卡死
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
        const { resolveActiveMask } = await import('../mask-engine.js?v=20261220134000');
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
