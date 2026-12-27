// 桌面小组件页（2026-12-25 首版；2026-12-26 改成可添加 / 删除 / 拖动排序，小组件页可以放第一页或最后一页）
// 样式参考小雪发的素材：IMG_2217（头像+Online+爱心计数）、IMG_2106（Today's Pick）、IMG_2482（白色软卡：new message /
// miss you / endless dream 播放器 / daily reminder / notes / today 日历）、IMG_2480（My heart → Your heart 车票、NOW IS 位置卡）。
// 黑白极简：白色大圆角卡、黑色胶囊、圆形角标；不加新颜色。数据都来自本地（人设、聊天、提醒、备忘、音乐、慢递），不调用 API。
import * as store from './store.js?v=20261227160139';
import { escapeHtml as esc } from './ui.js?v=20261227160139';

const KEY = 'deskWidgets';
const DEFAULT_ITEMS = [{ id: 'w1', type: 'together' }, { id: 'w2', type: 'online' }, { id: 'w3', type: 'today' }];
export const getCfg = () => {
  const c = { on: true, roleId: '', since: '', pos: 'last', ...(store.kvGet(KEY, {}) || {}) };
  if (!Array.isArray(c.items)) c.items = DEFAULT_ITEMS.map(x => ({ ...x }));
  return c;
};
export const setCfg = (patch) => { store.kvSet(KEY, { ...getCfg(), ...patch }); window.dispatchEvent(new CustomEvent('desk-widgets-changed')); };
export const widgetsOn = () => getCfg().on !== false;
export const widgetsFirst = () => widgetsOn() && getCfg().pos === 'first';

// 小组件目录：type → 名字、尺寸（wide 占一整行，small 半行）
export const CATALOG = [
  ['together', '在一起天数', 'wide'], ['online', 'TA 在线', 'small'], ['today', '今日心声', 'small'],
  ['message', '新消息', 'small'], ['bubble', '一句话气泡', 'small'], ['music', '正在播放', 'wide'],
  ['reminder', '每日提醒', 'small'], ['notes', '备忘', 'small'], ['ticket', '两地时间车票', 'wide'],
  ['nowis', 'NOW IS 位置卡', 'wide'], ['letter', '慢递', 'small'], ['date', '日历', 'small'], ['countdown', '倒数日', 'small'], ['hero', '顶部卡片（时间 / 状态）', 'wide'],
];
const sizeOf = (t, it) => {
  if (t === 'custom') { const w = CW?.get?.(it?.cid); return w ? (w.size === 'small' ? 'small' : 'wide' + (w.size === 'big' ? ' dw-w--big' : '')) : 'small'; }
  return (CATALOG.find(c => c[0] === t) || [])[2] || 'small';
};
// 自定义小组件（美化 › 自定义小组件 里写的）
let CW = null;
const loadCW = async () => { if (!CW) { try { CW = await import('./system/custom-widgets.js?v=20261227160139'); } catch (_) {} } return CW; };
/** 顶部卡片在不在小组件页里（在的话桌面第一页顶上那张就不显示） */
export const heroInPage = () => widgetsOn() && getCfg().items.some(x => x.type === 'hero');
export const heroHidden = () => getCfg().hero === 'off';

const DAY = 86400000;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const atMidnight = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1).getTime(); };
const pad = (n) => String(n).padStart(2, '0');

/** 第几天（在一起当天算第 1 天）+ 最近的下一个纪念日（整百天或周年，取更近的） */
export function togetherInfo(since, now = new Date()) {
  if (!since) return null;
  const start = atMidnight(since), today = atMidnight(ymd(now));
  const day = Math.floor((today - start) / DAY) + 1;
  if (!(day >= 1)) return { day: 0, next: null };
  const next100 = Math.ceil((day + 1) / 100) * 100;
  const s = new Date(start); let years = 1, ann;
  while (true) { ann = new Date(s.getFullYear() + years, s.getMonth(), s.getDate()).getTime(); if (ann > today) break; years++; }
  const annDay = Math.floor((ann - start) / DAY) + 1;
  const pick = annDay - day < next100 - day ? { label: `${years} 周年`, left: annDay - day } : { label: `第 ${next100} 天`, left: next100 - day };
  return { day, next: pick };
}

async function role(cfg) {
  const ps = (await store.getAll('personas').catch(() => [])) || [];
  const p = ps.find(x => x.id === cfg.roleId) || ps.find(x => x.active) || ps[0] || null;
  if (!p) return null;
  const chats = (await store.getAll('chats').catch(() => [])) || [];
  const chat = chats.filter(c => c.personaId === p.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
  let st = null; try { const C = await import('./character-state.js?v=20261227160139'); st = await C.getState(p.id) || (chat && await C.getState(chat.id)); } catch (_) {}
  let thought = ''; try { const X = window.pbExtras; const t = X?.latestThought ? await X.latestThought(p.id) : null; thought = t?.text || ''; } catch (_) {}
  return { p, chat, st, thought, avatar: chat?.avatar || p.avatar || '', name: chat?.title || p.name || 'TA' };
}

const av = (src, name, cls) => src ? `<i class="${cls}" style="background-image:url('${esc(src)}')"></i>` : `<i class="${cls}">${esc((name || '?').slice(0, 1))}</i>`;
const HEART = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const DOTS = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><circle cx="6" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18" cy="12" r="1.9"/></svg>';
const X = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const PREV = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M17 5v14L7 12z"/></svg>';
const NEXT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 5v14l10-7z"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>';

async function ctxData() {
  const cfg = getCfg();
  const r = await role(cfg);
  const me = store.kvGet('namecard', {}) || {};
  let msgs = [];
  if (r?.chat) { try { msgs = ((await store.getByIndex('messages', 'chatId', r.chat.id)) || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); } catch (_) {} }
  let tz = { tz: '', city: '' }, RL = null;
  try { RL = await import('./apps/chat/reply-lean.js?v=20261227160139'); if (r?.p) tz = await RL.personaTz(r.p.id); } catch (_) {}
  let MP = null; try { MP = await import('./system/music-player.js?v=20261227160139'); } catch (_) {}
  return { cfg, r, me, msgs, tz, RL, MP };
}

// ---------- 每种小组件的画法 ----------
const W = {
  together({ cfg, r, me }) {
    const name = r?.name || 'TA', info = togetherInfo(cfg.since);
    const top = `<div class="dw-tg__top"><small>TOGETHER</small><div class="dw-tg__avs">${av(me.avatar, me.name || '我', 'dw-av')}${av(r?.avatar, name, 'dw-av')}</div></div>`;
    return info && info.day > 0
      ? `${top}<div class="dw-tg__num"><b>${info.day}</b><span>天</span></div>
         <div class="dw-tg__foot"><span>和 ${esc(name)} 在一起</span>${info.next ? `<em>${esc(info.next.label)} · 还有 ${info.next.left} 天</em>` : ''}</div>`
      : `${top}<div class="dw-tg__empty">点这里，设置和 ${esc(name)} 在一起的日子</div>`;
  },
  online({ r }) {
    const name = r?.name || 'TA';
    const aff = r?.st ? Math.round(Number(r.st.affection) || 0) : null;
    const mood = r?.st ? (r.st.currentEmotion || r.st.surfaceEmotion || '') : '';
    return `<div class="dw-on__av">${av(r?.avatar, name, 'dw-av dw-av--lg')}<span class="dw-on__dot"></span></div><b>${esc(name)}</b>
      <div class="dw-on__pills"><span class="dw-pill">${esc(mood || 'Online')}</span>${aff != null ? `<span class="dw-pill dw-pill--dark">${HEART}${aff}</span>` : ''}</div>`;
  },
  today({ r }) {
    const now = new Date();
    const wk = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][now.getDay()];
    const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][now.getMonth()];
    return `<div class="dw-today__d"><b>${now.getDate()}</b><span>${mon} · ${wk}</span></div>
      <p>${esc(r?.thought ? r.thought.slice(0, 38) : '还没有心声，聊一轮就有了')}</p><small>${esc(r?.name || 'TA')} 的心声</small>`;
  },
  message({ r, msgs }) {
    const last = [...msgs].reverse().find(m => m.role === 'assistant' && m.content);
    const t = last ? String(last.content).replace(/\s+/g, ' ').slice(0, 30) : '';
    return `<span class="dw-badge tl">${PLUS}</span><b class="dw-big">new<br>message</b>
      <p class="dw-msg">${t ? esc(t) : `${esc(r?.name || 'TA')} 还没说话`}</p><span class="dw-dots">${DOTS}</span>`;
  },
  bubble({ r }, it) {
    return `<div class="dw-bub"><b>${esc(it.text || 'miss you')}</b></div><span class="dw-badge tr">${HEART}</span><small class="dw-sub">${esc(r?.name || '')}</small>`;
  },
  music({ MP: P }) {
    const now = P?.P?.now, pr = P?.progress?.() || { pos: 0, len: 1 };
    const pct = now ? Math.min(100, Math.round(pr.pos / Math.max(1, pr.len) * 100)) : 0;
    const playing = !!(P?.P?.audio && !P.P.audio.paused);
    return `<div class="dw-mu__top"><span class="dw-mu__cov"${now?.cover ? ` style="background-image:url('${esc(now.cover)}')"` : ''}></span>
      <span class="dw-mu__t"><b>${esc(now?.title || 'endless dream')}</b><small>${esc(now ? (now.artist || '') : '还没在放歌')}</small></span><span class="dw-mu__h">${HEART}</span></div>
      <div class="dw-mu__bar"><i style="width:${pct}%"></i><s style="left:${pct}%"></s></div>
      <div class="dw-mu__ctl"><span data-mu="prev">${PREV}</span><span data-mu="toggle" class="big">${playing ? PAUSE : PLAY}</span><span data-mu="next">${NEXT}</span></div>`;
  },
  async reminder() {
    const rs = ((await store.getAll('reminders').catch(() => [])) || []).sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || (a.dueAt || 0) - (b.dueAt || 0)).slice(0, 4);
    return `<span class="dw-badge tr">${PLUS}</span><b class="dw-h">daily reminder</b>
      <ul class="dw-list">${rs.length ? rs.map(x => `<li data-rem="${esc(x.id)}" class="${x.done ? 'done' : ''}"><i></i>${esc(String(x.title || '').slice(0, 12))}</li>`).join('') : '<li class="ghost">还没有提醒</li>'}</ul>`;
  },
  async notes() {
    const ns = ((await store.getAll('notes').catch(() => [])) || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 4);
    return `<span class="dw-badge tr">${PLUS}</span><b class="dw-h">notes</b>
      <ul class="dw-list dots">${ns.length ? ns.map(n => `<li><i></i>${esc(String(n.title || n.body || '').slice(0, 12))}</li>`).join('') : '<li class="ghost">还没有备忘</li>'}</ul>`;
  },
  ticket({ r, me, tz, RL }) {
    const now = new Date();
    const mine = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const cd = RL ? RL.charDate(tz.tz, now.getTime()) : now;
    const theirs = `${pad(cd.getHours())}:${pad(cd.getMinutes())}`;
    const dh = tz.tz && RL ? RL.tzOffsetH(tz.tz) : 0;
    return `<div class="dw-tk__main"><div class="dw-tk__route">
        <div><b>${mine}</b><i></i><span>${esc(me.name || 'My heart')}</span></div>
        <div><b>${theirs}</b><i></i><span>${esc(r?.name || 'Your heart')}</span></div></div>
        <em class="dw-tk__price">${dh ? (dh > 0 ? '+' : '') + dh + 'h' : '同一时区'}</em></div>
      <div class="dw-tk__foot"><span>${PIN}${esc(tz.city || (tz.tz ? (RL?.tzName?.(tz.tz) || '') : '就在身边'))}</span><span>· 现在 ${mine}</span></div>`;
  },
  nowis({ r, tz, RL }) {
    const d = RL ? RL.charDate(tz.tz, Date.now()) : new Date();
    const wk = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    const mood = r?.st ? (r.st.currentEmotion || r.st.surfaceEmotion || '') : '';
    return `${av(r?.avatar, r?.name, 'dw-av dw-av--xl')}<div class="dw-now__m"><em class="dw-now__tag">${esc(r?.name || 'TA')}</em><b>NOW IS：</b>
      <span>${wk} ${pad(d.getHours())}:${pad(d.getMinutes())}</span><small>${esc(tz.city || (tz.tz ? RL?.tzName?.(tz.tz) || '' : '和你同一个时间'))}${mood ? ' · ' + esc(mood) : ''}</small></div>`;
  },
  async letter({ r }) {
    let ls = []; try { ls = (await import('./system/letters.js?v=20261227160139')).list(); } catch (_) {}
    const unread = ls.filter(x => x.from === 'ta' && x.status === 'arrived' && !x.read).length;
    const road = ls.filter(x => x.status === 'transit').sort((a, b) => a.deliverAt - b.deliverAt)[0];
    let line = '写一封慢一点的信';
    if (unread) line = `${unread} 封新来信`;
    else if (road) { const h = Math.max(0, road.deliverAt - Date.now()); line = road.from === 'me' ? `信在路上 · ${h > DAY ? Math.ceil(h / DAY) + ' 天' : Math.ceil(h / 3600000) + ' 小时'}` : '有一封信正在寄来'; }
    return `<span class="dw-env"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3.5 7l8.5 6.2L20.5 7"/></svg>${unread ? `<i>${unread}</i>` : ''}</span>
      <b class="dw-h">慢递</b><p class="dw-msg">${esc(line)}</p>`;
  },
  date() {
    const now = new Date();
    return `<span class="dw-cal__rings"><i></i><i></i></span><b class="dw-cal__t">today</b><b class="dw-cal__d">${now.getMonth() + 1}.${now.getDate()}</b><span class="dw-cal__h">${HEART}</span>`;
  },
  countdown(_, it) {
    const left = it.date ? Math.ceil((atMidnight(it.date) - atMidnight(ymd(new Date()))) / DAY) : null;
    return `<span class="dw-badge tl">${PLUS}</span><b class="dw-cd__n">${left == null ? '—' : Math.abs(left)}<small>${left != null && left < 0 ? '天前' : '天'}</small></b>
      <span class="dw-cd__l">${esc(it.label || '点编辑设置')}</span>`;
  },
};
W.hero = async () => {
  const now = new Date(), h = now.getHours();
  const greet = h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
  const mode = window.pbExtras?.getWidgetMode?.() || 'date';
  if (mode !== 'date' && window.pbExtras?.widgetHtml) { try { return `<div class="dw-hero">${await window.pbExtras.widgetHtml(mode)}</div>`; } catch (_) {} }
  let ready = false; try { const A = await import('./api.js?v=20261227160139'); ready = A.chatReady(await A.getConfig()); } catch (_) {}
  return `<div class="dw-hero"><div><small>${now.getMonth() + 1}月${now.getDate()}日 · ${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()]}</small>
    <b>${pad(h)}:${pad(now.getMinutes())}</b><span>${greet}</span></div><em>${ready ? '模型已就绪' : '待配置'}</em></div>`;
};
W.custom = async (d, it) => {
  const C = await loadCW(); const w = C?.get(it.cid);
  if (!w) return '<div class="dw-cw-miss">这个自定义小组件已经删掉了</div>';
  return C.frameHtml(w, { userName: d.me?.name || '我', roleName: d.r?.name || 'TA', roleAvatar: /^https?:/.test(d.r?.avatar || '') ? d.r.avatar : '', together: togetherInfo(d.cfg.since)?.day || 0, now: Date.now() });
};
const CLS = { together: 'dw-tg', online: 'dw-on', today: 'dw-today', date: 'dw-cal' };
const TAP = { online: 'chat', message: 'chat', bubble: 'chat', reminder: 'reminder', notes: 'notes', letter: 'letters', date: 'calendar', nowis: 'chat', ticket: 'chat', music: 'music', today: 'chat' };

let justAdded = '';   // 刚加的那个：渲染时弹一下
export async function widgetPageHtml() {
  const d = await ctxData();
  await loadCW();
  const parts = [];
  for (const it of d.cfg.items) {
    if (it.page != null) continue;   // 放在 App 页里的不在小组件页显示
    const fn = W[it.type]; if (!fn) continue;
    let inner = ''; try { inner = await fn(d, it); } catch (_) { inner = ''; }
    const tag = it.type === 'custom' ? 'div' : 'button';
    const fresh = it.id === justAdded ? ' dw-w--new' : '';
    parts.push(`<div class="dw-w dw-w--${sizeOf(it.type, it)}${fresh}" data-wid="${esc(it.id)}" style="--i:${parts.length}"><${tag} class="dw-card ${CLS[it.type] || 'dw-' + it.type}" data-dw="${it.type}">${inner}</${tag}><span class="dw-del" data-del="${esc(it.id)}" aria-label="移除">${X}</span></div>`);
  }
  if (justAdded) setTimeout(() => { justAdded = ''; }, 900);
  return `<div class="dw-page">${parts.join('') || '<div class="dw-empty">还没有小组件</div>'}
    <div class="dw-bar"><button class="dw-edit" data-a="edit">编辑</button></div>
    <div class="dw-bar dw-bar--edit"><button data-a="add">${PLUS}<span>添加</span></button><button data-a="set">设置</button><button class="dark" data-a="done">完成</button></div></div>`;
}

/** 绑定交互：点开 App、编辑模式（长按或点「编辑」）、拖动排序、移除、添加 */
export function bindWidgetPage(grid, { openApp, rerender, host }) {
  const page = grid.querySelector('.dw-page'); if (!page) return;
  const edit = (on) => page.classList.toggle('is-edit', on);
  const sheetHost = host || document.getElementById('screen') || document.body;
  page.addEventListener('click', async (e) => {
    const t = e.target;
    const a = t.closest('[data-a]')?.dataset.a;
    if (a === 'edit') return edit(true);
    if (a === 'done') return edit(false);
    if (a === 'add') return openAddSheet(sheetHost, () => rerender(true));
    if (a === 'set') return openWidgetSheet(sheetHost, { onDone: () => rerender(true) });
    const del = t.closest('[data-del]');
    if (del) {
      const c = getCfg(); const gone = c.items.find(x => x.id === del.dataset.del);
      del.closest('[data-wid]')?.classList.add('is-gone'); window.fhBeep?.('widgetDel');   // 先缩没，再重排
      setTimeout(() => { setCfg({ items: c.items.filter(x => x.id !== del.dataset.del), ...(gone?.type === 'hero' ? { hero: 'off' } : {}) }); rerender(true); }, reduced() ? 0 : 230);
      return;
    }
    if (page.classList.contains('is-edit') || page._dragged) { page._dragged = false; const w = t.closest('[data-wid]'); if (w && page.classList.contains('is-edit')) { const it = getCfg().items.find(x => x.id === w.dataset.wid); if (it && (it.type === 'bubble' || it.type === 'countdown')) openItemSheet(sheetHost, it, () => rerender(true)); } return; }
    const mu = t.closest('[data-mu]');
    if (mu) { try { const P = await import('./system/music-player.js?v=20261227160139'); P?.[mu.dataset.mu === 'prev' ? 'prev' : mu.dataset.mu === 'next' ? 'next' : 'toggle']?.(); setTimeout(() => rerender(), 300); } catch (_) {} return; }
    const rem = t.closest('[data-rem]');
    if (rem) { const r = await store.get('reminders', rem.dataset.rem); if (r) { await store.put('reminders', { ...r, done: !r.done, updatedAt: Date.now() }); rerender(); } return; }
    const card = t.closest('[data-dw]'); if (!card) return;
    const k = card.dataset.dw;
    if (k === 'together' || k === 'hero') return openWidgetSheet(sheetHost, { onDone: () => rerender(true) });
    if (k === 'bubble' || k === 'countdown') { const it = getCfg().items.find(x => x.id === card.parentElement.dataset.wid); if (k === 'countdown' && !it?.date) return openItemSheet(sheetHost, it, () => rerender(true)); }
    if (TAP[k]) { window.pbMotion?.launchFrom?.(card); openApp(TAP[k]); }
  });
  // 长按进入编辑；编辑中按住拖动排序（按中心点就近换位）
  let lpT = 0, drag = null;
  page.addEventListener('pointerdown', (e) => {
    const w = e.target.closest('[data-wid]'); if (!w || e.target.closest('[data-del]')) return;
    const startX = e.clientX, startY = e.clientY;
    if (!page.classList.contains('is-edit')) { lpT = setTimeout(() => { edit(true); navigator.vibrate?.(10); }, 480); }
    else drag = { w, startX, startY, moved: false, id: e.pointerId };
  });
  page.addEventListener('pointermove', (e) => {
    if (lpT && (Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) { clearTimeout(lpT); lpT = 0; }
    if (!drag) return;
    const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) { drag.moved = true; drag.w.classList.add('is-drag'); try { page.setPointerCapture(drag.id); } catch (_) {} }
    e.preventDefault();
    drag.w.style.transform = `translate(${dx}px,${dy}px) scale(1.04)`;
    const r0 = drag.w.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    const others = [...page.querySelectorAll('[data-wid]')].filter(x => x !== drag.w);
    for (const o of others) {
      const r = o.getBoundingClientRect();
      if (cx > r.left && cx < r.right && cy > r.top && cy < r.bottom) {
        const before = [...page.querySelectorAll('[data-wid]')].indexOf(o) < [...page.querySelectorAll('[data-wid]')].indexOf(drag.w);
        const pr = drag.w.getBoundingClientRect();
        o[before ? 'before' : 'after'](drag.w);
        const nr = drag.w.getBoundingClientRect();
        drag.startX += nr.left - pr.left; drag.startY += nr.top - pr.top;
        drag.w.style.transform = `translate(${e.clientX - drag.startX}px,${e.clientY - drag.startY}px) scale(1.04)`;
        break;
      }
    }
  }, { passive: false });
  const end = () => {
    clearTimeout(lpT); lpT = 0;
    if (!drag) return;
    const d = drag; drag = null;
    d.w.classList.remove('is-drag'); d.w.style.transform = '';
    if (d.moved) {
      page._dragged = true;
      const order = [...page.querySelectorAll('[data-wid]')].map(x => x.dataset.wid);
      const c = getCfg(); const map = new Map(c.items.map(x => [x.id, x]));
      store.kvSet(KEY, { ...c, items: order.map(id => map.get(id)).filter(Boolean) });
    }
  };
  page.addEventListener('pointerup', end); page.addEventListener('pointercancel', end);
  // 编辑模式下别让桌面翻页
  page.addEventListener('touchmove', (e) => { if (page.classList.contains('is-edit') && drag?.moved) e.stopPropagation(); }, { passive: true });
}

function sheet(host, html) {
  const mask = document.createElement('div'); mask.className = 'dw-mask';
  mask.innerHTML = `<div class="dw-sheet" role="dialog"><button class="dw-x" data-a="x" aria-label="关闭">${X}</button>${html}</div>`;
  host.append(mask);
  requestAnimationFrame(() => mask.classList.add('is-in'));
  window.pbMotion?.depthOpen?.();
  let shut = false;
  const close = () => { if (shut) return; shut = true; window.pbMotion?.depthClose?.(); mask.classList.remove('is-in'); setTimeout(() => mask.remove(), 220); };
  mask.addEventListener('click', (e) => { if (e.target === mask || e.target.closest('[data-a="x"]')) close(); });
  return { mask, close };
}

/** 添加小组件：仿 iOS 小组件库（2026-12-27）。深色抽屉从底部弹上来、可下拉关闭；顶上搜索；
 *  每个小组件都是用你自己的数据实时渲染的预览，逐个浮现；点一下预览放大、抽屉收起、新组件在页面上弹出来。 */
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const SUBS = { together: '在一起第几天、下个纪念日', online: 'TA 的头像和在线状态', today: 'TA 今天的心情', message: '最新一条消息', bubble: '写一句话挂在桌面',
  music: '正在播放，能切歌', reminder: '今天要做的事', notes: '最近的备忘', ticket: '你和 TA 两地的时间', nowis: 'TA 现在几点、在哪', letter: '慢递信件进度',
  date: '今天几号', countdown: '离那一天还有几天', hero: '时间、问候、模型状态' };
// ---------- 混排：小组件放进任意一页 App 图标里（2026-12-27） ----------
// item.page = App 页号；row/col = 4 列网格里左上角（从 1 开始）；小的占 2×2、整行的占 4×2。图标自动绕开。
export let ROWS = 4;   // 一页几行 × 4 列：桌面按屏幕高度自适应（main.js fitRows → setRows）
export function setRows(n) { ROWS = n; }
export const spanOf = (it) => (sizeOf(it.type, it).startsWith('wide') ? 4 : 2);
export const cellsOf = (it) => spanOf(it) * 2;
export const placedOn = (p) => getCfg().items.filter(x => x.page === p);
function fits(p, it, row, col, skipId) {
  const w = spanOf(it);
  if (col < 1 || col + w - 1 > 4 || row < 1 || row + 1 > ROWS) return false;
  return !placedOn(p).some(o => o.id !== skipId && !(col + w - 1 < o.col || o.col + spanOf(o) - 1 < col || row + 1 < o.row || o.row + 1 < row));
}
export function freeSpot(p, it, skipId) {
  for (let r = 1; r < ROWS; r++) for (let c = 1; c <= 4; c += 2) if (fits(p, it, r, c, skipId)) return { row: r, col: c };
  return null;
}
export function moveTo(id, p, row, col) {
  const c = getCfg(); const it = c.items.find(x => x.id === id); if (!it) return false;
  if (!fits(p, it, row, col, id)) return false;
  store.kvSet(KEY, { ...c, items: c.items.map(x => x.id === id ? { ...x, page: p, row, col } : x) });
  return true;
}
export function removeItem(id) { const c = getCfg(); store.kvSet(KEY, { ...c, items: c.items.filter(x => x.id !== id) }); }
/** 单个小组件的卡片 HTML（App 页混排用） */
export async function itemHtml(it) {
  const d = await ctxData(); await loadCW();
  let inner = ''; try { inner = await W[it.type](d, it); } catch (_) {}
  const tag = it.type === 'custom' ? 'div' : 'button';
  return `<${tag} class="dw-card ${CLS[it.type] || 'dw-' + it.type}" data-dw="${it.type}">${inner}</${tag}>`;
}
export const tapTarget = (t) => TAP[t];

export async function openAddSheet(host, onDone, { page = null } = {}) {
  const C = await loadCW(); const mine = C ? C.list() : [];
  const have = new Set(getCfg().items.map(x => x.type));
  const d = await ctxData().catch(() => null);
  const cards = [];
  for (const [t, n, sz] of CATALOG) {
    if (t === 'hero' && have.has('hero')) continue;
    const it = { id: 'pv-' + t, type: t, text: 'miss you', label: '期末考试', date: '' };
    let inner = ''; try { inner = d ? await W[t](d, it) : ''; } catch (_) {}
    cards.push({ t, n, sz, html: `<div class="dw-w dw-w--${sz}"><div class="dw-card ${CLS[t] || 'dw-' + t}">${inner}</div></div>` });
  }
  const mask = document.createElement('div'); mask.className = 'dwg-mask';
  mask.innerHTML = `<div class="dwg-sheet" role="dialog" aria-label="添加小组件">
    <div class="dwg-top"><i class="dwg-grab"></i><div class="dwg-row"><label class="dwg-search"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" placeholder="搜索小组件" enterkeyhint="search"></label><button class="dwg-set" data-set aria-label="小组件设置"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg></button></div></div>
    <div class="dwg-body">
      <div class="dwg-grid">${cards.map((c, i) => `<button class="dwg-item dwg-item--${c.sz}" data-t="${c.t}" data-q="${esc(c.n + SUBS[c.t])}" style="--i:${i}"><div class="dwg-pv">${c.html}</div><b>${esc(c.n)}</b><small>${esc(SUBS[c.t] || '')}</small></button>`).join('')}</div>
      <div class="dwg-h">我的小组件</div>
      <div class="dwg-mine">${mine.length ? mine.map((w, i) => `<button class="dwg-chip" data-t="custom" data-cid="${esc(w.id)}" data-q="${esc(w.name || '')}" style="--i:${cards.length + i}"><b>${esc(w.name || '未命名')}</b><small>自定义 · ${w.size === 'small' ? '半行' : '整行'}</small></button>`).join('') : '<p class="dwg-tip">在 美化 › 自定义小组件 里自己写 HTML / CSS / JS，写好会出现在这里。</p>'}</div>
      <p class="dwg-none" hidden>没找到</p>
    </div></div>`;
  host.append(mask);
  const sheetEl = mask.querySelector('.dwg-sheet');
  requestAnimationFrame(() => requestAnimationFrame(() => mask.classList.add('is-in')));
  window.fhBeep?.('sheetOpen'); window.pbMotion?.depthOpen?.();
  let closing = false;
  const close = (after) => {
    if (closing) return; closing = true;
    if (!after) window.fhBeep?.('sheetClose');
    window.pbMotion?.depthClose?.();
    sheetEl.style.transition = ''; sheetEl.style.transform = '';
    mask.classList.remove('is-in'); mask.classList.add('is-out');
    setTimeout(() => { mask.remove(); after?.(); }, reduced() ? 0 : 320);
  };
  mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
  // 右上角：小组件设置（顶部卡片、放第几页、和谁、在一起的日子）
  mask.querySelector('[data-set]').addEventListener('click', () => close(() => openWidgetSheet(host, { onDone })));
  // 搜索：按名字和说明筛
  const q = mask.querySelector('input'), none = mask.querySelector('.dwg-none');
  q.addEventListener('input', () => {
    const k = q.value.trim().toLowerCase(); let n = 0;
    mask.querySelectorAll('[data-q]').forEach(b => { const hit = !k || b.dataset.q.toLowerCase().includes(k); b.hidden = !hit; if (hit) n++; });
    none.hidden = n > 0;
  });
  // 下拉关闭：按住顶部往下拖，跟手；松手超过 1/4 或甩得快就关
  const top = mask.querySelector('.dwg-top'), body = mask.querySelector('.dwg-body');
  let drag = null;
  const down = (e) => { if (e.target.closest('input')) return; if (e.currentTarget === body && body.scrollTop > 0) return; drag = { y: e.clientY, t: performance.now(), dy: 0, id: e.pointerId, src: e.currentTarget }; };
  const move = (e) => {
    if (!drag) return; const dy = e.clientY - drag.y;
    if (drag.src === body && dy < 4 && !drag.on) { if (dy < -4) drag = null; return; }
    if (!drag.on) { drag.on = true; sheetEl.style.transition = 'none'; try { drag.src.setPointerCapture(drag.id); } catch (_) {} }
    drag.dy = Math.max(0, dy); sheetEl.style.transform = `translateY(${drag.dy}px)`;
    const k = Math.max(0, 1 - drag.dy / sheetEl.offsetHeight);
    mask.style.setProperty('--dim', String(k)); window.pbMotion?.depth?.(k, { drag: true });
  };
  const up = () => {
    if (!drag) return; const g = drag; drag = null; if (!g.on) return;
    const v = g.dy / Math.max(1, performance.now() - g.t);
    mask.style.removeProperty('--dim');
    if (g.dy > sheetEl.offsetHeight / 4 || v > 0.9) close();
    else { sheetEl.style.transition = ''; sheetEl.style.transform = ''; window.pbMotion?.depth?.(1); }
  };
  for (const el of [top, body]) { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
  // 选中：预览放大一下 → 抽屉收起 → 页面上新组件弹出
  mask.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
    if (closing) return;
    const c = getCfg(); const it = { id: 'w' + Date.now().toString(36), type: b.dataset.t };
    if (b.dataset.cid) it.cid = b.dataset.cid;
    if (it.type === 'hero') c.hero = 'page';
    if (it.type === 'bubble') it.text = 'miss you';
    if (page != null && it.type !== 'hero') {
      const spot = freeSpot(page, it);
      if (spot) Object.assign(it, { page, ...spot }); else { try { window.pbToast?.('这一页放不下了，先放到小组件页'); } catch (_) {} }
    }
    store.kvSet(KEY, { ...c, items: [...c.items, it] });
    justAdded = it.id;
    navigator.vibrate?.(8); window.fhBeep?.('widgetAdd');
    b.classList.add('is-picked');
    setTimeout(() => close(() => {
      if (it.type === 'bubble' || it.type === 'countdown') { onDone?.(); setTimeout(() => openItemSheet(host, it, onDone), 380); } else onDone?.();
    }), reduced() ? 0 : 260);
  }));
}
/** 一句话气泡 / 倒数日的内容 */
export function openItemSheet(host, it, onDone) {
  if (!it) return;
  const isCd = it.type === 'countdown';
  const { mask, close } = sheet(host, `<h3>${isCd ? '倒数日' : '一句话气泡'}</h3>
    ${isCd ? `<div class="dw-sec"><span>叫什么</span><input class="dw-date" data-f="label" maxlength="10" placeholder="比如：期末考试" value="${esc(it.label || '')}"></div>
      <div class="dw-sec"><span>哪一天</span><input type="date" class="dw-date" data-f="date" value="${esc(it.date || '')}"></div>`
      : `<div class="dw-sec"><span>气泡里写什么</span><input class="dw-date" data-f="text" maxlength="14" placeholder="miss you" value="${esc(it.text || '')}"></div>`}
    <button class="dw-done" data-a="ok">完成</button>`);
  mask.querySelector('[data-a="ok"]').onclick = () => {
    const c = getCfg();
    const patch = {}; mask.querySelectorAll('[data-f]').forEach(i => { patch[i.dataset.f] = i.value.trim(); });
    store.kvSet(KEY, { ...c, items: c.items.map(x => x.id === it.id ? { ...x, ...patch } : x) });
    close(); onDone?.();
  };
}

/** 小组件设置浮层：顶部卡片样式、小组件页开关和位置、和谁、在一起的日子 */
export async function openWidgetSheet(host, { onDone } = {}) {
  const cfg = getCfg();
  const ps = (await store.getAll('personas').catch(() => [])) || [];
  const curRole = cfg.roleId || ps.find(x => x.active)?.id || ps[0]?.id || '';
  const Xm = window.pbExtras || await import('./extras.js?v=20261227160139');
  const mode = Xm.getWidgetMode?.() || 'date';
  const { mask, close } = sheet(host, `<h3>小组件</h3>
    <div class="dw-sec"><span>顶部卡片</span><div class="dw-pills">${[['date', '日期'], ['state', '内心状态'], ['thought', '心声']].map(([k, l]) => `<button class="dw-p${mode === k ? ' is-on' : ''}" data-mode="${k}">${l}</button>`).join('')}</div></div>
    <div class="dw-sec"><span>顶部卡片放在</span><div class="dw-pills"><button class="dw-p${!heroInPage() && cfg.hero !== 'off' ? ' is-on' : ''}" data-hero="top">桌面顶上</button><button class="dw-p${heroInPage() ? ' is-on' : ''}" data-hero="page">小组件页</button><button class="dw-p${cfg.hero === 'off' && !heroInPage() ? ' is-on' : ''}" data-hero="off">不显示</button></div></div>
    <div class="dw-sec"><span>小组件页</span><div class="dw-pills"><button class="dw-p${cfg.on !== false ? ' is-on' : ''}" data-on="1">显示</button><button class="dw-p${cfg.on === false ? ' is-on' : ''}" data-on="0">隐藏</button></div></div>
    <div class="dw-sec"><span>放在哪一页</span><div class="dw-pills"><button class="dw-p${cfg.pos === 'first' ? ' is-on' : ''}" data-pos="first">第一页</button><button class="dw-p${cfg.pos !== 'first' ? ' is-on' : ''}" data-pos="last">最后一页</button></div><small>长按小组件可以拖动换位置</small></div>
    <div class="dw-sec"><span>和谁</span><div class="dw-pills">${ps.map(p => `<button class="dw-p${p.id === curRole ? ' is-on' : ''}" data-role="${esc(p.id)}">${esc(p.name || '未命名')}</button>`).join('') || '<small>还没有角色</small>'}</div></div>
    <div class="dw-sec"><span>在一起的日子</span><input type="date" class="dw-date" data-since value="${esc(cfg.since || '')}" max="${ymd(new Date())}"></div>
    <button class="dw-done" data-a="done">完成</button>`);
  const state = { on: cfg.on !== false, roleId: curRole, mode, pos: cfg.pos === 'first' ? 'first' : 'last', hero: heroInPage() ? 'page' : (cfg.hero === 'off' ? 'off' : 'top') };
  mask.addEventListener('click', (e) => {
    const t = e.target;
    const b = t.closest('.dw-p');
    if (b) { b.parentElement.querySelectorAll('.dw-p').forEach(x => x.classList.toggle('is-on', x === b));
      if (b.dataset.mode) state.mode = b.dataset.mode; if (b.dataset.on) state.on = b.dataset.on === '1'; if (b.dataset.role) state.roleId = b.dataset.role; if (b.dataset.pos) state.pos = b.dataset.pos; if (b.dataset.hero) state.hero = b.dataset.hero; return; }
    if (t.closest('[data-a="done"]')) {
      setHero(state.hero, { on: state.on, roleId: state.roleId, pos: state.pos, since: mask.querySelector('[data-since]').value || '' });
      try { Xm.setWidgetMode?.(state.mode); } catch (_) {}
      close(); onDone?.();
    }
  });
}

/** 顶部卡片放哪：top 桌面第一页顶上 / page 小组件页（可拖可删）/ off 不显示 */
export function setHero(where, extra = {}) {
  const c = getCfg();
  let items = c.items.filter(x => x.type !== 'hero');
  if (where === 'page') items = [{ id: 'w' + Date.now().toString(36), type: 'hero' }, ...items];
  setCfg({ ...extra, items, hero: where === 'off' ? 'off' : (where === 'page' ? 'page' : 'top'), ...(where === 'page' ? { on: true } : {}) });
}
/** 长按桌面顶上的卡片：挪到小组件页 / 不显示 */
export function openHeroSheet(host, onDone) {
  const { mask, close } = sheet(host, `<h3>顶部卡片</h3><p class="dw-note">挪到小组件页以后，就能和别的小组件一起拖动、删除。</p>
    <button class="dw-done" data-h="page">挪到小组件页</button><button class="dw-done dw-done--light" data-h="off">不显示</button>`);
  mask.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { setHero(b.dataset.h); close(); onDone?.(b.dataset.h); });
}
