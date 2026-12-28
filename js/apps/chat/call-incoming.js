// TA 打给你（2026-12-22）：仿 iPhone 来电。
// 用着手机时先是顶部烟玻璃横幅（头像、名字、拒绝/接听）；点横幅展开全屏来电：
// 小灰字「手机」+ 大细体名字，下方「提醒我 / 信息」，再下「拒绝 / 接听」（Apple 支持文档里的布局）。
// 30 秒没接 = 未接来电；拒绝 = 已拒绝；信息 = 拒绝并用一句快捷回复发进聊天；提醒我 = 1 小时后提醒回电。
// 接听后进 call-screen.js 的通话界面，TA 先开口说为什么打来。背景 = 头像取色渐变。图标自绘细线 SVG。
import { el, escapeHtml, toast } from '../../ui.js?v=20261228122454';
import * as store from '../../store.js?v=20261228122454';
import { startCall, avatarGradient } from './call-screen.js?v=20261228122454';

const SV = (d, w = 26, fill = false) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const HANDSET = '<path d="M6.6 2.8c.6-.3 1.3-.1 1.6.5l1.9 3.4c.3.6.2 1.3-.3 1.7L8.4 9.6c1.1 2.4 3.4 4.8 6 6l1.2-1.4c.4-.5 1.1-.6 1.7-.3l3.4 1.9c.6.3.8 1 .5 1.6l-1 2c-.5 1-1.6 1.6-2.7 1.4C10.4 19.8 4.2 13.6 3.2 6.5c-.2-1.1.4-2.2 1.4-2.7z"/>';
const I = {
  accept: SV(HANDSET, 30, true),
  decline: SV('<path d="M3.2 13.6c4.8-4.4 12.8-4.4 17.6 0l-1.9 2.6-3.6-1.3-.4-2.4a11 11 0 0 0-5.8 0l-.4 2.4-3.6 1.3z"/>', 32, true),
  alarm: SV('<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.2 1.6M4 5.5 6.5 3.2M20 5.5 17.5 3.2"/>', 24),
  msg: SV('<path d="M12 4c4.7 0 8.5 3 8.5 6.8s-3.8 6.8-8.5 6.8c-.9 0-1.7-.1-2.5-.3L5.2 19.5l1-3.4C4.5 14.8 3.5 12.9 3.5 10.8 3.5 7 7.3 4 12 4z"/>', 24),
};
const REPLIES = ['现在不方便接听，等下回你', '我在路上，到了打给你', '有什么事吗？先打字说'];

// ---- 铃声：WebAudio 两音交替 + 震动（不用外部音频文件）----
function ringer() {
  let ctx = null, t = 0, alive = true;
  const beat = () => {
    if (!alive) return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      const now = ctx.currentTime;
      [[784, 0], [988, .16], [784, .32], [988, .48]].forEach(([f, d]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, now + d); g.gain.linearRampToValueAtTime(.12, now + d + .02); g.gain.exponentialRampToValueAtTime(.001, now + d + .15);
        o.connect(g).connect(ctx.destination); o.start(now + d); o.stop(now + d + .16);
      });
    } catch (_) {}
    try { navigator.vibrate?.([400, 200, 400]); } catch (_) {}
    t = setTimeout(beat, 2400);
  };
  beat();
  return () => { alive = false; clearTimeout(t); try { navigator.vibrate?.(0); } catch (_) {} try { ctx?.close(); } catch (_) {} };
}

async function logCall(chat, pid, name, what) {
  const logs = store.kvGet('callLogs', []) || [];
  logs.unshift({ num: name, at: Date.now(), duration: 0, kind: 'voice', personaId: pid, dir: 'in', [what]: true });
  await store.kvSet('callLogs', logs.slice(0, 100));
  if (!chat?.id) return;
  const content = what === 'missed' ? '未接来电' : '已拒绝来电';
  await store.put('messages', { id: store.uid(), chatId: chat.id, role: 'assistant', type: 'call', content: `语音通话 ${content}`,
    extra: { kind: 'voice', duration: 0, dir: 'in', [what]: true, transcript: [] }, createdAt: Date.now() });
  await store.put('chats', { ...chat, preview: `[${content}]`, updatedAt: Date.now() });
  window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: chat.id } }));
}

/** TA 打来。chat = 单聊（含 personaId / title / avatar）。 */
export async function ringIncoming(chat, opts = {}) {
  if (!chat || document.querySelector('.ios-call, .ic-in')) return false;
  if (((store.kvGet('chatPrefs', {}) || {})[chat.id] || {}).offlineMode) return false;   // 线下模式：人就在面前，不来电
  const host = document.getElementById('screen') || document.body;
  const pid = chat.personaId || '';
  const name = chat.title || chat.name || 'TA';
  const avatar = chat.avatar || '';
  const grad = await avatarGradient(avatar, name);
  const avHtml = avatar ? `<img src="${escapeHtml(avatar)}" alt="">` : `<span>${escapeHtml(name.slice(0, 1))}</span>`;

  const root = el('div', { class: 'ic-in' });
  root.innerHTML = `
    <div class="ic-in-banner" role="button" aria-label="展开来电">
      <div class="ic-in-av">${avHtml}</div>
      <div class="ic-in-who"><small>手机</small><b>${escapeHtml(name)}</b></div>
      <button class="ic-in-c ic-in-c--no" data-a="decline" aria-label="拒绝">${I.decline}</button>
      <button class="ic-in-c ic-in-c--yes" data-a="accept" aria-label="接听">${I.accept}</button>
    </div>
    <div class="ic-in-full" hidden>
      <div class="ic-in-bg" style="background:${grad}"></div>
      <header><small>手机</small><h1>${escapeHtml(name)}</h1></header>
      <div class="ic-in-mid"><div class="ic-in-bigav">${avHtml}</div></div>
      <div class="ic-in-acts">
        <button class="ic-in-sm" data-a="remind">${I.alarm}<span>提醒我</span></button>
        <button class="ic-in-sm" data-a="message">${I.msg}<span>信息</span></button>
        <button class="ic-in-big ic-in-c--no" data-a="decline"><i>${I.decline}</i><span>拒绝</span></button>
        <button class="ic-in-big ic-in-c--yes" data-a="accept"><i>${I.accept}</i><span>接听</span></button>
      </div>
      <div class="ic-in-sheet" hidden></div>
    </div>`;
  host.append(root);
  const stopRing = ringer();
  let done = false;
  const finish = () => { if (done) return false; done = true; clearTimeout(missT); stopRing(); root.classList.add('is-out'); setTimeout(() => root.remove(), 320); return true; };
  const missT = setTimeout(() => { if (finish()) logCall(chat, pid, name, 'missed'); }, 30000);

  const full = root.querySelector('.ic-in-full');
  root.querySelector('.ic-in-banner').addEventListener('click', (e) => {
    if (e.target.closest('[data-a]')) return;
    full.hidden = false; root.classList.add('is-full');
  });
  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'accept') {
      if (!finish()) return;
      let msgs = [];
      if (chat.id) try { msgs = ((await store.getAll('messages')) || []).filter(m => m.chatId === chat.id).sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0)); } catch (_) {}
      startCall({ chat, kind: 'voice', host, msgs, incoming: true, reason: opts.reason || '' });
    } else if (a === 'decline') {
      if (finish()) logCall(chat, pid, name, 'declined');
    } else if (a === 'remind') {
      if (!finish()) return;
      const rs = store.kvGet('callbackReminders', []) || [];
      rs.push({ personaId: pid, chatId: chat.id || '', name, at: Date.now() + 3600e3 });
      await store.kvSet('callbackReminders', rs);
      logCall(chat, pid, name, 'declined');
      toast(`1 小时后提醒你给 ${name} 回电`);
    } else if (a === 'message') {
      const sh = root.querySelector('.ic-in-sheet');
      sh.hidden = false;
      sh.innerHTML = REPLIES.map(t => `<button data-r="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('') + `<button data-r="" class="is-custom">自定…</button>`;
    }
  });
  root.querySelector('.ic-in-sheet').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    let t = b.dataset.r;
    if (!t) { t = (prompt('回复 ' + name) || '').trim(); if (!t) return; }
    if (!finish()) return;
    await logCall(chat, pid, name, 'declined');
    if (chat.id) {
      await store.put('messages', { id: store.uid(), chatId: chat.id, role: 'user', type: 'dialogue', content: t, createdAt: Date.now() + 1 });
      await store.put('chats', { ...chat, preview: t, updatedAt: Date.now() });
      window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: chat.id } }));
    }
    toast('已发送：' + t);
  });
  return true;
}

// ---- 「提醒我」到点：顶部横幅「给 TA 回电」----
let remT = 0;
export function startCallbackReminders() {
  if (remT) return;
  const tick = async () => {
    const rs = store.kvGet('callbackReminders', []) || [];
    const now = Date.now(), due = rs.filter(r => r.at <= now), rest = rs.filter(r => r.at > now);
    if (!due.length) return;
    await store.kvSet('callbackReminders', rest);
    const r = due[0];
    const chats = (await store.getAll('chats')) || [];
    const chat = chats.find(c => c.id === r.chatId) || chats.find(c => c.personaId === r.personaId) || { id: '', title: r.name, personaId: r.personaId };
    const host = document.getElementById('screen') || document.body;
    const b = el('div', { class: 'ic-in ic-rem' });
    b.innerHTML = `<div class="ic-in-banner"><div class="ic-in-who"><small>提醒</small><b>给 ${escapeHtml(r.name)} 回电</b></div>
      <button class="ic-in-c ic-in-c--no" data-a="x" aria-label="关闭">${SV('<path d="M6 6l12 12M18 6 6 18"/>', 18)}</button>
      <button class="ic-in-c ic-in-c--yes" data-a="call" aria-label="回电">${I.accept}</button></div>`;
    host.append(b);
    const close = () => b.remove();
    b.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      close(); if (a === 'call') startCall({ chat, kind: 'voice', host });
    });
    setTimeout(close, 20000);
  };
  remT = setInterval(tick, 30000); setTimeout(tick, 3000);
}
