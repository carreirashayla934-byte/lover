// 聊天卡片（2026-12-22，用户参考 IMG_2407–2411）：音乐 / 位置 / 亲属卡，外加转账、亲属卡的收下与退还。
// 外形用我们自己的气泡圆角，不带尾巴（用户：对方有角标，我们按自己的气泡方框就行）。
// TA 也能发：回复里单独一条写标签，这里解析成卡片或动作：
//   ［音乐：歌名｜歌手］ ［位置：地名｜距离］ ［亲属卡：每月额度］
//   ［收下转账］ ［退还转账］ ［收下亲属卡］ ［退还亲属卡］
import { el, escapeHtml, toast } from '../../ui.js?v=20261228040552';
import * as store from '../../store.js?v=20261228040552';
import { getChatPrefs } from '../../chat-prefs.js?v=20261228040552';

import { applyVoice } from '../../system/persona-rituals.js?v=20261228040552';
import * as TTS from '../../system/tts.js?v=20261228040552';
export const APPLE = '<svg class="cc-apl" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d="M16.4 12.7c0-2 1.6-3 1.7-3.1-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.3 2-1.4 2.4-.4 6 1 8 .7 1 1.5 2 2.5 2 1 0 1.4-.6 2.6-.6s1.5.6 2.6.6c1.1 0 1.8-1 2.4-2 .8-1.1 1.1-2.2 1.1-2.3 0 0-2.1-.8-2.1-3zM14.5 6.5c.5-.7.9-1.6.8-2.5-.8 0-1.8.5-2.4 1.2-.5.6-1 1.5-.8 2.4.9.1 1.8-.4 2.4-1.1z"/></svg>';
export const CARD_TYPES = ['music', 'location', 'familycard', 'redpacket', 'voice'];

export const CARD_RULE = '【卡片·钱·你真的能发】你不只会打字，还能像真人一样发卡片、发钱。下面这些标签会直接变成真的卡片，钱会真的进对方的钱包：'
  + '\n- 「［红包：金额｜祝福语］」发红包。节日、生日、纪念日、哄人、道歉、庆祝、对方考得好、想逗对方开心时都可以发，金额按你的身份和性格来（如 5.20、52、66、188、520）。'
  + '\n- 「［转账：金额｜备注］」转账。对方说没钱、想买东西、要交钱、生病、打车、吃饭你想请客时用，金额要符合场景。'
  + '\n- 「［亲属卡：每月额度］」送亲属卡，让对方每月花你的钱。关系亲近、想长期照顾对方、对方经济紧张、或你本来就大方宠人时送；额度按你的身份来（如 500、2000、10000）。'
  + '\n- 「［语音：你要说的话］」发一条语音。想撒娇、哄人、困了懒得打字、在走路、情绪上头、想让对方听听你的声音时用；里面写你嘴上说的原话，口语，可以带语气词，不写动作和旁白。'
  + '\n- 「［音乐：歌名｜歌手］」分享真实存在的歌，想让对方看到某句歌词就写「［音乐：歌名｜歌手｜那句歌词］」（歌词要是真的）；「［位置：地名｜大概距离］」发位置。'
  + '\n- 对方给你发的红包、转账、亲属卡你还没处理时，按性格决定：「［领取红包］」「［收下转账］」「［退还转账］」「［收下亲属卡］」「［退还亲属卡］」。'
  + '\n规则：只要你这一轮说了要给钱、发红包、转账、送卡，就必须在 messages 里真的单独放一条对应标签，绝不能只用嘴说「给你转了」「红包发你了」却不发标签。标签单独成一条，前后不带别的字。合适就用，不必每轮都用。';

const TAG = /[［\[【]\s*(语音|音乐|位置|亲属卡|红包|转账|领取红包|领红包|收下红包|收下转账|退还转账|收下亲属卡|退还亲属卡)\s*(?:[:：]\s*([^］\]】]*?))?\s*[］\]】]/g;
const money = (v, d) => { const n = Number(String(v || '').replace(/[^\d.]/g, '')); return n > 0 ? Math.round(n * 100) / 100 : d; };

/** 把回复里的卡片标签抽出来：返回 { segments（去掉标签后）, acts } */
export function extractCardTags(segments) {
  const acts = [], out = [];
  for (const seg of segments) {
    const str = String(seg);
    let hit = false;
    const rest = str.replace(TAG, (_all, k, arg = '') => {
      const parts = String(arg).split(/[｜|/／]/).map(x => x.trim()).filter(Boolean);
      const before = acts.length;
      if (k === '语音' && String(arg).trim()) { const t = String(arg).trim(); acts.push({ type: 'voice', extra: { text: t, sec: voiceSec(t) } }); }
      else if (k === '音乐' && parts[0]) acts.push({ type: 'music', extra: { title: parts[0], artist: parts[1] || '', lyric: parts.slice(2).join(' ') } });
      else if (k === '位置' && parts[0]) acts.push({ type: 'location', extra: { name: parts[0], dist: parts[1] || '' } });
      else if (k === '亲属卡') acts.push({ type: 'familycard', extra: { limit: money(parts[0], 1000), status: 'pending' } });
      else if (k === '红包') acts.push({ type: 'redpacket', extra: { amount: money(parts[0], 6.66), greeting: parts.slice(1).join(' ') || '恭喜发财，大吉大利', status: 'pending' } });
      else if (k === '转账') acts.push({ type: 'transfer', extra: { amount: money(parts[0], 52), note: parts.slice(1).join(' ') } });
      else if (k === '领取红包' || k === '领红包' || k === '收下红包') acts.push({ resolve: 'redpacket', status: 'opened' });
      else if (k === '收下转账') acts.push({ resolve: 'transfer', status: 'received' });
      else if (k === '退还转账') acts.push({ resolve: 'transfer', status: 'returned' });
      else if (k === '收下亲属卡') acts.push({ resolve: 'familycard', status: 'joined' });
      else if (k === '退还亲属卡') acts.push({ resolve: 'familycard', status: 'returned' });
      if (acts.length === before) return _all;
      hit = true; return ' ';
    });
    if (!hit) { out.push(seg); continue; }
    const left = rest.replace(/\s+/g, ' ').trim();
    if (left && /[\p{L}\p{N}]/u.test(left)) out.push(left);
  }
  return { segments: out, acts };
}

/** 语音时长：中文大约每秒 4 个字，1–60 秒 */
export const voiceSec = (t) => Math.max(1, Math.min(60, Math.ceil(String(t || '').length / 4)));

/** 给 lean 转写稿用的一行 */
export function cardLine(m, who) {
  const x = m.extra || {};
  if (m.type === 'voice') return `［语音］${m.extra?.text || ''}`;
  if (m.type === 'music') return `［分享了歌《${x.title || ''}》${x.artist ? ' - ' + x.artist : ''}］`;
  if (m.type === 'location') return `［发了位置：${x.name || ''}${x.dist ? '，' + x.dist : ''}］`;
  if (m.type === 'redpacket') return `［发了红包 ¥${Number(x.amount || 0).toFixed(2)}「${x.greeting || ''}」，${x.status === 'opened' ? '已被领取' : '还没被领'}］`;
  if (m.type === 'transfer') return `［转账 ¥${Number(x.amount || 0).toFixed(2)}${x.note ? '，备注：' + x.note : ''}］`;
  if (m.type === 'familycard') return `［送了亲属卡，每月 ¥${x.limit || 0}，${x.status === 'joined' ? '对方已收下' : x.status === 'returned' ? '对方退还了' : '对方还没收'}］`;
  return '';
}

const NOTE = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M9 17.5a2.5 2.5 0 1 1-2.5-2.5c.4 0 .7.1 1 .2V5.5l11-2v11.5a2.5 2.5 0 1 1-2.5-2.5c.4 0 .7.1 1 .2V7.3l-8 1.4z"/></svg>';
const PIN = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M12 2.5a6.5 6.5 0 0 1 6.5 6.5c0 4.6-6.5 12.5-6.5 12.5S5.5 13.6 5.5 9A6.5 6.5 0 0 1 12 2.5zm0 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
// 手绘小地图（自己画，不拉外部瓦片）：街道、公园、河、红色定位针
const MAP = `<svg class="cc-map__svg" viewBox="0 0 240 110" preserveAspectRatio="xMidYMid slice"><rect width="240" height="110" fill="#eef0ea"/>
  <path d="M120 0c-10 30 30 40 20 70s-40 25-30 40h40c-6-18 30-20 26-48S150 22 160 0z" fill="#cde8c8"/>
  <path d="M0 78c40-10 70 8 110-6s70-30 130-14v14c-55-14-80 6-126 18S36 82 0 92z" fill="#a9d4f0"/>
  <g stroke="#fff" stroke-width="5" fill="none"><path d="M0 36h240M60 0v110M190 0v110M0 64 240 40"/></g>
  <g stroke="#f6d58e" stroke-width="3" fill="none"><path d="M30 0 90 110M150 0l40 110"/></g>
  <g transform="translate(120 34)"><path d="M0-16a9 9 0 0 1 9 9c0 7-9 17-9 17S-9 0-9-7a9 9 0 0 1 9-9z" fill="#ef5a4c" stroke="#fff" stroke-width="1.5"/><circle cy="-7" r="3" fill="#fff"/></g></svg>`;

const ENV = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2.6"/><path d="M5 8.2c2.2 1.9 4.5 2.8 7 2.8s4.8-.9 7-2.8"/><circle cx="12" cy="11.2" r="1.9"/></svg>';
const W = () => import('../../system/wallet.js?v=20261228040552');
const fmtY = (n) => '¥' + (Number(n) || 0).toFixed(2);

function av(src, name) {
  return src ? `<img src="${escapeHtml(src)}" alt="">` : `<span>${escapeHtml(String(name || '?').slice(0, 1))}</span>`;
}

/** 卡片内层 HTML（放进 .fh-special-bubble） */
export function cardHtml(m, mine, chat, me) {
  const x = m.extra || {};
  if (m.type === 'voice') {
    const text = x.text || String(m.content || '').replace(/^［语音］/, '');
    const sec = x.sec || voiceSec(text);
    const style = (chat?.id && getChatPrefs(chat.id).voiceStyle) || 'ipod';
    // 波形：按文字算出固定的一串高度，每条语音长得不一样，但重开不变
    let h = 7; const bars = Array.from({ length: Math.min(28, 10 + sec) }, (_, i) => { h = (h * 31 + text.charCodeAt(i % Math.max(1, text.length)) + i) % 97; return 22 + (h % 70); });
    const wave = `<span class="cc-voice__wave">${bars.map((v, i) => `<i style="height:${v}%;--k:${(i / bars.length).toFixed(3)}"></i>`).join('')}</span>`;
    const ico = style === 'vinyl' ? '<span class="cc-voice__disc"><i></i></span>' : `<span class="cc-voice__btn">${PLAY}</span>`;
    const open = style === 'plain' || x.open;
    return `<div class="cc-voice vs-${escapeHtml(style)}${open ? ' is-open' : ''}" data-cc="voice">
      <button class="cc-voice__bar" aria-label="播放语音">${ico}${wave}<b>${sec}″</b></button>
      <div class="cc-voice__txt"><p>${escapeHtml(text)}</p></div>
      <div class="cc-voice__foot"><small>VOICE</small><button class="cc-voice__tt">${open ? '收起' : '转文字'}</button></div></div>`;
  }
  if (m.type === 'music' && x.lyric) {
    // 歌词卡（用户参考 IMG_2607/2609）：封面 + 大字歌词 + 0:52，分隔线下歌名 + Music
    return `<div class="cc-music cc-lyric" data-cc="music"><div class="cc-lyric__top"><div class="cc-music__art"${x.cover ? ` style="background-image:url('${escapeHtml(x.cover)}')"` : ''}>${x.cover ? '' : NOTE}</div>
      <p class="cc-lyric__l">${escapeHtml(x.lyric)}</p></div><div class="cc-lyric__t">${x.at || '0:30'}</div>
      <div class="cc-lyric__bot"><b>${escapeHtml(x.title || '')}</b><small>${APPLE}Music</small></div></div>`;
  }
  if (m.type === 'music') {
    return `<div class="cc-music" data-cc="music"><div class="cc-music__art"${x.cover ? ` style="background-image:url('${escapeHtml(x.cover)}')"` : ''}>${x.cover ? '' : NOTE}</div>
      <div class="cc-music__txt"><b>${escapeHtml(x.title || '')}</b><small>${APPLE}Music</small></div>
      <button class="cc-music__play" aria-label="播放">${PLAY}</button></div>`;
  }
  if (m.type === 'location') {
    return `<div class="cc-map${mine ? ' is-mine' : ''}" data-cc="location"><div class="cc-map__img">${MAP}</div>
      <div class="cc-map__foot"><b>${escapeHtml(x.name || '位置')}</b>${x.dist ? `<span>距你约 ${escapeHtml(x.dist)}</span>` : ''}<small>${PIN}Maps</small></div></div>`;
  }
  if (m.type === 'redpacket') {
    const done = x.status === 'opened';
    const st = done ? (mine ? '已被领取' : '已领取') : (mine ? '等待对方领取' : '领取红包');
    return `<div class="cc-rp${done ? ' is-done' : ''}" data-cc="redpacket"><span class="cc-rp__ic">${ENV}</span>
      <div class="cc-rp__txt"><b>${escapeHtml(x.greeting || '恭喜发财，大吉大利')}</b><span>${st}</span></div><small>红包</small></div>`;
  }
  if (m.type === 'familycard') {
    const st = x.status === 'joined' ? '已加入家庭' : x.status === 'returned' ? '已退还' : (mine ? '等待对方接收' : '送你一张亲属卡');
    const a = mine ? me : { avatar: chat.avatar, name: chat.title };
    const b = mine ? { avatar: chat.avatar, name: chat.title } : me;
    return `<div class="cc-fam" data-cc="familycard"><div class="cc-fam__avs"><i>${av(a?.avatar, a?.name)}</i><i>${av(b?.avatar, b?.name)}</i></div>
      <b>${st}</b><button class="cc-fam__btn">查看详情</button></div>`;
  }
  return '';
}

/** 卡片点击：音乐播放 / 位置开地图 / 亲属卡详情（对方送的还能收下或退还） */
export function bindCard(node, m, ctx) {
  const box = node.querySelector('[data-cc]'); if (!box) return;
  const x = m.extra || {};
  if (m.type === 'music') {
    import('../../system/music-player.js?v=20261228040552').then(async (MP) => {
      if (!x.cover) try { const hit = await MP.lookupPreview({ title: x.title, artist: x.artist }); if (hit?.artwork) { const art = box.querySelector('.cc-music__art'); if (art) { art.style.backgroundImage = `url('${hit.artwork}')`; art.innerHTML = ''; } } } catch (_) {}
      box.addEventListener('click', () => { MP.play({ title: x.title, artist: x.artist }); toast('正在播放 ' + x.title); });
    }).catch(() => {});
  } else if (m.type === 'location') {
    box.addEventListener('click', () => window.open('https://maps.apple.com/?q=' + encodeURIComponent(x.name || ''), '_blank'));
  } else if (m.type === 'familycard') {
    box.querySelector('.cc-fam__btn')?.addEventListener('click', () => famSheet(m, ctx));
  } else if (m.type === 'redpacket') {
    box.addEventListener('click', () => rpSheet(m, ctx));
  } else if (m.type === 'voice') {
    const text = x.text || String(m.content || '').replace(/^［语音］/, '');
    const tt = box.querySelector('.cc-voice__tt');
    tt?.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = box.classList.toggle('is-open'); tt.textContent = open ? '收起' : '转文字';
      store.put('messages', { ...m, extra: { ...x, open } }).catch(() => {}); x.open = open;
    });
    box.querySelector('.cc-voice__bar')?.addEventListener('click', () => playVoice(box, text, x.sec || voiceSec(text), m.role === 'user', ctx?.chat?.personaId || ''));
  }
}

// 播放：用系统朗读把这条语音念出来；波形按时长走一遍进度。再点一下停。
let playing = null;
function playVoice(box, text, sec, mine, roleId = '') {
  const stop = () => { if (!playing) return; clearTimeout(playing.t); playing.box.classList.remove('is-playing'); playing.box.style.removeProperty('--vdur'); TTS.stop(); playing = null; };
  if (playing?.box === box) return stop();
  stop();
  TTS.unlock();   // iOS：在这次点击里先解锁播放
  box.style.setProperty('--vdur', sec + 's');
  void box.offsetWidth; box.classList.add('is-playing');
  const me = playing = { box, t: setTimeout(stop, sec * 1000 + 15000) };
  // 角色音色（tts.js）：配了语音接口就用 TA 的音色，没配用手机自带朗读
  TTS.speak(text, { roleId: mine ? '' : roleId, mine }).then(() => { if (playing === me) { clearTimeout(me.t); me.t = setTimeout(stop, 200); } });
}

/** 浮层：白卡 + 角外 ✕（用户指定样式） */
function popup(host, html) {
  const mask = el('div', { class: 'modal-mask show cc-pop-mask' });
  const box = el('div', { class: 'cc-pop' });
  box.innerHTML = `<button class="cc-pop__x" data-a="x" aria-label="关闭"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>${html}`;
  mask.append(box); host.append(mask);
  const close = () => mask.remove();
  mask.addEventListener('click', (e) => { if (e.target === mask || e.target.closest('[data-a="x"]')) close(); });
  return { mask, box, close };
}

/** 红包：对方发的可以「拆」，钱进零钱；自己发的看状态 */
function rpSheet(m, ctx) {
  const x = m.extra || {};
  const mine = m.role === 'user';
  const from = mine ? '我' : (ctx.chat?.title || 'TA');
  const canOpen = !mine && x.status !== 'opened';
  const body = (opened) => `<div class="cc-rpo${opened ? ' is-open' : ''}"><span class="cc-rpo__ic">${ENV}</span>
      <div class="cc-rpo__from">${escapeHtml(from)}的红包</div><div class="cc-rpo__g">${escapeHtml(x.greeting || '恭喜发财，大吉大利')}</div>
      ${opened || mine ? `<div class="cc-rpo__amt">${fmtY(x.amount)}</div><div class="cc-rpo__st">${mine ? (x.status === 'opened' ? (ctx.chat?.title || 'TA') + ' 已领取' : '等待对方领取') : '已存入零钱，可在钱包查看'}</div>`
        : '<button class="cc-rpo__open" data-a="open">拆</button>'}</div>`;
  const p = popup(ctx.host, body(!canOpen));
  p.box.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-a="open"]')) return;
    await setStatus(m, 'opened');
    try { const w = await W(); await w.creditWalletBalance(Number(x.amount) || 0, `${ctx.chat?.title || 'TA'} 的红包`, x.greeting || '', '红包'); } catch (_) {}
    p.box.innerHTML = p.box.querySelector('.cc-pop__x').outerHTML + body(true);
    ctx.rerender?.(m);
  });
}

/** 对方发来的转账：收下进零钱 / 退还 */
export function bindTransfer(node, m, ctx) {
  const box = node.querySelector('.cc-pay'); if (!box) return;
  box.style.cursor = 'pointer';
  box.addEventListener('click', () => {
    const x = m.extra || {};
    const mine = m.role === 'user';
    const pending = !x.status && !x.returned;
    const st = x.returned ? '已退还' : x.status === 'received' ? '已收款' : (mine ? '等待对方收款' : '待你收款');
    const p = popup(ctx.host, `<div class="cc-tro"><div class="cc-tro__from">${mine ? '转账给 ' + escapeHtml(ctx.chat?.title || 'TA') : escapeHtml(ctx.chat?.title || 'TA') + ' 转账给你'}</div>
      <div class="cc-tro__amt">${fmtY(x.amount)}</div>${x.note ? `<div class="cc-tro__note">${escapeHtml(x.note)}</div>` : ''}<div class="cc-tro__st">${st}</div>
      ${!mine && pending ? '<div class="cc-tro__row"><button class="cc-pill" data-a="ret">退还</button><button class="cc-pill is-on" data-a="ok">收款</button></div>' : ''}</div>`);
    p.box.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (a !== 'ok' && a !== 'ret') return;
      p.close();
      await setStatus(m, a === 'ok' ? 'received' : 'returned');
      if (a === 'ok') { try { const w = await W(); await w.creditWalletBalance(Number(x.amount) || 0, `${ctx.chat?.title || 'TA'} 的转账`, x.note || '', '转账'); } catch (_) {} toast('已收款，存入零钱'); }
      ctx.rerender?.(m);
    });
  });
}

function famSheet(m, ctx) {
  const x = m.extra || {};
  const mine = m.role === 'user';
  const host = ctx.host;
  const mask = el('div', { class: 'modal-mask show' });
  const sheet = el('div', { class: 'modal-sheet' });
  const canAct = !mine && (!x.status || x.status === 'pending');
  sheet.innerHTML = `<h3>亲属卡</h3>
    <div class="cc-fam-detail"><div><span>每月额度</span><b>¥${Number(x.limit || 0).toFixed(2)}</b></div>
      <div><span>状态</span><b>${x.status === 'joined' ? '已加入家庭' : x.status === 'returned' ? '已退还' : '待接收'}</b></div>
      <div><span>${mine ? '送给' : '来自'}</span><b>${escapeHtml(ctx.chat?.title || 'TA')}</b></div></div>
    <div class="modal-row">${canAct ? '<button class="btn-cancel" data-a="ret">退还</button><button class="modal-ok" data-a="ok">收下</button>' : '<button class="btn-cancel" data-a="x">关闭</button>'}</div>`;
  mask.append(sheet); host.append(mask);
  const close = () => mask.remove();
  mask.addEventListener('click', async (e) => {
    if (e.target === mask) return close();
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    close();
    if (a === 'ok' || a === 'ret') {
      await setStatus(m, a === 'ok' ? 'joined' : 'returned');
      if (a === 'ok') { try { const w = await W(); w.addFamilyCard({ msgId: m.id, chatId: m.chatId, pid: ctx.chat?.personaId || '', fromName: ctx.chat?.title || 'TA', avatar: ctx.chat?.avatar || '', limit: Number(x.limit) || 0 }); toast('亲属卡已放进钱包'); } catch (_) {} }
      ctx.rerender?.(m);
    }
  });
}

async function setStatus(m, status) {
  m.extra = { ...(m.extra || {}), status, ...(status === 'returned' && m.type === 'transfer' ? { returned: true } : {}) };
  if (CARD_TYPES.includes(m.type)) m.content = cardLine(m);
  await store.put('messages', m);
  window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: m.chatId } }));
}

/** TA 的收下/退还：作用在你最近一张还没处理的转账/亲属卡上。返回被改的那条。 */
export async function resolveLatest(msgs, kind, status) {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m.role !== 'user' || m.type !== kind) continue;
    const x = m.extra || {};
    if (kind === 'transfer' && (x.status || x.returned)) continue;
    if (kind === 'familycard' && x.status && x.status !== 'pending') continue;
    if (kind === 'redpacket' && x.status === 'opened') continue;
    await setStatus(m, status);
    if (kind === 'transfer' && status === 'returned') {
      // 退回的钱回到零钱
      try { const W = await import('../../system/wallet.js?v=20261228040552'); await W.creditWalletBalance(Number(x.amount) || 0, '转账退还', '', '余额'); } catch (_) {}
    }
    return m;
  }
  return null;
}

/** 「+」菜单里的三个发送表单 */
export function sendSheet(kind, host, onSend) {
  const mask = el('div', { class: 'modal-mask show' });
  const sheet = el('div', { class: 'modal-sheet' });
  const F = {
    voice: ['发语音', [['text', '要说的话', '会变成一条语音，对方能点开听、转文字']]],
    music: ['分享音乐', [['title', '歌名', '例如：晴天'], ['artist', '歌手（可选）', '例如：周杰伦'], ['lyric', '想让 TA 看的那句歌词（可选）', '填了就显示成歌词卡']]],
    location: ['发送位置', [['name', '地点', '例如：我家楼下的便利店'], ['dist', '距离（可选）', '例如：2 千米']]],
    familycard: ['亲属卡', [['limit', '每月额度（¥）', '1000']]],
    redpacket: ['发红包', [['amount', '金额（¥）', '52.00'], ['greeting', '祝福语', '恭喜发财，大吉大利']]],
  }[kind];
  sheet.innerHTML = `<h3>${F[0]}</h3><div class="fh-xfer-form">${F[1].map(([k, l, ph]) => `<label class="field"><span class="field__label">${l}</span><input class="input" data-k="${k}" placeholder="${ph}"${k === 'limit' || k === 'amount' ? ' type="number" min="0.01" step="0.01" inputmode="decimal"' : ''}></label>`).join('')}</div>
    <div class="modal-row"><button class="btn-cancel" data-a="x">取消</button><button class="modal-ok" data-a="ok">发送</button></div>`;
  mask.append(sheet); host.append(mask);
  const close = () => mask.remove();
  mask.addEventListener('click', (e) => {
    if (e.target === mask) return close();
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'x') return close();
    const v = {}; sheet.querySelectorAll('[data-k]').forEach(i => { v[i.dataset.k] = i.value.trim(); });
    if (kind === 'voice') { if (!v.text) return toast('写一下要说的话'); v.sec = voiceSec(v.text); }
    if (kind === 'music' && !v.title) return toast('写一下歌名');
    if (kind === 'location' && !v.name) return toast('写一下地点');
    if (kind === 'redpacket') { v.amount = money(v.amount, 0); if (!v.amount) return toast('写一下金额'); v.greeting = v.greeting || '恭喜发财，大吉大利'; v.status = 'pending'; }
    if (kind === 'familycard') { v.limit = Number(v.limit) || 1000; v.status = 'pending'; }
    close(); onSend(v);
  });
  setTimeout(() => sheet.querySelector('input')?.focus(), 50);
}
