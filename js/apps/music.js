// 音乐 · Listen Now（多 AI）
// 首页：Mood 胶囊 / Today's Pick 拍立得叠卡 + 大日期 / For You 来自你的角色（每个角色按心情各推一首）
// 一起听：选一个角色进房间，唱片转着，TA 按自己的人设说感触、回你的话；听完存进 listeningRooms
// 曲库：本地上传的歌（能真放）+ 角色推荐过的歌；悬浮小唱片随时回到正在放的歌
import { el, icon as uiIcon, toast, escapeHtml } from '../ui.js?v=20261228182608';
import * as store from '../store.js?v=20261228182608';


// 音乐自己的一套细线图标（不用全局 UI 图标包）
const SV = (d, fill = false) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MI = {
  home: SV('<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>'),
  music: SV('<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'),
  user: SV('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  search: SV('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  back: SV('<path d="M15 5l-7 7 7 7"/>'),
  chevron: SV('<path d="M9 5l7 7-7 7"/>'),
  down: SV('<path d="M5 9l7 7 7-7"/>'),
  image: SV('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>'),
  play: SV('<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/>', true),
  pause: SV('<rect x="6" y="4" width="4" height="16" rx="1.2"/><rect x="14" y="4" width="4" height="16" rx="1.2"/>', true),
  prev: SV('<path d="M19 5.5v13a.8.8 0 0 1-1.25.66L9 13v6H6V5h3v6l8.75-6.16A.8.8 0 0 1 19 5.5z"/>', true),
  next: SV('<path d="M5 5.5v13a.8.8 0 0 0 1.25.66L15 13v6h3V5h-3v6L6.25 4.84A.8.8 0 0 0 5 5.5z"/>', true),
  shuffle: SV('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'),
  heart: SV('<path d="M12 20.5s-7.5-4.6-9.2-9.2C1.6 7.9 3.8 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.4 0 5.6 3.4 4.4 6.8-1.7 4.6-9.2 9.2-9.2 9.2z"/>'),
  plus: SV('<path d="M12 5v14M5 12h14"/>'),
  check: SV('<path d="M20 6 9 17l-5-5"/>'),
  trash: SV('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  refresh: SV('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>'),
  link: SV('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  chat: SV('<path d="M4 5h16v11H9l-5 4z"/>'),
  edit: SV('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  sparkle: SV('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>'),
  queue: SV('<path d="M4 6h16M4 12h10M4 18h10M18 14v6l3-3z"/>'),
};
const icon = n => MI[n] || uiIcon(n);

export const id = 'music';
export const name = '音乐';
export const iconName = 'music';

const V = '20261226144000';
const esc = escapeHtml;
const MOODS = ['Calm', 'Crush', 'Blue', 'Dance', 'Rainy', 'Midnight'];
const MOOD_ZH = { Calm: '平静', Crush: '心动', Blue: '低落', Dance: '想跳舞', Rainy: '下雨天', Midnight: '深夜' };

import { P, play, toggle, subscribe, songKey, next, prev, progress, seek, shuffle, isLiked, toggleLike } from '../system/music-player.js?v=20261228182608';

function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function cover(s, cls = '') {
  if (s.cover) return `<div class="lm-cover ${cls}"><img src="${esc(s.cover)}" alt=""></div>`;
  const h = hash(s.title + s.artist), tone = ['#1a1a1d', '#2b2b30', '#e9e9ec', '#cfcfd4', '#0f0f12'][h % 5];
  const dark = ['#1a1a1d', '#2b2b30', '#0f0f12'].includes(tone);
  return `<div class="lm-cover lm-cover--art ${cls}" style="--bg:${tone};--fg:${dark ? '#f2f2f4' : '#151518'};--a:${h % 360}deg">
    <span class="lm-cover__t">${esc((s.title || '♪').slice(0, 14))}</span><span class="lm-cover__a">${esc((s.artist || '').slice(0, 18))}</span></div>`;
}

const EXT_TYPE = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg' };
function audioType(f) {
  const ext = (String(f.name || '').split('.').pop() || '').toLowerCase();
  if ((f.type || '').startsWith('audio/')) return f.type;
  return EXT_TYPE[ext] || '';
}
async function library() {
  const rows = (await store.getAll('media')) || [];
  return rows.filter(m => (m.type || '').startsWith('audio/') || EXT_TYPE[(String(m.name || '').split('.').pop() || '').toLowerCase()])
    .map(m => ({ mediaId: m.id, title: (m.name || '未命名').replace(/\.[a-z0-9]+$/i, ''), artist: '本地', blob: m.blob, at: m.createdAt || 0 }))
    .concat((store.kvGet('musicLinks', []) || []).map(x => ({ ...x, artist: x.artist || '链接' })))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}
async function roster() {
  try { const { listRoster } = await import('../system/app-engine.js?v=' + V); return await listRoster(); } catch (_) { return []; }
}
async function ask(roleId, system, userText) {
  const { generateForApp } = await import('../system/app-engine.js?v=' + V);
  return ((await generateForApp({ roleId, system, userText: userText || '开始', expect: 'text' })) || {}).raw || '';
}
function parseJSON(raw) { const m = String(raw || '').match(/\{[\s\S]*\}/); if (!m) return null; try { return JSON.parse(m[0]); } catch (_) { return null; } }
const clean = t => String(t || '').replace(/^["「“]|["」”]$/g, '').replace(/<[^>]+>/g, '').trim();

export async function render(root, ctx) {
  const win = root.parentElement;
  win.classList.add('win-lm');
  root.classList.add('lm-root');
  root.innerHTML = '';

  const S = { sub: '', seg: 'songs', tab: P.room ? 'user' : 'home', mood: store.kvGet('musicMood', 'Calm'), pickIdx: 0, room: null, q: '' };
  const page = el('div', { class: 'lm-page' });
  const nav = el('nav', { class: 'lm-nav' });
  nav.innerHTML = ['home', 'music', 'user', 'search'].map(t => `<button data-tab="${t}" aria-label="${t}">${icon(t)}</button>`).join('');
  const fileInput = el('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus,audio/mpeg,audio/mp4,audio/x-m4a', multiple: true, style: 'position:fixed;left:-9999px;opacity:0;width:1px;height:1px' });
  const exit = el('button', { class: 'lm-exit', 'aria-label': '返回桌面' });
  exit.innerHTML = icon('back');
  exit.addEventListener('click', () => ctx.goHome());
  // 用户：点左上角标题字（Listen Now / Library / Search / 一起听）就退出到桌面；子页标题旁有返回键，不算
  page.addEventListener('click', (e) => { const h = e.target.closest('.lm-h:not(.lm-h--sub) h1'); if (h) ctx.goHome(); });
  // 2026-12-28 用户：已有全局悬浮唱片，App 里这个不悬浮的删掉
  root.append(exit, page, nav, fileInput);

  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files || []); let ok = 0, bad = 0;
    for (const f of files) {
      const type = audioType(f);
      if (!type) { bad++; continue; }
      try {
        // iOS Safari 直接把 File 存进 IndexedDB 容易失败：先读成字节再存
        const buf = await f.arrayBuffer();
        await store.saveMedia(new Blob([buf], { type }), f.name, type); ok++;
      } catch (e) { console.warn('[music] save', e); bad++; }
    }
    fileInput.value = '';
    toast(ok ? `已加入 ${ok} 首${bad ? `，${bad} 个没加进去` : ''}` : '没加进去：换个 mp3 / m4a 试试'); if (S.tab === 'music') { S.sub = ''; S.seg = 'songs'; } paint();
  });
  nav.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; S.tab = b.dataset.tab; S.sub = ''; paint(); });

  let unsub = null; const onTick = () => { if (!root.isConnected) { unsub?.(); return; } if (S.tab === 'user' && P.room) paintRoomTime(); paintNP(); };
  unsub = subscribe(onTick);

  function paintNav() { nav.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab)); }

  async function paint() {
    unmountRoomGlass(); paintNav(); root.classList.toggle('in-room', S.tab === 'user' && !!P.room); root.classList.toggle('is-sub', S.tab === 'music' && !!S.sub);
    if (S.tab === 'home') await paintHome();
    else if (S.tab === 'user') await paintListen();
    else if (S.tab === 'music') await (S.sub === 'add' ? paintAdd() : S.sub ? paintPlaylist() : paintLibrary());
    else await paintSearch();
  }

  // ———————————————————— 首页 ————————————————————
  async function forYou() { const f = store.kvGet('musicForYou', null); return (f && f.date === dayKey()) ? f : { date: dayKey(), items: {} }; }
  async function picks() {
    const lib = await library();
    const fy = await forYou();
    const rec = Object.values(fy.items || {});
    const off = hash(dayKey()) % Math.max(1, lib.length);
    const fromLib = lib.length ? [...lib.slice(off), ...lib.slice(0, off)].slice(0, 3) : [];
    return [...fromLib, ...rec].slice(0, 3);
  }
  async function paintHome() {
    const d = new Date();
    const ps = await picks();
    const ppl = await roster();
    const fy = await forYou();
    const p = ps.length ? ps[S.pickIdx % ps.length] : null;
    const stack = ps.length ? `
      <div class="lm-stack" data-act="next">
        ${ps.length > 2 ? '<div class="lm-pol lm-pol--b2"></div>' : ''}${ps.length > 1 ? '<div class="lm-pol lm-pol--b1"></div>' : ''}
        <div class="lm-pol">${cover(p)}<b>${esc(p.title)}</b><small>${esc(p.artist || '')}</small></div>
      </div>` : `<div class="lm-stack lm-stack--empty" data-act="upload"><div class="lm-pol"><div class="lm-cover lm-cover--blank">${icon('music')}</div><b>还没有歌</b><small>上传一首，或让角色推荐</small></div></div>`;
    page.innerHTML = `
      <header class="lm-h"><h1>Listen Now</h1><button class="lm-h__btn" data-tab-go="user" aria-label="一起听">${icon('user')}<i></i></button></header>
      <h2 class="lm-sec">Mood</h2>
      <div class="lm-moods">${MOODS.map(m => `<button class="lm-mood ${m === S.mood ? 'on' : ''}" data-mood="${m}">${m}</button>`).join('')}</div>
      <h2 class="lm-sec">Today's Pick</h2>
      <div class="lm-today">
        ${stack}
        <div class="lm-date">
          <div class="lm-date__n">${d.getDate()}</div>
          <div class="lm-date__m">${d.toLocaleString('en-US', { month: 'short' }).toUpperCase()} · ${d.toLocaleString('en-US', { weekday: 'short' }).toUpperCase()}</div>
          <p>今天的 ${ps.length} 首<br>${ps.length > 1 ? '轻点换一张' : (ps.length ? '轻点播放' : '')}</p>
          ${ps.length ? `<button class="lm-playall" data-act="playall">${icon('play')}<span>播放全部</span></button>` : ''}
        </div>
      </div>
      <h2 class="lm-sec">For You <span>来自你的角色</span></h2>
      <div class="lm-fy">
        ${ppl.map(r => { const it = fy.items[r.id]; return it ? `
          <article class="lm-fy__c" data-fy="${esc(r.id)}">${r.avatar ? cover({ ...it, cover: r.avatar }) : cover(it)}
            <b>${esc(it.title)}</b><small>${esc(it.artist)}</small><em>${esc(r.name)} · ${esc(MOOD_ZH[it.mood] || '')}</em></article>` : `
          <article class="lm-fy__c lm-fy__c--ask" data-ask="${esc(r.id)}"><div class="lm-cover lm-cover--blank">${r.avatar ? `<img src="${esc(r.avatar)}" alt="">` : `<span>${esc((r.name || '?').slice(0, 1))}</span>`}</div>
            <b>让 ${esc(r.name)} 推荐</b><small>按「${esc(MOOD_ZH[S.mood])}」挑一首</small><em>${icon('sparkle')}</em></article>`; }).join('') || '<div class="lm-hint">先在 Chats 里加一个联系人</div>'}
      </div>
      <div class="lm-pad"></div>`;
    page.querySelectorAll('[data-mood]').forEach(b => b.addEventListener('click', () => { S.mood = b.dataset.mood; store.kvSet('musicMood', S.mood); paintHome(); }));
    page.querySelector('[data-tab-go]')?.addEventListener('click', () => { S.tab = 'user'; paint(); });
    page.querySelector('[data-act="next"]')?.addEventListener('click', () => { if (ps.length > 1) { S.pickIdx++; paintHome(); } else play(ps[0]); });
    page.querySelector('[data-act="upload"]')?.addEventListener('click', () => { S.tab = 'music'; S.sub = 'add'; paint(); });
    page.querySelector('[data-act="playall"]')?.addEventListener('click', () => play(ps[S.pickIdx % ps.length], ps));
    page.querySelectorAll('[data-ask]').forEach(c => c.addEventListener('click', () => recommend(c.dataset.ask, c)));
    page.querySelectorAll('[data-fy]').forEach(c => c.addEventListener('click', () => fyCard(c.dataset.fy)));
  }
  async function recommend(roleId, cardEl) {
    const r = (await roster()).find(x => x.id === roleId); if (!r) return;
    cardEl?.classList.add('is-busy');
    try {
      const raw = await ask(roleId, `【音乐推荐】你是「${r.name}」，用你自己的品味，按她现在的心情「${MOOD_ZH[S.mood]}」推荐一首真实存在的歌。reason 用你的口吻对她说一句（30 字内）。只输出 JSON：{"title":"歌名","artist":"歌手","reason":"..."}`, `心情：${MOOD_ZH[S.mood]}`);
      const o = parseJSON(raw);
      if (!o || !o.title) { toast(raw ? '没听清，再点一次' : '先在设置里连上 API'); return; }
      const fy = await forYou();
      fy.items[roleId] = { title: clean(o.title).slice(0, 40), artist: clean(o.artist).slice(0, 40), reason: clean(o.reason).slice(0, 80), mood: S.mood, roleId, roleName: r.name, at: Date.now() };
      store.kvSet('musicForYou', fy);
      const hist = store.kvGet('musicRecHistory', []) || [];
      hist.unshift(fy.items[roleId]); store.kvSet('musicRecHistory', hist.slice(0, 120));
    } catch (_) { toast('推荐失败'); }
    finally { cardEl?.classList.remove('is-busy'); }
    paintHome();
  }
  async function fyCard(roleId) {
    const fy = await forYou(); const it = fy.items[roleId]; if (!it) return;
    const r = (await roster()).find(x => x.id === roleId) || { name: it.roleName };
    sheet(`
      ${cover(it, 'lm-cover--big')}
      <h3>${esc(it.title)}</h3><p class="lm-sheet__a">${esc(it.artist)}</p>
      <blockquote>${esc(it.reason)}<cite>— ${esc(r.name)}</cite></blockquote>
      <div class="lm-sheet__row">
        <button class="lm-btn" data-x="play">${icon('play')}<span>播放</span></button>
        <button class="lm-btn lm-btn--dark" data-x="listen">${icon('user')}<span>和 ${esc(r.name)} 一起听</span></button>
      </div>
      <button class="lm-link" data-x="again">换一首</button>`, (x, close) => {
      if (x === 'play') { play(it); close(); nowPlaying(); }
      if (x === 'listen') { close(); startRoom(roleId, it); }
      if (x === 'again') { close(); recommend(roleId, null); }
    });
  }

  // ———————————————————— 一起听 ————————————————————
  async function paintListen() {
    if (P.room) return paintRoom();
    const ppl = await roster();
    const hist = ((await store.getAll('listeningRooms')) || []).filter(x => x.kind === 'room' && x.endedAt).sort((a, b) => b.startedAt - a.startedAt).slice(0, 12);
    const nm = Object.fromEntries(ppl.map(p => [p.id, p]));
    page.innerHTML = `
      <header class="lm-h"><h1>一起听</h1></header>
      <p class="lm-sub">${P.now ? `正在放《${esc(P.now.title)}》，选一个人进来` : '选一个人，选一首歌，一起听'}</p>
      <div class="lm-who">${ppl.map(r => `<button class="lm-who__r" data-room="${esc(r.id)}">
        <span class="lm-av">${r.avatar ? `<img src="${esc(r.avatar)}" alt="">` : esc((r.name || '?').slice(0, 1))}</span>
        <b>${esc(r.name)}</b><small>邀请一起听</small>${icon('chevron')}</button>`).join('') || '<div class="lm-hint">先在 Chats 里加一个联系人</div>'}</div>
      ${hist.length ? `<h2 class="lm-sec">听过的</h2><div class="lm-hist">${hist.map(h => `<div class="lm-hist__r">${cover(h.song, 'lm-cover--sm')}
        <div><b>${esc(h.song.title)}</b><small>和 ${esc(nm[h.characterId]?.name || h.name || 'TA')} · ${mmss(h.endedAt - h.startedAt)}${h.lastLine ? ' · “' + esc(h.lastLine.slice(0, 18)) + '”' : ''}</small></div></div>`).join('')}</div>` : ''}
      <div class="lm-pad"></div>`;
    page.querySelectorAll('[data-room]').forEach(b => b.addEventListener('click', () => chooseSong(b.dataset.room)));
  }
  async function chooseSong(roleId) {
    const lib = await library();
    const fy = await forYou();
    const opts = [...(P.now ? [P.now] : []), ...(fy.items[roleId] ? [fy.items[roleId]] : []), ...lib].filter((s, i, a) => a.findIndex(x => songKey(x) === songKey(s)) === i).slice(0, 8);
    sheet(`<h3>放哪首？</h3>
      <div class="lm-pickl">${opts.map((s, i) => `<button data-x="s${i}">${cover(s, 'lm-cover--sm')}<span><b>${esc(s.title)}</b><small>${esc(s.artist || '')}</small></span></button>`).join('')}
      <button data-x="let"><div class="lm-cover lm-cover--sm lm-cover--blank">${icon('sparkle')}</div><span><b>让 TA 选一首</b><small>按「${esc(MOOD_ZH[S.mood])}」</small></span></button></div>`,
    async (x, close) => {
      close();
      if (x === 'let') {
        await recommend(roleId, null);
        const it = (await forYou()).items[roleId]; if (it) startRoom(roleId, it);
        return;
      }
      const s = opts[Number(x.slice(1))]; if (s) startRoom(roleId, s);
    });
  }
  async function startRoom(roleId, song) {
    const r = (await roster()).find(x => x.id === roleId); if (!r) return;
    if (!P.now || songKey(P.now) !== songKey(song)) await play(song);
    P.room = { id: store.uid(), kind: 'room', characterId: roleId, name: r.name, avatar: r.avatar || '', song: { title: song.title, artist: song.artist || '', mediaId: song.mediaId || '' },
      msgs: [], likes: 0, startedAt: Date.now() };
    S.tab = 'user';
    try { const L = await import('../system/listen-together.js?v=' + V); L.inviteListeningRoom('music', roleId); } catch (_) {}
    await paint();
    roleSay('她邀请你一起听这首歌，你刚进来。');
  }
  async function roleSay(situation) {
    const R = P.room; if (!R) return;
    R.typing = true; R.typingAt = Date.now(); paintRoomMsgs();
    let text = '';
    try {
      const L = await import('../system/listen-together.js?v=' + V);
      const said = R.msgs.slice(-8).map(m => `${m.who === 'me' ? '她' : R.name}：${m.text}`).join('\n');
      text = clean(await ask(R.characterId, `${L.listeningRoomPrompt(R.characterId)}\n你是「${R.name}」。正在一起听：《${R.song.title}》${R.song.artist ? ' - ' + R.song.artist : ''}。已经一起听了 ${mmss(Date.now() - R.startedAt)}。${situation}\n${said ? '刚才：\n' + said : ''}\n只输出你说的话（30 字内）。`, situation));
      try { L.applyListeningRoomReply(text, 'music', R.characterId); } catch (_) {}
    } catch (_) {}
    if (P.room !== R) return;
    // 2026-12-28 用户：无气泡，中间一句一句显现 → TA 一次说了几句就拆开，按句子长短间隔着一句句出来
    const parts = text ? (text.slice(0, 80).match(/[^。！？!?…～~\n]+[。！？!?…～~]*/g) || [text]).map(x => x.trim()).filter(Boolean) : [];
    for (let i = 0; i < parts.length; i++) {
      if (i) { R.typing = true; R.typingAt = Date.now(); paintRoomMsgs(); await new Promise(r => setTimeout(r, 700 + parts[i - 1].length * 70)); if (P.room !== R) return; }
      R.typing = false; R.msgs.push({ who: 'role', text: parts[i], at: Date.now() }); paintRoomMsgs();
    }
    R.typing = false;
    if (!parts.length) { if (!R.msgs.length) R.msgs.push({ who: 'sys', text: '先在设置里连上 API，TA 才能说话', at: Date.now() }); paintRoomMsgs(); }
  }
  // 一起听房间（2026-12-28 用户给的 my-music 播放界面）：唱片 + 我/TA 头像中间心电图 + 歌词位放 TA 的话 + 进度条 + 五键
  const ECG_PATH = 'M0,25 L12,25 L16,17 L20,33 L24,25 L38,25 L43,20 L48,25 L58,25 L63,12 L68,38 L73,25 L88,25 L112,25 L127,25 L132,12 L137,38 L142,25 L152,25 L157,20 L162,25 L176,25 L180,17 L184,33 L188,25 L200,25';
  const HEART_D = 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';
  function paintRoom() {
    unmountRoomGlass();
    const R = P.room;
    let me = {}; try { me = store.kvGet('namecard', {}) || {}; } catch (_) {}
    const av = (src, txt) => src ? `<img src="${esc(src)}" alt="">` : `<span>${esc(txt)}</span>`;
    const disc = R.song.cover ? `<img src="${esc(R.song.cover)}" alt="">` : `<span>♪</span>`;
    page.innerHTML = `
      <div class="ltp ${P.now && !P.now.paused ? 'playing' : ''}">
        <div class="ltp-amb"><span class="ltp-grain"></span><span class="ltp-vig"></span></div>
        <div class="ltp-top">
          <button class="ltp-ib" data-act="min" aria-label="收起">${icon('down')}</button>
          <div class="ltp-ttl">和 ${esc(R.name)} 一起听 · <b id="lm-rt">${mmss(Date.now() - R.startedAt)}</b></div>
          <button class="ltp-ib" data-act="skin" aria-label="换背景 / 转盘">${icon('image')}</button>
          <button class="ltp-end" data-act="end">结束</button>
        </div>
        <div class="ltp-body">
          <div class="ltp-disc"><div class="ltp-inner">${disc}</div></div>
          <div class="ltp-song">${esc(R.song.title)}</div>
          <div class="ltp-art">${esc(R.song.artist || '')}</div>
          <div class="ltp-vis">
            <div class="ltp-av">${av(me.avatar, '我')}</div>
            <div class="ltp-hb"><svg viewBox="0 0 200 50" preserveAspectRatio="none"><path class="b" d="${ECG_PATH}" pathLength="1000"/><path class="g" d="${ECG_PATH}" pathLength="1000"/></svg>
              <div class="ltp-ch"><svg viewBox="0 0 24 24"><path d="${HEART_D}"/></svg></div></div>
            <div class="ltp-av">${av(R.avatar, R.name.slice(0, 1))}</div>
          </div>
          <div class="ltp-lyr" id="lm-msgs"></div>
        </div>
        <div class="ltp-prog"><div class="ltp-hit" id="ltp-hit"><div class="ltp-bar"><div class="ltp-cur" id="ltp-cur"><svg viewBox="0 0 24 24"><path d="${HEART_D}"/></svg></div></div></div>
          <div class="ltp-time"><span id="ltp-t0">0:00</span><span id="ltp-t1">0:00</span></div></div>
        <div class="ltp-ctl">
          <div class="ltp-cb ${P.now && isLiked(P.now) ? 'liked' : ''}" data-act="like" role="button"><svg viewBox="0 0 24 24"><path d="${HEART_D}"/></svg></div>
          <div class="ltp-cb" data-act="prev" role="button">${icon('prev')}</div>
          <div class="ltp-cb ltp-pp" data-act="toggle" role="button">${icon(P.now && !P.now.paused ? 'pause' : 'play')}</div>
          <div class="ltp-cb" data-act="next" role="button">${icon('next')}</div>
          <div class="ltp-cb" data-act="talk" role="button">${icon('chat')}</div>
        </div>
        <div class="ltp-say"><div class="ltp-field"><input id="lm-in" maxlength="80" placeholder="对 ${esc(R.name)} 说点什么…"></div><button class="ltp-send" data-act="send" aria-label="发送">${icon('chat')}<span id="lm-cnt">${R.msgs.length}</span></button></div>
      </div>`;
    paintRoomMsgs(); paintRoomProg(); applyRoomSkin().then(mountRoomGlass);
    const q = s2 => page.querySelector(`[data-act="${s2}"]`);
    q('end').addEventListener('click', endRoom);
    q('skin').addEventListener('click', roomSkinSheet);
    q('min').addEventListener('click', () => { S.tab = 'home'; paint(); });   // 收起：房间还在，回「一起听」就回来
    q('toggle').addEventListener('click', () => { toggle(); paintRoom(); });
    q('prev').addEventListener('click', async () => { await prev(); syncRoomSong(); });
    q('next').addEventListener('click', async () => { await next(); syncRoomSong(); });
    q('talk').addEventListener('click', () => page.querySelector('#lm-in')?.focus());
    q('like').addEventListener('click', e => {
      const b = e.currentTarget; if (P.now) toggleLike(P.now); const on = P.now && isLiked(P.now); b.classList.toggle('liked', !!on);
      if (on) { R.likes++; if (R.likes === 1 || R.likes % 10 === 0) roleSay('她给这首歌点了喜欢。'); }
    });
    const hit = page.querySelector('#ltp-hit');
    hit.addEventListener('click', e => { const { len } = progress(); if (!len) return; const r = hit.getBoundingClientRect(); seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * len); paintRoomProg(); });
    const send = () => { const inp = page.querySelector('#lm-in'); const v = inp.value.trim(); if (!v) return; inp.value = ''; R.msgs.push({ who: 'me', text: v, at: Date.now() }); paintRoomMsgs(); roleSay('她刚对你说了话，回她。'); };
    q('send').addEventListener('click', send);
    page.querySelector('#lm-in').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  }
  // 换歌后房间跟着换（以前房间里的歌固定是进房那首）
  function syncRoomSong() {
    const R = P.room; if (!R || !P.now) return;
    R.song = { title: P.now.title, artist: P.now.artist || '', mediaId: P.now.mediaId || '', cover: P.now.cover || '' };
    paintRoom(); roleSay('她切了一首歌，现在放的是《' + R.song.title + '》。');
  }
  const fmtS = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function paintRoomProg() {
    const cur = page.querySelector('#ltp-cur'); if (!cur || !P.room) return;
    const { pos, len } = progress();
    cur.style.width = (len ? Math.min(100, pos / len * 100) : 0) + '%';
    page.querySelector('#ltp-t0').textContent = fmtS(pos); page.querySelector('#ltp-t1').textContent = fmtS(len);
    page.querySelector('.ltp')?.classList.toggle('playing', !!(P.now && !P.now.paused));
  }
  // 2026-12-28 用户：音乐房间的话不要气泡，像歌词一样在中间，说一句显现一句（照 my-music 的逐行歌词：旧句淡灰、上一句半灰、最新一句加粗）
  function paintRoomMsgs() {
    const R = P.room, box = page.querySelector('#lm-msgs'); if (!R || !box) return;
    const ms = R.msgs.slice(-40), n = ms.length, now = Date.now();
    // 刚说出来的句子才放显现动画；重绘时按已过去的时间接着播（负 delay），不会重头闪一次
    const fresh = t => { const d = now - (t || 0); return d < 700 ? ` in" style="animation-delay:${-d}ms` : ''; };
    box.innerHTML = (n ? '' : `<div class="ltp-l ltp-l--hint">说点什么，${esc(R.name)} 会接话</div>`)
      + ms.map((m, i) => {
        const cls = ['ltp-l', 'ltp-l--' + m.who, i === n - 1 ? 'active' : i === n - 2 ? 'near' : ''].filter(Boolean).join(' ');
        return `<div class="${cls}${fresh(m.at)}">${m.who === 'me' ? '<i>我</i>' : m.who === 'role' ? `<i>${esc(R.name)}</i>` : ''}${esc(m.text)}</div>`;   // 双方都标名字
      }).join('')
      + (R.typing ? `<div class="ltp-l ltp-l--typing${fresh(R.typingAt)}"><span></span><span></span><span></span></div>` : '');
    const c = page.querySelector('#lm-cnt'); if (c) c.textContent = R.msgs.filter(m => m.who !== 'sys').length;
    const last = box.lastElementChild;
    if (last) box.scrollTo({ top: Math.max(0, last.offsetTop - box.offsetTop - box.clientHeight * 0.55), behavior: 'smooth' });
  }
  // 2026-12-28 用户：房间背景图、转盘可更换（kv musicRoomBg / musicRoomDisc = media id，图存 IndexedDB）
  const skinUrls = {};
  async function skinUrl(key) {
    const id = store.kvGet(key, ''); if (!id) return '';
    if (skinUrls[key]?.id === id) return skinUrls[key].url;
    try { const rec = await store.getMedia(id); if (!rec?.blob) return ''; if (skinUrls[key]) URL.revokeObjectURL(skinUrls[key].url); skinUrls[key] = { id, url: URL.createObjectURL(rec.blob) }; return skinUrls[key].url; } catch (_) { return ''; }
  }
  async function roomBgImage() {
    const u = await skinUrl('musicRoomBg'); if (!u) return null;
    const im = new Image(); im.src = u; await im.decode().catch(() => {}); return im.naturalWidth ? im : null;
  }
  async function applyRoomSkin() {
    const box = page.querySelector('.ltp'); if (!box) return;
    const [bg, disc] = await Promise.all([skinUrl('musicRoomBg'), skinUrl('musicRoomDisc')]);
    if (!box.isConnected) return;
    const amb = box.querySelector('.ltp-amb'), d = box.querySelector('.ltp-disc');
    box.classList.toggle('has-bg', !!bg); if (amb) amb.style.backgroundImage = bg ? `url("${bg}")` : '';
    if (d) { d.classList.toggle('has-img', !!disc); d.style.backgroundImage = disc ? `url("${disc}")` : ''; }
  }
  function compressImg(file, max = 1200, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const img = new Image(), u = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(u); const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => b ? resolve(b) : reject(new Error('toBlob')), 'image/webp', quality); };
      img.onerror = e => { URL.revokeObjectURL(u); reject(e); };
      img.src = u;
    });
  }
  function pickRoomImg(key, max) {
    const input = el('input', { type: 'file', accept: 'image/*' }); input.style.display = 'none'; document.body.append(input);
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; input.remove(); if (!f) return;
      try {
        const blob = await compressImg(f, max);
        const old = store.kvGet(key, '');
        const id = await store.saveMedia(blob, key, blob.type || 'image/webp');
        await store.kvSet(key, id); if (old) store.del('media', old).catch(() => {});
        if (P.room) paintRoom(); toast(key === 'musicRoomBg' ? '背景已更换' : '转盘已更换');
      } catch (_) { toast('图片读取失败'); }
    });
    input.click();
  }
  function roomSkinSheet() {
    const has = k => !!store.kvGet(k, '');
    sheet(`<h3>房间外观</h3><div class="lm-pickl">
      <button data-x="bg"><span><b>换背景图</b><small>从相册选一张</small></span></button>
      ${has('musicRoomBg') ? '<button data-x="bg0"><span><b>恢复默认背景</b></span></button>' : ''}
      <button data-x="disc"><span><b>换转盘</b><small>唱片外圈的图，选方图效果最好</small></span></button>
      ${has('musicRoomDisc') ? '<button data-x="disc0"><span><b>恢复默认转盘</b></span></button>' : ''}
    </div>`, async (x, close) => {
      close();
      if (x === 'bg') pickRoomImg('musicRoomBg', 1400);
      else if (x === 'disc') pickRoomImg('musicRoomDisc', 800);
      else { const key = x === 'bg0' ? 'musicRoomBg' : 'musicRoomDisc'; const old = store.kvGet(key, ''); await store.kvSet(key, ''); if (old) store.del('media', old).catch(() => {}); if (P.room) paintRoom(); }
    });
  }
  // 输入框和发送键：仿苹果液态玻璃（WebGL 折射，背景 = 房间底色画成的图）；不支持 / 关掉全局液态玻璃 → 保留原 CSS 毛玻璃
  let roomLg = null, roomLgSeq = 0;
  function unmountRoomGlass() { roomLgSeq++; try { roomLg?.destroy(); } catch (_) {} roomLg = null; }
  async function mountRoomGlass() {
    unmountRoomGlass(); const my = roomLgSeq;
    const box = page.querySelector('.ltp'); if (!box || store.kvGet('optics', true) === false) return;
    try {
      const { LiquidGlass } = await import('../vendor/liquid-glass/dom.js?v=20261228182608');
      if (my !== roomLgSeq || !LiquidGlass.isSupported() || !box.isConnected) return;
      const w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight), cv = document.createElement('canvas');
      cv.width = Math.round(w); cv.height = Math.round(h);
      const g = cv.getContext('2d');
      g.fillStyle = '#dcdfe6'; g.fillRect(0, 0, w, h);
      const bgIm = await roomBgImage();
      if (my !== roomLgSeq) return;
      if (bgIm) { const k = Math.max(w / bgIm.naturalWidth, h / bgIm.naturalHeight); g.drawImage(bgIm, (w - bgIm.naturalWidth * k) / 2, (h - bgIm.naturalHeight * k) / 2, bgIm.naturalWidth * k, bgIm.naturalHeight * k); } else {
      g.save(); g.translate(w * 0.3, h * 0.15); g.scale(w * 0.9, h * 0.7);   // 同 .ltp-amb 的椭圆渐变
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1.25); rg.addColorStop(0, '#fafbfc'); rg.addColorStop(0.55, '#e6e8ec'); rg.addColorStop(1, '#dcdfe6');
      g.fillStyle = rg; g.fillRect(-2, -2, 4, 4); g.restore(); }
      g.fillStyle = bgIm ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.25)'; g.fillRect(0, 0, w, h);
      g.save(); g.translate(w * 0.5, h * 0.3); g.scale(w * 1.2, h * 0.9);
      const vg = g.createRadialGradient(0, 0, 0, 0, 0, 1.2); vg.addColorStop(0.55, 'rgba(20,22,30,0)'); vg.addColorStop(1, 'rgba(20,22,30,.10)');
      g.fillStyle = vg; g.fillRect(-2, -2, 4, 4); g.restore();
      roomLg = new LiquidGlass(box, {
        targets: '.ltp-field, .ltp-send', zIndex: 0,   // 默认 -1 会被 .ltp-amb 盖住
        backdrop: { source: cv, fit: 'cover', anchor: box },
        material: { refraction: 90, edgeReach: 0.3, edgeWidth: 0.34, dispersion: 2.4, frost: 0, backdropBlur: 0, body: 0.8, absorption: 0.5, tint: 0, rim: 0.55, reflection: 0.5, highlight: 0.85, lightAngle: 135, echo: 0.35, hairline: 0.75, hairWidth: 0.6, roundness: 0.5 },
        tint: 0.12, tintTone: 'light', fallback: 'none', maxDpr: 2,
      });
      await roomLg.ready;
      if (my !== roomLgSeq) return;
      if (box.getAttribute('data-liquid-glass') === 'webgl') box.classList.add('ltp-gl');
    } catch (e) { console.warn('[music] room glass off', e); unmountRoomGlass(); }
  }
  function paintRoomTime() { const t = page.querySelector('#lm-rt'); if (t && P.room) t.textContent = mmss(Date.now() - P.room.startedAt); paintRoomProg(); }
  async function endRoom() {
    const R = P.room; if (!R) return;
    P.room = null;
    const lastLine = [...R.msgs].reverse().find(m => m.who === 'role')?.text || '';
    await store.put('listeningRooms', { ...R, typing: false, endedAt: Date.now(), lastLine });
    try { const L = await import('../system/listen-together.js?v=' + V); L.leaveListeningRoom('music'); } catch (_) {}
    window.dispatchEvent(new CustomEvent('yyk-listening-glow', { detail: { roomId: R.id, characterId: R.characterId } }));
    toast(`和 ${R.name} 听了 ${mmss(Date.now() - R.startedAt)}`);
    paint();
  }

  // ———————————————————— 曲库 ————————————————————
  async function allSongs() {
    const lib = await library();
    const rec = (store.kvGet('musicRecHistory', []) || []).filter((x, i, a) => a.findIndex(y => y.title === x.title && y.artist === x.artist) === i);
    return { lib, rec };
  }
  async function playlists() {
    const { lib, rec } = await allSongs();
    const meta = store.kvGet('musicLikedMeta', {}) || {};
    const liked = Object.values(meta).sort((a, b) => b.at - a.at);
    const ppl = await roster();
    const rooms = ((await store.getAll('listeningRooms')) || []).filter(x => x.kind === 'room' && x.endedAt).sort((a, b) => b.startedAt - a.startedAt);
    const pls = [{ id: 'liked', title: '喜欢的音乐', songs: liked }];
    for (const r of ppl) { const ss = rec.filter(x => x.roleId === r.id); if (ss.length) pls.push({ id: 'role:' + r.id, title: `${r.name} 推荐的`, songs: ss, avatar: r.avatar }); }
    const heard = rooms.map(x => x.song).filter((x, i, a) => a.findIndex(y => songKey(y) === songKey(x)) === i);
    if (heard.length) pls.push({ id: 'heard', title: '一起听过的', songs: heard });
    if (lib.length) pls.push({ id: 'local', title: '本地与链接', songs: lib });
    return pls;
  }
  function row(s, k, i, tail = '') {
    const on = P.now?.key === songKey(s);
    return `<div class="lm-row ${on ? 'on' : ''}" data-song="${k}">${i != null ? `<em class="lm-row__n">${i + 1}</em>` : ''}${cover(s, 'lm-cover--sm')}
      <span><b>${esc(s.title)}</b><small>${esc((s.artist || '') + (s.via ? ' · ' + s.via : ''))}</small></span>${tail}</div>`;
  }
  async function paintLibrary() {
    const { lib } = await allSongs();
    const pls = S.seg === 'lists' ? await playlists() : [];
    const likedN = (store.kvGet('musicLiked', []) || []).length;
    page.innerHTML = `
      <header class="lm-h"><h1>Library</h1></header>
      <div class="lm-acct"><span class="lm-av">${icon('music')}</span><div><b>我的曲库</b><small>${lib.length} 首 · 喜欢 ${likedN} 首</small></div></div>
      <div class="lm-segrow">
        <div class="lm-seg"><button class="${S.seg === 'songs' ? 'on' : ''}" data-seg="songs">Songs</button><button class="${S.seg === 'lists' ? 'on' : ''}" data-seg="lists">Playlists</button></div>
        <button class="lm-fab" data-act="add" aria-label="添加音乐">${icon('plus')}</button>
      </div>
      ${S.seg === 'songs'
        ? `<div class="lm-list">${lib.map((x, i) => row(x, 'l' + i, i, x.mediaId || x.url ? `<button class="lm-row__x" data-del="${i}">${icon('trash')}</button>` : '')).join('') || '<div class="lm-hint">点 + 添加本地文件或音频链接</div>'}</div>`
        : `<div class="lm-plmeta"><span>${pls.length} 个歌单</span><button data-act="re">${icon('refresh')}</button></div>
           <div class="lm-grid">${pls.map(pl => `<button class="lm-pl" data-pl="${esc(pl.id)}">${pl.id === 'liked' ? `<div class="lm-cover lm-cover--liked">${icon('heart')}</div>` : pl.avatar ? cover({ cover: pl.avatar }) : cover(pl.songs[0] || { title: pl.title })}<b>${esc(pl.title)}</b><small>${pl.songs.length} 首</small></button>`).join('')}</div>`}
      <div class="lm-pad"></div>`;
    page.querySelectorAll('[data-seg]').forEach(b => b.addEventListener('click', () => { S.seg = b.dataset.seg; paintLibrary(); }));
    page.querySelector('[data-act="add"]').addEventListener('click', () => { S.sub = 'add'; paint(); });
    page.querySelector('[data-act="re"]')?.addEventListener('click', () => paintLibrary());
    page.querySelectorAll('[data-pl]').forEach(b => b.addEventListener('click', () => { S.sub = b.dataset.pl; paint(); }));
    page.querySelectorAll('[data-song]').forEach(b => b.addEventListener('click', e => { if (e.target.closest('[data-del]')) return; const s = lib[+b.dataset.song.slice(1)]; if (s) { play(s, lib); nowPlaying(); } }));
    page.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      const s = lib[+b.dataset.del]; if (!s) return;
      const ok = await ctx.confirm('删除这首？', '只从曲库移除。', { okText: '删除', danger: true }); if (!ok) return;
      if (s.mediaId) await store.del('media', s.mediaId);
      else store.kvSet('musicLinks', (store.kvGet('musicLinks', []) || []).filter(x => x.url !== s.url));
      paintLibrary();
    }));
  }
  async function paintPlaylist() {
    const pl = (await playlists()).find(x => x.id === S.sub);
    if (!pl) { S.sub = ''; return paintLibrary(); }
    page.innerHTML = `
      <header class="lm-h lm-h--sub"><button class="lm-back" data-act="back">${icon('back')}</button><h1>${esc(pl.title)}</h1></header>
      <div class="lm-plmeta"><span>${pl.songs.length} 首</span>${pl.songs.length ? `<button class="lm-playall" data-act="all">${icon('play')}<span>播放全部</span></button>` : ''}</div>
      <div class="lm-list">${pl.songs.map((x, i) => row(x, 'p' + i, i)).join('') || '<div class="lm-hint">还没有歌</div>'}</div><div class="lm-pad"></div>`;
    page.querySelector('[data-act="back"]').addEventListener('click', () => { S.sub = ''; S.seg = 'lists'; paint(); });
    page.querySelector('[data-act="all"]')?.addEventListener('click', () => { play(pl.songs[0], pl.songs); nowPlaying(); });
    page.querySelectorAll('[data-song]').forEach(b => b.addEventListener('click', () => { const s = pl.songs[+b.dataset.song.slice(1)]; if (s) { play(s, pl.songs); nowPlaying(); } }));
  }
  function paintAdd() {
    page.innerHTML = `
      <header class="lm-h lm-h--sub"><button class="lm-back" data-act="back">${icon('back')}</button><h1>Add Music</h1></header>
      <button class="lm-addc" data-act="file"><span class="lm-addc__i">${icon('music')}</span><span><b>本地文件</b><small>从手机里选择音频，可多选</small></span>${icon('chevron')}</button>
      <p class="lm-foot">本地文件存在这台设备上，换设备或清除数据后需要重新添加。</p>
      <div class="lm-addc lm-addc--form">
        <div class="lm-addc__h"><span class="lm-addc__i">${icon('link')}</span><span><b>音频链接</b><small>mp3 / m4a 等直链</small></span></div>
        <input id="ad-url" placeholder="https://.../song.mp3" inputmode="url">
        <input id="ad-t" placeholder="标题（可选）"><input id="ad-a" placeholder="歌手（可选）"><input id="ad-c" placeholder="封面图片链接（可选）" inputmode="url">
        <button class="lm-addbtn" data-act="link">添加</button>
      </div><div class="lm-pad"></div>`;
    page.querySelector('[data-act="back"]').addEventListener('click', () => { S.sub = ''; paint(); });
    page.querySelector('[data-act="file"]').addEventListener('click', () => fileInput.click());
    page.querySelector('[data-act="link"]').addEventListener('click', () => {
      const v = id => page.querySelector(id).value.trim();
      const url = v('#ad-url'); if (!/^https?:\/\//i.test(url)) { toast('先填一个 http(s) 音频直链'); return; }
      const title = v('#ad-t') || decodeURIComponent(url.split('/').pop().split('?')[0]).replace(/\.[a-z0-9]+$/i, '') || '未命名';
      const list = (store.kvGet('musicLinks', []) || []).filter(x => x.url !== url);
      list.unshift({ url, title: title.slice(0, 60), artist: v('#ad-a').slice(0, 40), cover: v('#ad-c'), at: Date.now() });
      store.kvSet('musicLinks', list.slice(0, 300)); toast('已添加'); S.sub = ''; S.seg = 'songs'; paint();
    });
  }

  // ———————————————————— 搜索 ————————————————————
  async function paintSearch() {
    const { lib, rec } = await allSongs();
    const q = S.q.trim().toLowerCase();
    const pool = [...lib, ...rec.map(x => ({ ...x, via: x.roleName ? x.roleName + ' 推荐' : '' }))];
    const hits = q ? pool.filter(s => (s.title + ' ' + (s.artist || '')).toLowerCase().includes(q)) : pool.slice(0, 20);
    page.innerHTML = `
      <header class="lm-h"><h1>Search</h1></header>
      <label class="lm-search">${icon('search')}<input id="lm-q" value="${esc(S.q)}" placeholder="歌名、歌手、谁推荐的"></label>
      ${q ? '' : '<h2 class="lm-sec lm-sec--s">最近</h2>'}
      <div class="lm-list">${hits.map((s, i) => row(s, 's' + i, null, `<button class="lm-row__add ${isLiked(s) ? 'on' : ''}" data-like="${i}" aria-label="喜欢">${icon(isLiked(s) ? 'check' : 'plus')}</button>`)).join('') || `<div class="lm-hint">没找到「${esc(S.q)}」，可以去 Library 用链接添加</div>`}</div>
      <div class="lm-pad"></div>`;
    const ql = page.querySelector('#lm-q');
    ql.addEventListener('input', () => { S.q = ql.value; const pos = ql.selectionStart; paintSearch().then(() => { const n = page.querySelector('#lm-q'); n.focus(); n.setSelectionRange(pos, pos); }); });
    page.querySelectorAll('[data-song]').forEach(b => b.addEventListener('click', e => { if (e.target.closest('[data-like]')) return; const s = hits[+b.dataset.song.slice(1)]; if (s) { play(s, hits); nowPlaying(); } }));
    page.querySelectorAll('[data-like]').forEach(b => b.addEventListener('click', () => { const s = hits[+b.dataset.like]; if (s) { toast(toggleLike(s) ? '已加入喜欢' : '已移出喜欢'); paintSearch(); } }));
  }

  // ———————————————————— 正在播放 ————————————————————
  let np = null;
  async function nowPlaying() {
    if (!P.now) return;
    np?.remove();
    np = el('div', { class: 'lm-np' });
    root.append(np);
    np.innerHTML = `
      <div class="lm-np__top"><button data-np="down" aria-label="收起">${icon('down')}</button><span>正在播放</span><button data-np="more" aria-label="更多"><span class="lm-dots">•••</span></button></div>
      <div class="lm-np__main">
        <div class="lm-np__art" id="np-art"></div>
        <div class="lm-np__bar"><small id="np-pos">0:00</small><div class="lm-np__track" id="np-track"><i id="np-fill"></i><b id="np-knob"></b></div><small id="np-len">0:00</small></div>
        <div class="lm-np__vt"><b id="np-t"></b><small id="np-a"></small></div>
      </div>
      <div class="lm-np__with" id="np-with"></div>
      <div class="lm-np__src" id="np-src"></div>
      <div class="lm-np__ctl">
        <button data-np="shuffle" aria-label="随机">${icon('shuffle')}</button>
        <button data-np="prev" aria-label="上一首" class="lm-np__skip">${icon('prev')}</button>
        <button data-np="toggle" class="lm-np__pp" id="np-pp"></button>
        <button data-np="next" aria-label="下一首" class="lm-np__skip">${icon('next')}</button>
        <button data-np="like" id="np-like" aria-label="喜欢">${icon('heart')}</button>
      </div>
      <div class="lm-np__q" id="np-q"></div>`;
    requestAnimationFrame(() => np?.classList.add('show'));
    np.querySelectorAll('[data-np]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.np;
      if (a === 'down') { np.classList.remove('show'); const n = np; np = null; setTimeout(() => n.remove(), 260); return; }
      if (a === 'toggle') toggle();
      if (a === 'next') { np.dataset.dir = 'next'; next(1); }
      if (a === 'prev') { np.dataset.dir = 'prev'; prev(); }
      if (a === 'shuffle') { shuffle(); toast('已打乱'); }
      if (a === 'like' && P.now) toast(toggleLike(P.now) ? '已加入喜欢' : '已移出喜欢');
      if (a === 'more') { S.tab = 'user'; S.sub = ''; np.querySelector('[data-np="down"]').click(); paint(); }
    }));
    np.querySelector('.lm-np__top span')?.addEventListener('click', () => np?.querySelector('[data-np="down"]')?.click());
    { let y0 = null; np.addEventListener('touchstart', e => { y0 = np.scrollTop <= 0 && !e.target.closest('#np-track') ? e.touches[0].clientY : null; }, { passive: true });
      np.addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 90) np?.querySelector('[data-np="down"]')?.click(); y0 = null; }, { passive: true }); }
    const track = np.querySelector('#np-track');
    const seekAt = e => { const r = track.getBoundingClientRect(); const { len } = progress(); if (len) seek(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * len); };
    track.addEventListener('pointerdown', e => { track.setPointerCapture(e.pointerId); seekAt(e); track.onpointermove = seekAt; });
    track.addEventListener('pointerup', () => { track.onpointermove = null; });
    np.querySelector('#np-q').addEventListener('click', e => { const b = e.target.closest('[data-qi]'); if (b) play(P.queue[+b.dataset.qi]); });
    np.dataset.key = '';
    await paintNP(true);
  }
  const fmtT = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  async function paintNP(force = false) {
    if (!np || !P.now) { if (np && !P.now) { np.remove(); np = null; } return; }
    const n = P.now;
    const { pos, len } = progress();
    const f = len ? Math.min(1, pos / len) : 0;
    np.querySelector('#np-pos').textContent = fmtT(pos);
    np.querySelector('#np-len').textContent = fmtT(len);
    np.querySelector('#np-fill').style.height = (f * 100) + '%';
    np.querySelector('#np-knob').style.top = (f * 100) + '%';
    np.querySelector('#np-pp').innerHTML = icon(n.paused ? 'play' : 'pause');
    np.querySelector('#np-like').classList.toggle('on', isLiked(n));
    const src = np.querySelector('#np-src');
    const sv = n.preview?.storeUrl || '';
    if (src.dataset.v !== (n.preview ? 'p:' + sv : '')) {
      src.dataset.v = n.preview ? 'p:' + sv : '';
      src.innerHTML = n.preview ? `<span>Apple Music · 30 秒试听</span>${sv ? `<a href="${esc(sv)}" target="_blank" rel="noopener">在 Apple Music 中收听</a>` : ''}` : '';
      if (n.preview) force = true; // 换上封面
    }
    const key = n.key + '|' + (P.room?.characterId || '') + '|' + P.qi;
    if (!force && np.dataset.key === key) return;
    const prevSong = (np.dataset.key || '').split('|')[0];
    np.dataset.key = key;
    np.querySelector('#np-art').innerHTML = cover(n, 'lm-cover--np');
    // 切歌动画：封面和竖排歌名从切歌方向滑入
    if (prevSong && prevSong !== n.key) {
      const cls = np.dataset.dir === 'prev' ? 'np-in-prev' : 'np-in-next';
      for (const id of ['#np-art', '.lm-np__vt']) { const e = np.querySelector(id); if (!e) continue; e.classList.remove('np-in-next', 'np-in-prev'); void e.offsetWidth; e.classList.add(cls); }
      np.dataset.dir = '';
    }
    np.querySelector('#np-t').textContent = n.title;
    np.querySelector('#np-a').textContent = n.artist || '';
    np.querySelector('#np-q').innerHTML = P.queue.length > 1 ? `<h4>接下来</h4>${P.queue.map((s, i) => i <= P.qi ? '' : `<button data-qi="${i}">${cover(s, 'lm-cover--xs')}<span><b>${esc(s.title)}</b><small>${esc(s.artist || '')}</small></span></button>`).join('').slice(0, 6000)}` : '';
    // 与 TA 一起听 · 累计分钟
    const w = np.querySelector('#np-with');
    const rooms = ((await store.getAll('listeningRooms')) || []).filter(x => x.kind === 'room' && x.endedAt);
    let who = P.room ? { id: P.room.characterId, name: P.room.name, avatar: P.room.avatar } : null;
    if (!who && rooms.length) { const last = rooms.sort((a, b) => b.startedAt - a.startedAt)[0]; who = { id: last.characterId, name: last.name, avatar: last.avatar }; }
    if (!who) { w.innerHTML = `<button class="lm-np__inv" data-inv="1">${icon('user')}<span>找人一起听</span></button>`; }
    else {
      const mins = Math.round((rooms.filter(x => x.characterId === who.id).reduce((t, x) => t + (x.endedAt - x.startedAt), 0) + (P.room ? Date.now() - P.room.startedAt : 0)) / 60000);
      w.innerHTML = `<span class="lm-np__pair"><i class="lm-av">${who.avatar ? `<img src="${esc(who.avatar)}" alt="">` : esc((who.name || '?').slice(0, 1))}</i><i class="lm-av lm-av--me">我</i></span><span>与 ${esc(who.name)} 一起听 · ${mins} 分钟</span>${P.room ? '' : `<button class="lm-np__inv" data-inv="1">${icon('user')}</button>`}`;
    }
    w.querySelector('[data-inv]')?.addEventListener('click', () => { np.querySelector('[data-np="down"]').click(); S.tab = 'user'; S.sub = ''; paint(); });
  }
  function sheet(html, on) {
    const mask = el('div', { class: 'lm-mask' });
    const box = el('div', { class: 'lm-sheet' });
    box.innerHTML = '<i class="lm-sheet__grip"></i>' + html;
    mask.append(box); root.append(mask);
    requestAnimationFrame(() => mask.classList.add('show'));
    const close = () => { mask.classList.remove('show'); setTimeout(() => mask.remove(), 220); };
    mask.addEventListener('click', e => { if (e.target === mask) close(); });
    box.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => on(b.dataset.x, close)));
  }

  await paint();
}
