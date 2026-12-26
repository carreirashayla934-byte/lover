// 和角色打电话（2026-12-21）：仿 iPhone「电话」通话界面。
// 语音通话 / 视频通话两种；背景用 聊天设置 › 语音通话背景 / 视频通话背景（全局 kv voiceBgId / videoBgId），
// 没设就用头像虚化。你说话：麦克风识别（浏览器支持时），不支持或想打字就点「键盘」。
// TA 说话：一轮一次 API（只要口语台词），浏览器朗读出来，字幕同步显示。挂断后在聊天里留一条通话记录。
// 图标全部用自己的细线 SVG（用户规则：新 UI 不用用户的图标包）。
import { el, escapeHtml, toast } from '../../ui.js?v=20261226131500';
import * as store from '../../store.js?v=20261226131500';
import { completeChatOnce } from '../../api.js?v=20261226131500';
import { leanMemory, userDisplayName } from './reply-lean.js?v=20261226131500';
import * as STT from '../../system/stt.js?v=20261226131500';
import { applyVoice } from '../../system/persona-rituals.js?v=20261226131500';

const SV = (d, w = 26) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  mute: SV('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16"/>'),
  mic: SV('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  keypad: SV('<circle cx="6" cy="5" r="1.2"/><circle cx="12" cy="5" r="1.2"/><circle cx="18" cy="5" r="1.2"/><circle cx="6" cy="11" r="1.2"/><circle cx="12" cy="11" r="1.2"/><circle cx="18" cy="11" r="1.2"/><circle cx="6" cy="17" r="1.2"/><circle cx="12" cy="17" r="1.2"/><circle cx="18" cy="17" r="1.2"/><circle cx="12" cy="22" r="1.2"/>'),
  speaker: SV('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  speakerOff: SV('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  add: SV('<path d="M12 5v14M5 12h14"/>'),
  video: SV('<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5 21 7.5v9l-5.5-3"/>'),
  contacts: SV('<circle cx="12" cy="9" r="3.5"/><path d="M5.5 19.5c1.2-3 3.7-4.5 6.5-4.5s5.3 1.5 6.5 4.5"/>'),
  end: SV('<path d="M3.2 13.6c4.8-4.4 12.8-4.4 17.6 0l-1.9 2.6-3.6-1.3-.4-2.4a11 11 0 0 0-5.8 0l-.4 2.4-3.6 1.3z" fill="currentColor" stroke="none"/>', 32),
  send: SV('<path d="M12 19V5M6 11l6-6 6 6"/>', 20),
  more: SV('<circle cx="5.5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor"/>'),
  flip: SV('<path d="M4 8h12l-3-3M20 16H8l3 3"/>'),
};

async function mediaUrl(id) {
  if (!id) return '';
  try { const r = await store.getMedia(id); if (r?.blob) return URL.createObjectURL(r.blob); } catch (_) {}
  return '';
}
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/**
 * @param {{chat:object, kind:'voice'|'video', host:HTMLElement, msgs:Array, onLogged?:Function}} o
 */
// ---- 头像取色 → 通话背景渐变（用户：跟随头像的渐变色）----
const TONES = [['#6e6e73', '#2c2c2e'], ['#8e8e93', '#3a3a3c'], ['#58585c', '#1c1c1e'], ['#a1a1a6', '#48484a'], ['#636366', '#242426']]; // 只有黑白灰（用户：电话别是彩色的）
const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const shade = ([r, g, b], k) => [r * k, g * k, b * k];
const lift = ([r, g, b]) => { const y = Math.max(70, Math.min(190, 0.299 * r + 0.587 * g + 0.114 * b)); return [y, y, y]; }; // 只取头像明暗 → 灰阶
export async function avatarGradient(avatar, name = '') {
  let top = null, bot = null;
  if (avatar) {
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = avatar; });
      const c = document.createElement('canvas'); c.width = c.height = 24;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
      const d = x.getImageData(0, 0, 24, 24).data;
      const avg = (y0, y1) => { let r = 0, g = 0, b = 0, n = 0; for (let y = y0; y < y1; y++) for (let xx = 0; xx < 24; xx++) { const i = (y * 24 + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return [r / n, g / n, b / n]; };
      top = lift(avg(0, 10)); bot = lift(avg(14, 24));
    } catch (_) {}
  }
  if (!top) {
    let h = 0; for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    const [a, b] = TONES[h % TONES.length];
    const p = (s) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
    top = p(a); bot = p(b);
  }
  const t1 = hex(...shade(top, .78)), t2 = hex(...shade(top, .5)), b1 = hex(...shade(bot, .42)), b2 = hex(...shade(bot, .2));
  return `radial-gradient(120% 70% at 15% 0%, ${t1} 0%, transparent 70%), radial-gradient(110% 80% at 100% 100%, ${b1} 0%, transparent 75%), linear-gradient(180deg, ${t2} 0%, ${b2} 100%)`;
}

export async function startCall({ chat, kind = 'voice', host, msgs = [], onLogged, incoming = false, reason = '' }) {
  if (!chat) return;
  document.querySelectorAll('.ios-call').forEach(x => x.remove());
  const pid = chat.personaId || '';
  const name = chat.title || chat.name || 'TA';
  const me = await userDisplayName();
  const nc = store.kvGet('namecard', {}) || {};
  const bgId = store.kvGet(kind === 'video' ? 'videoBgId' : 'voiceBgId', '');
  const bg = (await mediaUrl(bgId)) || (kind === 'video' ? chat.avatar || '' : '');
  const grad = bg ? '' : await avatarGradient(chat.avatar || '', name);
  const avatar = chat.avatar || '';

  const root = el('div', { class: `ios-call ios-call--${kind}` });
  root.innerHTML = `
    <div class="ic-bg${bg ? '' : ' ic-bg--plain'}" style="${bg ? `background-image:url('${escapeHtml(bg)}')` : `background:${grad}`}"></div>
    <div class="ic-shade"></div>
    ${kind === 'video' ? `<div class="ic-self">${nc.avatar ? `<img src="${escapeHtml(nc.avatar)}" alt="">` : `<span>${escapeHtml((me || '我').slice(0, 1))}</span>`}</div>` : ''}
    <header class="ic-top">
      ${kind === 'voice' ? `<div class="ic-av">${avatar ? `<img src="${escapeHtml(avatar)}" alt="">` : `<span>${escapeHtml(name.slice(0, 1))}</span>`}</div>` : ''}
      <div class="ic-who"><p class="ic-status">${kind === 'video' ? 'FaceTime 视频…' : '正在呼叫手机…'}</p>
      <h1 class="ic-name">${escapeHtml(name)}</h1></div>
    </header>
    <div class="ic-captions" aria-live="polite"></div>
    <form class="ic-type" hidden><input placeholder="说点什么…" enterkeyhint="send"><button type="submit" aria-label="发送">${IC.send}</button></form>
    ${kind === 'voice' ? `
    <div class="ic-grid">
      <button class="ic-btn on" data-a="speaker"><i>${IC.speaker}</i><span>免提</span></button>
      <button class="ic-btn" data-a="video"><i>${IC.video}</i><span>FaceTime通话</span></button>
      <button class="ic-btn" data-a="mute"><i>${IC.mute}</i><span>静音</span></button>
      <button class="ic-btn" data-a="more"><i>${IC.more}</i><span>更多</span></button>
      <button class="ic-btn ic-btn--end" data-a="end" aria-label="挂断"><i>${IC.end}</i><span>结束</span></button>
      <button class="ic-btn" data-a="keypad"><i>${IC.keypad}</i><span>拨号键盘</span></button>
    </div>` : `
    <div class="ic-vbar">
      <button class="ic-vb" data-a="mute">${IC.mic}</button>
      <button class="ic-vb" data-a="keypad">${IC.keypad}</button>
      <button class="ic-vb on" data-a="speaker">${IC.speaker}</button>
      <button class="ic-vb is-dim" data-a="flip">${IC.flip}</button>
      <button class="ic-vb ic-vb--end" data-a="end" aria-label="挂断">${IC.end}</button>
    </div>`}`;
  (host || document.body).append(root);

  const $ = (s) => root.querySelector(s);
  const statusEl = $('.ic-status'), caps = $('.ic-captions'), form = $('.ic-type'), input = form.querySelector('input');
  const transcript = []; // {who:'me'|'ta', text}
  let secs = 0, tick = 0, connected = false, ended = false, muted = false, speakerOn = true, busy = false;
  let rec = null, abort = null;

  const say = (who, text) => {
    transcript.push({ who, text });
    const line = el('p', { class: `ic-cap ic-cap--${who}` });
    line.innerHTML = `<b>${who === 'ta' ? escapeHtml(name) : '我'}</b>${escapeHtml(text)}`;
    caps.append(line);
    while (caps.children.length > 4) caps.firstElementChild.remove();
  };

  // ---- TA 说话：朗读 ----
  const speak = (text) => new Promise((res) => {
    if (!speakerOn || !('speechSynthesis' in window)) return res();
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN'; u.rate = 1.02; if (chat?.personaId) applyVoice(u, chat.personaId); u.onend = u.onerror = () => res();
      stopListen(); speechSynthesis.speak(u);
      setTimeout(res, Math.min(20000, 800 + text.length * 260));
    } catch (_) { res(); }
  });

  // ---- 你说话：语音识别（有就用），没有就键盘 ----
  // iOS 27 Safari 识别第一次之后会「聋」，朗读（TTS）之后更容易聋（WebKit 326069 / 321436）。
  // 走 js/system/stt.js：每次新实例、拆回调再 abort、聋了递增重试；连着聋就自动打开打字框，不让电话卡住。
  const SR = STT.hasSTT();
  let listenCtl = null, deafRuns = 0;
  const showTyping = (why) => {
    if (!form.hidden) return;
    form.hidden = false; root.querySelector('[data-a="keypad"]')?.classList.add('on');
    if (why) toast(why);
  };
  async function listen() {
    if (!SR || muted || ended || busy || !connected || listenCtl) return;
    if (STT.sttDeafNow()) { showTyping('麦克风暂时没声音，先打字说'); setTimeout(listen, 8000); return; }
    listenCtl = new AbortController();
    const ctl = listenCtl;
    rec = ctl;
    const r = await STT.listen({ lang: 'zh-CN', maxMs: 12000, signal: ctl.signal });
    if (listenCtl === ctl) listenCtl = null;
    rec = null;
    if (ended || ctl.signal.aborted) return;
    if (r.reason === 'ok' && r.text) { deafRuns = 0; userSays(r.text); return; }
    if (r.reason === 'deaf' || r.reason === 'error') {
      if (++deafRuns >= 1) showTyping('这台手机的语音识别没反应，已打开打字框');
      setTimeout(listen, 8000); // 过一会儿再试，恢复了就继续用嘴说
      return;
    }
    if (!busy && !ended) setTimeout(listen, 250); // 只是没说话：接着听
  }
  function stopListen() { try { listenCtl?.abort(); } catch (_) {} listenCtl = null; rec = null; }

  async function taReply(opening = false) {
    busy = true; stopListen();
    statusEl.textContent = '…';
    const recent = msgs.filter(m => (m.role === 'user' || m.role === 'assistant') && m.type !== 'narration').slice(-20)
      .map(m => `${m.role === 'user' ? me : name}：${String(m.content || '').replace(/\s+/g, ' ').slice(0, 120)}`).join('\n');
    const callLines = transcript.map(t => `${t.who === 'me' ? me : name}：${t.text}`).join('\n');
    const mem = await leanMemory(pid, transcript.filter(t => t.who === 'me').slice(-1)[0]?.text || '').catch(() => '');
    // 和聊天一样接上：世界书（按最近聊天 + 通话内容命中）、对方是谁（面具）、现在几点
    const lastSaid = transcript.filter(t => t.who === 'me').slice(-1)[0]?.text || '';
    let wb = { before: '', after: '' };
    try {
      const { buildWorldSegments } = await import('../../worldbook-engine.js?v=20261226131500');
      wb = await buildWorldSegments({ text: lastSaid, recentTexts: [...msgs.slice(-6).map(m => String(m.content || '')), ...transcript.slice(-4).map(t => t.text)], personaId: pid }) || wb;
    } catch (_) {}
    let maskCtx = '';
    try { const { buildMaskContext } = await import('../../mask-engine.js?v=20261226131500'); maskCtx = await buildMaskContext(pid); } catch (_) {}
    // 角色时区（2026-12-26）：时间块和单聊同一套；TA 在国外时按 TA 那边的钟点说话
    let nowLine = '';
    try {
      const RL = await import('./reply-lean.js?v=20261226131500');
      const cp = (store.kvGet('chatPrefs', {}) || {})[chat.id] || {};
      const h = RL.charDate(cp.charTz || '', Date.now()).getHours();
      nowLine = RL.buildTimeBlock({ charName: name, userName: me, charTz: cp.charTz || '', charCity: cp.charCity || '' })
        + `\n电话里说的话要符合你那边的时间：${h < 5 || h >= 23 ? '你那边已经很晚了，自然会提到夜深、困、睡不着之类，别说白天才会做的事' : '按你那边这个时间段该在做的事来说'}。`;
    } catch (_) {}
    const rule = `【通话中】你是「${name}」，正在和「${me}」打${kind === 'video' ? '视频' : '语音'}电话。只输出你嘴上说出来的话：口语、自然、1 到 3 句短句；不要 JSON、不要动作描写、不要括号旁白、不要加名字前缀。${kind === 'video' ? '你们能看见彼此，可以提一句看到的对方。' : ''}`;
    const user = [recent ? `【刚才的聊天记录】\n${recent}` : '', callLines ? `【这通电话里说过的】\n${callLines}` : '',
      opening ? (incoming ? `（是你主动打给对方的，对方刚接起来。你先开口，说说为什么打来。${reason ? `这次打来大概是因为：${reason}——用你自己的性格和说话方式讲，不要照抄这句。` : ''}）` : `（电话刚接通，你先开口。）`) : `（轮到你说。）`].filter(Boolean).join('\n\n');
    abort = new AbortController();
    let text = '';
    try {
      text = await completeChatOnce([{ role: 'user', content: user }], abort.signal,
        { before: wb.before || '', after: [wb.after, rule, nowLine, maskCtx ? '【对方是谁】' + maskCtx : '', mem ? '【记忆】\n' + mem : ''].filter(Boolean).join('\n\n'), roleId: pid });
    } catch (e) { if (!ended) toast('TA 没听清：' + (e.message || e)); }
    text = String(text || '').replace(/^```[\s\S]*?\n|```$/g, '').replace(/^\s*[{[][\s\S]*$/, (j) => { try { const o = JSON.parse(j); return (o.messages || [o.reply || '']).join(' '); } catch (_) { return ''; } })
      .replace(/[（(][^）)]*[）)]/g, '').replace(new RegExp('^' + name + '[:：]\\s*'), '').trim();
    if (ended) return;
    statusEl.textContent = fmt(secs);
    if (text) { say('ta', text); await speak(text); }
    busy = false;
    if (!ended) listen();
  }
  function userSays(t) {
    if (ended || !t) return;
    say('me', t);
    taReply(false);
  }

  // ---- 接通 ----
  const ringT = setTimeout(() => {
    if (ended) return;
    connected = true; root.classList.add('is-live');
    statusEl.textContent = '00:00';
    tick = setInterval(() => { secs++; if (!busy) statusEl.textContent = fmt(secs); }, 1000);
    taReply(true);
  }, incoming ? 300 : 2200);

  // ---- 按钮 ----
  async function end() {
    if (ended) return; ended = true;
    clearTimeout(ringT); clearInterval(tick); stopListen();
    try { abort?.abort(); } catch (_) {}
    try { speechSynthesis.cancel(); } catch (_) {}
    statusEl.textContent = connected ? '通话结束' : '已取消';
    root.classList.add('is-ending');
    // 留痕：聊天里一条通话记录（下一轮聊天 TA 记得这通电话），通话 App 里一条记录
    try {
      const label = kind === 'video' ? '视频通话' : '语音通话';
      const content = connected ? `${label} ${fmt(secs)}` : `${label} 已取消`;
      const recd = { id: store.uid(), chatId: chat.id, role: 'user', type: 'call', content,
        extra: { kind, duration: secs, transcript: transcript.slice(-30) }, createdAt: Date.now() };
      if (chat.id) {
        await store.put('messages', recd);
        await store.put('chats', { ...chat, preview: `[${label}]`, updatedAt: Date.now() });
      }
      const logs = store.kvGet('callLogs', []) || [];
      logs.unshift({ num: name, at: Date.now(), duration: secs, kind, personaId: pid, dir: incoming ? 'in' : 'out' });
      await store.kvSet('callLogs', logs.slice(0, 100));
      onLogged?.(recd);
    } catch (_) {}
    setTimeout(() => root.remove(), 700);
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'end') return end();
    if (b.classList.contains('is-dim')) return;
    if (a === 'mute') {
      muted = !muted; b.classList.toggle('on', muted);
      if (kind === 'video') b.innerHTML = muted ? IC.mute : IC.mic;
      muted ? stopListen() : listen();
    } else if (a === 'speaker') {
      speakerOn = !speakerOn; b.classList.toggle('on', speakerOn);
      const ic = b.querySelector('i') || b; ic.innerHTML = speakerOn ? IC.speaker : IC.speakerOff;
      if (!speakerOn) try { speechSynthesis.cancel(); } catch (_) {}
    } else if (a === 'more') {
      const off = root.classList.toggle('no-caps'); b.classList.toggle('on', off);
      toast(off ? '已隐藏字幕' : '已显示字幕');
    } else if (a === 'keypad') {
      form.hidden = !form.hidden; b.classList.toggle('on', !form.hidden);
      if (!form.hidden) input.focus();
    } else if (a === 'video') {
      end(); setTimeout(() => startCall({ chat, kind: 'video', host, msgs, onLogged }), 750);
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = input.value.trim(); if (!t || !connected || busy) return;
    input.value = ''; userSays(t);
  });
  if (!SR) { form.hidden = false; root.querySelector('[data-a="keypad"]')?.classList.add('on'); }
  return { end };
}
