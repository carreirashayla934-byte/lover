// 音乐 · Listen Now（多 AI）
// 首页：Mood 胶囊 / Today's Pick 拍立得叠卡 + 大日期 / For You 来自你的角色（每个角色按心情各推一首）
// 一起听：选一个角色进房间，唱片转着，TA 按自己的人设说感触、回你的话；听完存进 listeningRooms
// 曲库：本地上传的歌（能真放）+ 角色推荐过的歌；悬浮小唱片随时回到正在放的歌
import { el, icon, toast, escapeHtml } from '../ui.js?v=20261220130000';
import * as store from '../store.js?v=20261220130000';

export const id = 'music';
export const name = '音乐';
export const iconName = 'music';

const V = '20261220130000';
const esc = escapeHtml;
const MOODS = ['Calm', 'Crush', 'Blue', 'Dance', 'Rainy', 'Midnight'];
const MOOD_ZH = { Calm: '平静', Crush: '心动', Blue: '低落', Dance: '想跳舞', Rainy: '下雨天', Midnight: '深夜' };

// —— 播放状态（跨次打开保留）——
let audio = null;
let now = null;            // { key, title, artist, mediaId?, startedAt }
let fakeTimer = null;      // 推荐歌没有音源：只走时间
const subs = new Set();
const tell = () => subs.forEach(f => { try { f(); } catch (_) {} });

function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const songKey = s => (s.mediaId ? 'm:' + s.mediaId : 'r:' + (s.title || '') + '|' + (s.artist || ''));
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function cover(s, cls = '') {
  if (s.cover) return `<div class="lm-cover ${cls}"><img src="${esc(s.cover)}" alt=""></div>`;
  const h = hash(s.title + s.artist), tone = ['#1a1a1d', '#2b2b30', '#e9e9ec', '#cfcfd4', '#0f0f12'][h % 5];
  const dark = ['#1a1a1d', '#2b2b30', '#0f0f12'].includes(tone);
  return `<div class="lm-cover lm-cover--art ${cls}" style="--bg:${tone};--fg:${dark ? '#f2f2f4' : '#151518'};--a:${h % 360}deg">
    <span class="lm-cover__t">${esc((s.title || '♪').slice(0, 14))}</span><span class="lm-cover__a">${esc((s.artist || '').slice(0, 18))}</span></div>`;
}

async function library() {
  const rows = (await store.getAll('media')) || [];
  return rows.filter(m => (m.type || '').startsWith('audio/'))
    .map(m => ({ mediaId: m.id, title: (m.name || '未命名').replace(/\.[a-z0-9]+$/i, ''), artist: '本地', blob: m.blob }));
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

async function play(song) {
  stop(false);
  now = { key: songKey(song), title: song.title, artist: song.artist || '', mediaId: song.mediaId || '', cover: song.cover || '', startedAt: Date.now(), paused: false };
  if (song.mediaId) {
    let blob = song.blob;
    if (!blob) { const m = ((await store.getAll('media')) || []).find(x => x.id === song.mediaId); blob = m?.blob; }
    if (blob) {
      audio = new Audio(URL.createObjectURL(blob));
      audio.onended = () => { now.paused = true; tell(); };
      audio.play().catch(() => toast('点一下播放键开始'));
    }
  } else {
    fakeTimer = setInterval(tell, 1000);
  }
  tell();
}
function toggle() {
  if (!now) return;
  if (audio) { if (audio.paused) { audio.play(); now.paused = false; } else { audio.pause(); now.paused = true; } }
  else now.paused = !now.paused;
  tell();
}
function stop(clear = true) {
  if (audio) { audio.pause(); try { URL.revokeObjectURL(audio.src); } catch (_) {} audio = null; }
  clearInterval(fakeTimer); fakeTimer = null;
  if (clear) { now = null; tell(); }
}

export async function render(root, ctx) {
  const win = root.parentElement;
  win.classList.add('win-lm');
  root.classList.add('lm-root');
  root.innerHTML = '';

  const S = { tab: 'home', mood: store.kvGet('musicMood', 'Calm'), pickIdx: 0, room: null, q: '' };
  const page = el('div', { class: 'lm-page' });
  const nav = el('nav', { class: 'lm-nav' });
  nav.innerHTML = ['home', 'user', 'search'].map(t => `<button data-tab="${t}" aria-label="${t}">${icon(t)}</button>`).join('');
  const disc = el('button', { class: 'lm-disc', 'aria-label': '正在播放' });
  const fileInput = el('input', { type: 'file', accept: 'audio/*', multiple: true, style: 'display:none' });
  const exit = el('button', { class: 'lm-exit', 'aria-label': '返回桌面' });
  exit.innerHTML = icon('back');
  exit.addEventListener('click', () => ctx.goHome());
  root.append(exit, page, nav, disc, fileInput);

  fileInput.addEventListener('change', async () => {
    for (const f of Array.from(fileInput.files || [])) await store.saveMedia(f, f.name, f.type);
    fileInput.value = ''; toast('已加入曲库'); paint();
  });
  nav.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; S.tab = b.dataset.tab; paint(); });
  disc.addEventListener('click', () => playerSheet());

  const onTick = () => { if (!root.isConnected) { subs.delete(onTick); return; } paintDisc(); if (S.tab === 'user' && S.room) paintRoomTime(); };
  subs.add(onTick);

  function paintDisc() {
    disc.classList.toggle('on', !!now);
    disc.classList.toggle('spin', !!now && !now.paused);
    disc.innerHTML = now ? cover(now, 'lm-cover--disc') : '';
  }
  function paintNav() { nav.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab)); }

  async function paint() {
    paintNav(); paintDisc(); root.classList.toggle('in-room', S.tab === 'user' && !!S.room);
    if (S.tab === 'home') await paintHome();
    else if (S.tab === 'user') await paintListen();
    else await paintLibrary();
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
    page.querySelector('[data-act="upload"]')?.addEventListener('click', () => fileInput.click());
    page.querySelector('[data-act="playall"]')?.addEventListener('click', () => play(ps[S.pickIdx % ps.length]));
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
      if (x === 'play') { play(it); close(); }
      if (x === 'listen') { close(); startRoom(roleId, it); }
      if (x === 'again') { close(); recommend(roleId, null); }
    });
  }

  // ———————————————————— 一起听 ————————————————————
  async function paintListen() {
    if (S.room) return paintRoom();
    const ppl = await roster();
    const hist = ((await store.getAll('listeningRooms')) || []).filter(x => x.kind === 'room' && x.endedAt).sort((a, b) => b.startedAt - a.startedAt).slice(0, 12);
    const nm = Object.fromEntries(ppl.map(p => [p.id, p]));
    page.innerHTML = `
      <header class="lm-h"><h1>一起听</h1></header>
      <p class="lm-sub">${now ? `正在放《${esc(now.title)}》，选一个人进来` : '选一个人，选一首歌，一起听'}</p>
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
    const opts = [...(now ? [now] : []), ...(fy.items[roleId] ? [fy.items[roleId]] : []), ...lib].filter((s, i, a) => a.findIndex(x => songKey(x) === songKey(s)) === i).slice(0, 8);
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
    if (!now || songKey(now) !== songKey(song)) await play(song);
    S.room = { id: store.uid(), kind: 'room', characterId: roleId, name: r.name, avatar: r.avatar || '', song: { title: song.title, artist: song.artist || '', mediaId: song.mediaId || '' },
      msgs: [], likes: 0, startedAt: Date.now() };
    S.tab = 'user';
    try { const L = await import('../system/listen-together.js?v=' + V); L.inviteListeningRoom('music', roleId); } catch (_) {}
    await paint();
    roleSay('她邀请你一起听这首歌，你刚进来。');
  }
  async function roleSay(situation) {
    const R = S.room; if (!R) return;
    R.typing = true; paintRoomMsgs();
    let text = '';
    try {
      const L = await import('../system/listen-together.js?v=' + V);
      const said = R.msgs.slice(-8).map(m => `${m.who === 'me' ? '她' : R.name}：${m.text}`).join('\n');
      text = clean(await ask(R.characterId, `${L.listeningRoomPrompt(R.characterId)}\n你是「${R.name}」。正在一起听：《${R.song.title}》${R.song.artist ? ' - ' + R.song.artist : ''}。已经一起听了 ${mmss(Date.now() - R.startedAt)}。${situation}\n${said ? '刚才：\n' + said : ''}\n只输出你说的话（30 字内）。`, situation));
      try { L.applyListeningRoomReply(text, 'music', R.characterId); } catch (_) {}
    } catch (_) {}
    R.typing = false;
    if (S.room !== R) return;
    if (text) R.msgs.push({ who: 'role', text: text.slice(0, 80), at: Date.now() });
    else if (!R.msgs.length) R.msgs.push({ who: 'sys', text: '先在设置里连上 API，TA 才能说话', at: Date.now() });
    paintRoomMsgs();
  }
  function paintRoom() {
    const R = S.room;
    page.innerHTML = `
      <header class="lm-h lm-h--room"><h1>一起听</h1><button class="lm-end" data-act="end">结束</button></header>
      <div class="lm-room">
        <div class="lm-vinyl ${now && !now.paused ? 'spin' : ''}"><div class="lm-vinyl__lab">${cover(R.song, 'lm-cover--disc')}</div></div>
        <div class="lm-pair"><span class="lm-av">${R.avatar ? `<img src="${esc(R.avatar)}" alt="">` : esc(R.name.slice(0, 1))}</span><i></i><span class="lm-av lm-av--me">我</span></div>
        <div class="lm-room__t"><b>${esc(R.song.title)}</b><small>${esc(R.song.artist || '')}</small></div>
        <div class="lm-room__time">和 ${esc(R.name)} 一起听了 <b id="lm-rt">${mmss(Date.now() - R.startedAt)}</b></div>
        <div class="lm-room__ctl"><button data-act="toggle">${icon(now && !now.paused ? 'pause' : 'play')}</button></div>
        <div class="lm-msgs" id="lm-msgs"></div>
      </div>
      <div class="lm-say">
        <label class="lm-say__in">${icon('edit')}<input id="lm-in" maxlength="80" placeholder="说点什么…"></label>
        <button class="lm-say__k" data-act="like">${icon('heart')}<span id="lm-likes">${R.likes}</span></button>
        <button class="lm-say__k" data-act="send">${icon('chat')}<span id="lm-cnt">${R.msgs.length}</span></button>
      </div>`;
    paintRoomMsgs();
    page.querySelector('[data-act="end"]').addEventListener('click', endRoom);
    page.querySelector('[data-act="toggle"]').addEventListener('click', () => { toggle(); paintRoom(); });
    page.querySelector('[data-act="like"]').addEventListener('click', e => {
      R.likes++; page.querySelector('#lm-likes').textContent = R.likes; e.currentTarget.classList.add('pop'); setTimeout(() => e.currentTarget?.classList.remove('pop'), 300);
      if (R.likes === 1 || R.likes % 10 === 0) roleSay('她给这首歌点了喜欢。');
    });
    const send = () => { const inp = page.querySelector('#lm-in'); const v = inp.value.trim(); if (!v) return; inp.value = ''; R.msgs.push({ who: 'me', text: v, at: Date.now() }); paintRoomMsgs(); roleSay('她刚对你说了话，回她。'); };
    page.querySelector('[data-act="send"]').addEventListener('click', send);
    page.querySelector('#lm-in').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  }
  function paintRoomMsgs() {
    const R = S.room, box = page.querySelector('#lm-msgs'); if (!R || !box) return;
    box.innerHTML = R.msgs.slice(-30).map(m => `<div class="lm-m lm-m--${m.who}">${m.who === 'role' ? `<i>${esc(R.name)}</i>` : ''}<p>${esc(m.text)}</p></div>`).join('')
      + (R.typing ? `<div class="lm-m lm-m--role lm-m--typing"><i>${esc(R.name)}</i><p><span></span><span></span><span></span></p></div>` : '');
    const c = page.querySelector('#lm-cnt'); if (c) c.textContent = R.msgs.filter(m => m.who !== 'sys').length;
    box.scrollTop = box.scrollHeight;
  }
  function paintRoomTime() { const t = page.querySelector('#lm-rt'); if (t && S.room) t.textContent = mmss(Date.now() - S.room.startedAt); }
  async function endRoom() {
    const R = S.room; if (!R) return;
    S.room = null;
    const lastLine = [...R.msgs].reverse().find(m => m.who === 'role')?.text || '';
    await store.put('listeningRooms', { ...R, typing: false, endedAt: Date.now(), lastLine });
    try { const L = await import('../system/listen-together.js?v=' + V); L.leaveListeningRoom('music'); } catch (_) {}
    window.dispatchEvent(new CustomEvent('yyk-listening-glow', { detail: { roomId: R.id, characterId: R.characterId } }));
    toast(`和 ${R.name} 听了 ${mmss(Date.now() - R.startedAt)}`);
    paint();
  }

  // ———————————————————— 曲库 ————————————————————
  async function paintLibrary() {
    const lib = await library();
    const rec = (store.kvGet('musicRecHistory', []) || []).filter((s, i, a) => a.findIndex(x => x.title === s.title && x.artist === s.artist) === i);
    const q = S.q.toLowerCase();
    const hit = s => !q || (s.title + ' ' + (s.artist || '') + ' ' + (s.roleName || '')).toLowerCase().includes(q);
    page.innerHTML = `
      <header class="lm-h"><h1>Library</h1><button class="lm-h__btn" data-act="up" aria-label="上传">${icon('plus')}</button></header>
      <label class="lm-search">${icon('search')}<input id="lm-q" value="${esc(S.q)}" placeholder="搜歌名、歌手、谁推荐的"></label>
      <h2 class="lm-sec">本地 <span>${lib.length}</span></h2>
      <div class="lm-list">${lib.filter(hit).map((s, i) => row(s, 'l' + i, now?.key === songKey(s))).join('') || '<div class="lm-hint">点右上角 + 上传音频</div>'}</div>
      <h2 class="lm-sec">角色推荐过 <span>${rec.length}</span></h2>
      <div class="lm-list">${rec.filter(hit).slice(0, 40).map((s, i) => row({ ...s, artist: `${s.artist} · ${s.roleName}` }, 'r' + i, now?.key === songKey(s))).join('') || '<div class="lm-hint">在首页让角色推荐</div>'}</div>
      <div class="lm-pad"></div>`;
    const ql = page.querySelector('#lm-q');
    ql.addEventListener('input', () => { S.q = ql.value; const pos = ql.selectionStart; paintLibrary().then(() => { const n = page.querySelector('#lm-q'); n.focus(); n.setSelectionRange(pos, pos); }); });
    page.querySelector('[data-act="up"]').addEventListener('click', () => fileInput.click());
    page.querySelectorAll('[data-song]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.song; const s = k[0] === 'l' ? lib.filter(hit)[+k.slice(1)] : rec.filter(hit)[+k.slice(1)];
      if (s) play(s);
    }));
    page.querySelectorAll('[data-delm]').forEach(b => b.addEventListener('click', async e => {
      e.stopPropagation(); const ok = await ctx.confirm('删除这首？', '只从曲库移除。', { okText: '删除', danger: true });
      if (ok) { await store.del('media', b.dataset.delm); paintLibrary(); }
    }));
  }
  function row(s, k, on) {
    return `<div class="lm-row ${on ? 'on' : ''}" data-song="${k}">${cover(s, 'lm-cover--sm')}
      <span><b>${esc(s.title)}</b><small>${esc(s.artist || '')}</small></span>
      ${s.mediaId ? `<button class="lm-row__x" data-delm="${esc(s.mediaId)}">${icon('trash')}</button>` : `<i class="lm-row__tag">无音源</i>`}</div>`;
  }

  // ———————————————————— 播放器 / 弹层 ————————————————————
  function playerSheet() {
    if (!now) return;
    sheet(`${cover(now, 'lm-cover--big')}<h3>${esc(now.title)}</h3><p class="lm-sheet__a">${esc(now.artist || '')}${now.mediaId ? '' : ' · 推荐歌，没有音源'}</p>
      <div class="lm-sheet__row"><button class="lm-btn lm-btn--dark" data-x="toggle">${icon(now.paused ? 'play' : 'pause')}<span>${now.paused ? '播放' : '暂停'}</span></button>
      <button class="lm-btn" data-x="stop">${icon('close')}<span>停止</span></button></div>
      ${S.room ? '' : '<button class="lm-link" data-x="listen">找人一起听</button>'}`, (x, close) => {
      if (x === 'toggle') { toggle(); close(); }
      if (x === 'stop') { stop(); close(); }
      if (x === 'listen') { close(); S.tab = 'user'; paint(); }
    });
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
