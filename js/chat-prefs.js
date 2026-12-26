// 三点聊天设置页：每项设置的统一读写与「预览 / 真实聊天页」双向应用。
// 配置按 chatId 独立存在 kv.chatPrefs；不写进模型接口设置，也不写进世界书。
import * as store from './store.js?v=20261226140000';

const KEY = 'chatPrefs';
export const DEFAULT_PREFS = {
  darkBubble: false,       // 外观 · 深色气泡
  bubbleShape: 'round',    // 外观 · 大圆角 / 方角 / 极简
  fontSize: 14,            // 外观 · 聊天字号
  wallpaper: 'default',    // 外观 · default / grid / dots / ink / photo
  wallpaperMediaId: '',    // 外观 · 照片壁纸
  offlineMode: false,      // 聊天 · 转到线下模式（旁白由稿面示意，不是手写输入）
  voiceStyle: 'ipod',      // 聊天 · iPod / 唱片 / 便签 / 纯文本
  remark: '',              // 聊天 · 备注名
  contextCount: 20,        // 聊天 · 送入模型的最近消息数
  prompt: '',              // 提示词 · 本段对话附加提示词
  preset: '微信体沉浸式聊天',
  // AI 回复 · 节奏（情绪基调与每条字数已改由 API 按人设自动推导，不再手调）
  maxSegments: 0,          // 一条最多回复几条：0=由 AI 决定；1-20=硬上限（超出并回最后一条）
  replyTrigger: 'send',    // 回复方式：send=发出生成（每发一条就回）/ manual=自主生成（空着再点一下发送键才回）
  replyEngine: 'lean',     // 回复引擎：lean=精简（省 token、剧本体上下文）/ legacy=完整旧版
  replyDelay: 0,
  charTz: '',              // 角色所在时区（IANA）：''=和用户同一时区
  charCity: '',            // 角色所在城市（只用于提示词里的称呼）           // 自定义几秒后回：0=立即；1-60=收到用户消息后延迟秒数再开始生成
  // yyk chat-settings-panel 单聊分支：主要功能的真实落点
  quoteTranslation: false,          // 引文翻译
  collapseBilingualTranslation: false, // 折叠中文译文
  streamOnline: false,              // 线上流式生成
  streamOffline: false,             // 线下流式生成
  dropInvalidSticker: false,        // 丢弃无效表情包
  imageCount: 0,                    // 传入最近图片数
  customCSS: '',                    // 自定义 CSS（仅当前消息页）
  beautyPreset: 'frosted',          // 聊天设置玻璃档位（雾面 / 清透 / 深玻璃，均跟随主题）
  bilingualPromptOnline: '',        // 线上聊天提示词
  bilingualPromptOffline: '',       // 线下模式提示词
};

export const SHAPE_LABELS = { round: '大圆角', square: '方角', minimal: '极简' };
export const VOICE_LABELS = { ipod: 'iPod', vinyl: '唱片', note: '便签', plain: '纯文本' };
export const WALL_LABELS = { default: '默认', grid: '网格', dots: '圆点', ink: '纯黑', photo: '照片' };

const allPrefs = () => store.kvGet(KEY, {}) || {};
export function getChatPrefs(chatId) {
  const own = allPrefs()[chatId] || {};
  return { ...DEFAULT_PREFS, ...own };
}
export async function setChatPrefs(chatId, patch) {
  const all = { ...allPrefs() };
  all[chatId] = { ...(all[chatId] || {}), ...patch };
  await store.kvSet(KEY, all);
  return { ...DEFAULT_PREFS, ...all[chatId] };
}
export async function clearChatPrefs(chatId) {
  const all = { ...allPrefs() };
  delete all[chatId];
  await store.kvSet(KEY, all);
  return { ...DEFAULT_PREFS };
}

// ---------- 设置页左侧实时预览 ----------
// 消息取该 chat 的真实记录（最近 8 条），跟随新消息即时刷新；
// 字号 / 深色气泡 / 形状 / 壁纸 / 翻译灰字 / 引用块仍由 CSS 按 prefs 渲染。
export async function renderPreviewMessages(cs, chatId) {
  if (!cs || !chatId) return;
  const body = cs.querySelector('.chat-body');
  if (!body) return;
  let msgs = [];
  try {
    msgs = (await store.getByIndex('messages', 'chatId', chatId))
      .filter(m => m.type !== 'narration' && m.role !== 'system')
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).slice(-8);
  } catch (_) {}
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hhmm = (ts) => { const d = new Date(ts || Date.now()); return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0'); };
  body.innerHTML = msgs.length ? msgs.map(m => {
    const mine = m.role === 'user';
    const quote = m.extra?.quote;
    const quoteHtml = quote ? `<div class="quote-card"><b>${esc(quote.name || '引用')}</b><span>${esc(String(quote.content || '').slice(0, 60))}</span></div>` : '';
    const zh = m.translation || m.extra?.translation;
    const trans = zh ? `<div class="translation">${esc(zh)}</div>` : '';
    return `<div class="msg ${mine ? 'me' : ''}">
      <span class="msg-avatar av"></span>
      <div class="msg-col">
        <div class="bubble ${mine ? 'me' : 'them'}">${quoteHtml}${esc(String(m.content || '').replace(/\/\/\//g, ' ').trim())}</div>
        ${trans}<div class="msg-time">${hhmm(m.createdAt)}</div>
      </div></div>`;
  }).join('') : `<div class="pv-empty">还没有消息<br>发一句就会在这里实时出现</div>`;
  // 线下示意是设计稿自带的场景文案，不是用户手写旁白：只在转到线下模式时附在消息流末尾
  if (cs.dataset.offline === '1') {
    body.insertAdjacentHTML('beforeend', '<button class="narration">姐姐看了眼屏幕，没说话</button>');
  }
  body.scrollTop = body.scrollHeight;
}

export async function applyPreview(root, prefs, chatId = '') {
  const cs = root.querySelector('.chat-settings');
  if (!cs) return;
  cs.style.setProperty('--chat-font', prefs.fontSize + 'px');
  cs.dataset.darkbubble = prefs.darkBubble ? '1' : '0';
  cs.dataset.shape = prefs.bubbleShape;
  cs.dataset.offline = prefs.offlineMode ? '1' : '0';

  const surface = cs.querySelector('.chat-surface');
  if (surface) {
    surface.classList.remove('wp-grid', 'wp-dots', 'wp-ink', 'wp-photo');
    surface.style.backgroundImage = '';
    if (prefs.wallpaper && prefs.wallpaper !== 'default') surface.classList.add('wp-' + prefs.wallpaper);
    if (prefs.wallpaper === 'photo' && prefs.wallpaperMediaId) {
      try {
        const rec = await store.getMedia(prefs.wallpaperMediaId);
        if (rec) surface.style.backgroundImage = `url("${URL.createObjectURL(rec.blob)}")`;
      } catch (_) {}
    }
  }
  const voice = cs.querySelector('.voice-card');
  if (voice) {
    voice.className = 'voice-card vs-' + (prefs.voiceStyle === 'text' ? 'plain' : prefs.voiceStyle);
  }
  // 预览里那句旁白是设计稿自带的「线下场景示意」，不是用户手写内容：
  // 只在转到线下模式时露出；写旁白的输入条（稿面 composer）永远不启用。
  cs.querySelectorAll('.narration').forEach(n => { n.hidden = !prefs.offlineMode; });
  cs.querySelectorAll('.narration-form').forEach(n => { n.hidden = true; });
  const nm = cs.querySelector('.chat-name');
  if (nm) nm.textContent = prefs.remark || '角色名';

  if (chatId) await renderPreviewMessages(cs, chatId);
  const pills = cs.querySelectorAll('.top-pills .pill b');
  if (pills[0]) pills[0].textContent = String(prefs.fontSize);
  if (pills[1]) pills[1].textContent = prefs.darkBubble ? '深色' : '黑白';
  if (pills[2]) pills[2].textContent = WALL_LABELS[prefs.wallpaper] || '默认';
  const wallVal = cs.querySelector('[data-wall-val]');
  if (wallVal) wallVal.textContent = WALL_LABELS[prefs.wallpaper] || '默认';
  const voiceVal = cs.querySelector('[data-voice-val]');
  if (voiceVal) voiceVal.textContent = VOICE_LABELS[prefs.voiceStyle] || 'iPod';
}

// 壁纸 objectURL 按 mediaId 缓存：同一张图只解码一次，不会每次重绘都换新地址
const BG_URLS = new Map();
async function bgUrl(id) {
  if (BG_URLS.has(id)) return BG_URLS.get(id);
  try {
    const rec = await store.getMedia(id);
    const url = rec?.blob ? URL.createObjectURL(rec.blob) : '';
    if (url) BG_URLS.set(id, url);
    return url;
  } catch (_) { return ''; }
}

// ---------- 真实聊天详情页 ----------
export async function applyChatPage(page, prefs, chat) {
  // 自定义 CSS：每次进聊天都按这段对话自己的那份挂上（换会话即换）
  try {
    let st = document.getElementById('solo-custom-css');
    if (!st) { st = document.createElement('style'); st.id = 'solo-custom-css'; document.head.appendChild(st); }
    const css = String(prefs?.customCSS || '').trim();
    st.textContent = css ? `.win-msg.chat-page { ${css} }` : '';
  } catch (_) {}
  if (!page) return;
  page.dataset.shape = prefs.bubbleShape;
  page.dataset.darkbubble = prefs.darkBubble ? '1' : '0';
  page.dataset.offline = prefs.offlineMode ? '1' : '0';
  page.style.setProperty('--chat-font-size', prefs.fontSize + 'px');
  const wrap = page.querySelector('#chatWrap');
  if (!wrap) return;
  // 每条消息落库都会经实时总线重跑一遍这里。以前是「先清空背景 → await 读图 → 新建 objectURL 再贴」，
  // 壁纸每条气泡都会白一下再重新解码 —— AI 回复时一卡一卡、闪屏就是这个。现在只在壁纸真的变了才动。
  const cls = prefs.wallpaper && prefs.wallpaper !== 'default' ? 'wp-' + prefs.wallpaper : '';
  ['wp-grid', 'wp-dots', 'wp-ink', 'wp-photo'].forEach(c => { if (c !== cls) wrap.classList.remove(c); });
  if (cls) wrap.classList.add(cls);
  const mediaId = prefs.wallpaper === 'photo' ? (prefs.wallpaperMediaId || '') : prefs.wallpaper === 'default' ? (store.kvGet('chatBgId', '') || '') : '';
  if (wrap.dataset.bgId !== mediaId) {
    wrap.dataset.bgId = mediaId;
    if (!mediaId) wrap.style.backgroundImage = '';
    else {
      const url = await bgUrl(mediaId);
      if (wrap.dataset.bgId === mediaId) wrap.style.backgroundImage = url ? `url("${url}")` : '';
    }
    // 聊天背景自己的深浅：时间、分隔线、输入框文字按它来，不跟桌面壁纸反色走
    if (!mediaId) delete wrap.dataset.tone;
    else {
      try {
        const { imageTone } = await import('./glass.js?v=20261226140000');
        const m = /url\((["']?)(.*?)\1\)/.exec(wrap.style.backgroundImage || '');
        const t = m ? await imageTone(m[2]) : '';
        if (wrap.dataset.bgId === mediaId) { if (t) wrap.dataset.tone = t; else delete wrap.dataset.tone; }
      } catch (_) {}
    }
  }
  const name = page.querySelector('.header-name');
  // live-render 重绘时只带备注不带标题：没有可用名字就别把顶部名字清空
  const nmv = prefs.remark || chat?.title || '';
  if (name && nmv) name.textContent = nmv;
}
