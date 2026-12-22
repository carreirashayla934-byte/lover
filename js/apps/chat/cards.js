// 聊天卡片（2026-12-22，用户参考 IMG_2407–2411）：音乐 / 位置 / 亲属卡，外加转账、亲属卡的收下与退还。
// 外形用我们自己的气泡圆角，不带尾巴（用户：对方有角标，我们按自己的气泡方框就行）。
// TA 也能发：回复里单独一条写标签，这里解析成卡片或动作：
//   ［音乐：歌名｜歌手］ ［位置：地名｜距离］ ［亲属卡：每月额度］
//   ［收下转账］ ［退还转账］ ［收下亲属卡］ ［退还亲属卡］
import { el, escapeHtml, toast } from '../../ui.js?v=20261222233000';
import * as store from '../../store.js?v=20261222233000';

export const CARD_TYPES = ['music', 'location', 'familycard'];

export const CARD_RULE = '【卡片·你可以主动用】你不只会打字，还能像真人一样发卡片。聊到歌、心情、想让对方听点什么时，单独一条写「［音乐：歌名｜歌手］」（真实存在的歌）；说起自己在哪、想见面、报平安时，单独一条写「［位置：地名｜大概距离］」；想照顾对方、关系够近时，可以单独一条写「［亲属卡：每月额度数字］」送亲属卡。'
  + '对方给你转账或亲属卡、你还没处理时，按你的性格决定收不收：单独一条写「［收下转账］」「［退还转账］」「［收下亲属卡］」「［退还亲属卡］」。合适就用，不必每轮都用；标签要单独成一条，前后别带其它字。';

const TAG = /^[［\[]\s*(音乐|位置|亲属卡|收下转账|退还转账|收下亲属卡|退还亲属卡)\s*(?:[:：]\s*(.*?))?\s*[］\]]$/;

/** 把回复里的卡片标签抽出来：返回 { segments（去掉标签后）, acts } */
export function extractCardTags(segments) {
  const acts = [], out = [];
  for (const seg of segments) {
    const m = String(seg).trim().match(TAG);
    if (!m) { out.push(seg); continue; }
    const [, k, arg = ''] = m;
    const parts = arg.split(/[｜|/／]/).map(x => x.trim()).filter(Boolean);
    if (k === '音乐' && parts[0]) acts.push({ type: 'music', extra: { title: parts[0], artist: parts[1] || '' } });
    else if (k === '位置' && parts[0]) acts.push({ type: 'location', extra: { name: parts[0], dist: parts[1] || '' } });
    else if (k === '亲属卡') acts.push({ type: 'familycard', extra: { limit: Number(String(parts[0] || '').replace(/[^\d.]/g, '')) || 1000, status: 'pending' } });
    else if (k === '收下转账') acts.push({ resolve: 'transfer', status: 'received' });
    else if (k === '退还转账') acts.push({ resolve: 'transfer', status: 'returned' });
    else if (k === '收下亲属卡') acts.push({ resolve: 'familycard', status: 'joined' });
    else if (k === '退还亲属卡') acts.push({ resolve: 'familycard', status: 'returned' });
  }
  return { segments: out, acts };
}

/** 给 lean 转写稿用的一行 */
export function cardLine(m, who) {
  const x = m.extra || {};
  if (m.type === 'music') return `［分享了歌《${x.title || ''}》${x.artist ? ' - ' + x.artist : ''}］`;
  if (m.type === 'location') return `［发了位置：${x.name || ''}${x.dist ? '，' + x.dist : ''}］`;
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

function av(src, name) {
  return src ? `<img src="${escapeHtml(src)}" alt="">` : `<span>${escapeHtml(String(name || '?').slice(0, 1))}</span>`;
}

/** 卡片内层 HTML（放进 .fh-special-bubble） */
export function cardHtml(m, mine, chat, me) {
  const x = m.extra || {};
  if (m.type === 'music') {
    return `<div class="cc-music" data-cc="music"><div class="cc-music__art"${x.cover ? ` style="background-image:url('${escapeHtml(x.cover)}')"` : ''}>${x.cover ? '' : NOTE}</div>
      <div class="cc-music__txt"><b>${escapeHtml(x.title || '')}</b><span>${escapeHtml(x.artist || '')}</span><small>${NOTE}Music</small></div>
      <button class="cc-music__play" aria-label="播放">${PLAY}</button></div>`;
  }
  if (m.type === 'location') {
    return `<div class="cc-map${mine ? ' is-mine' : ''}" data-cc="location"><div class="cc-map__img">${MAP}</div>
      <div class="cc-map__foot"><b>${escapeHtml(x.name || '位置')}</b>${x.dist ? `<span>距你约 ${escapeHtml(x.dist)}</span>` : ''}<small>${PIN}Maps</small></div></div>`;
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
    import('../../system/music-player.js?v=20261222233000').then(async (MP) => {
      if (!x.cover) try { const hit = await MP.lookupPreview({ title: x.title, artist: x.artist }); if (hit?.artwork) { const art = box.querySelector('.cc-music__art'); if (art) { art.style.backgroundImage = `url('${hit.artwork}')`; art.innerHTML = ''; } } } catch (_) {}
      box.addEventListener('click', () => { MP.play({ title: x.title, artist: x.artist }); toast('正在播放 ' + x.title); });
    }).catch(() => {});
  } else if (m.type === 'location') {
    box.addEventListener('click', () => window.open('https://maps.apple.com/?q=' + encodeURIComponent(x.name || ''), '_blank'));
  } else if (m.type === 'familycard') {
    box.querySelector('.cc-fam__btn')?.addEventListener('click', () => famSheet(m, ctx));
  }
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
    if (a === 'ok' || a === 'ret') { await setStatus(m, a === 'ok' ? 'joined' : 'returned'); ctx.rerender?.(m); }
  });
}

async function setStatus(m, status) {
  m.extra = { ...(m.extra || {}), status, ...(status === 'returned' && m.type === 'transfer' ? { returned: true } : {}) };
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
    await setStatus(m, status);
    if (kind === 'transfer' && status === 'returned') {
      // 退回的钱回到零钱
      try { const W = await import('../../system/wallet.js?v=20261222233000'); await W.creditWalletBalance(Number(x.amount) || 0, '转账退还', '', '余额'); } catch (_) {}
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
    music: ['分享音乐', [['title', '歌名', '例如：晴天'], ['artist', '歌手（可选）', '例如：周杰伦']]],
    location: ['发送位置', [['name', '地点', '例如：我家楼下的便利店'], ['dist', '距离（可选）', '例如：2 千米']]],
    familycard: ['亲属卡', [['limit', '每月额度（¥）', '1000']]],
  }[kind];
  sheet.innerHTML = `<h3>${F[0]}</h3><div class="fh-xfer-form">${F[1].map(([k, l, ph]) => `<label class="field"><span class="field__label">${l}</span><input class="input" data-k="${k}" placeholder="${ph}"${k === 'limit' ? ' type="number" min="1"' : ''}></label>`).join('')}</div>
    <div class="modal-row"><button class="btn-cancel" data-a="x">取消</button><button class="modal-ok" data-a="ok">发送</button></div>`;
  mask.append(sheet); host.append(mask);
  const close = () => mask.remove();
  mask.addEventListener('click', (e) => {
    if (e.target === mask) return close();
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'x') return close();
    const v = {}; sheet.querySelectorAll('[data-k]').forEach(i => { v[i.dataset.k] = i.value.trim(); });
    if (kind === 'music' && !v.title) return toast('写一下歌名');
    if (kind === 'location' && !v.name) return toast('写一下地点');
    if (kind === 'familycard') { v.limit = Number(v.limit) || 1000; v.status = 'pending'; }
    close(); onSend(v);
  });
  setTimeout(() => sheet.querySelector('input')?.focus(), 50);
}
