// 电话（2026-12-22 重做）：仿 iOS 26「电话」App（用户截图 IMG_2402/2403）。
// 底部悬浮胶囊 tab：个人收藏 / 最近通话 / 联系人 / 拨号键盘。语音留言没做（用户：发语音先不做），所以不放假入口。
// 联系人 = 讯息里的角色（多 AI）；拨号输入 TA 的电话码也能打给 TA。
// 真正的通话界面复用 chat/call-screen.js（仿 iPhone 通话，AI 实时回话 + 朗读），挂断写 kv callLogs + 聊天里的通话记录。
// 图标全部自绘细线 SVG（用户规则）。
import { el, toast, escapeHtml } from '../ui.js?v=20261226024500';
import * as store from '../store.js?v=20261226024500';

export const id = 'call';
export const name = '通话';
export const iconName = 'phone';

const S = (d, w = 22, fill = false) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  star: S('<path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>', 24, true),
  clock: S('<circle cx="12" cy="12" r="9" fill="currentColor" stroke="none"/><path d="M12 7v5.2H8.6" stroke="#000" stroke-width="2.2" fill="none"/>', 24, true),
  person: S('<circle cx="12" cy="12" r="9.5" fill="currentColor"/><circle cx="12" cy="9.6" r="3.2" fill="#000"/><path d="M6.4 18.2c1.3-2.3 3.3-3.4 5.6-3.4s4.3 1.1 5.6 3.4" fill="#000"/>', 24, true),
  pad: S([4.5, 12, 19.5].flatMap(y => [4.5, 12, 19.5].map(x => `<circle cx="${x}" cy="${y - 1.5}" r="2.6"/>`)).join('') + '<circle cx="12" cy="23" r="0"/>', 24, true),
  phone: S('<path d="M6.6 2.8c.6-.3 1.3-.1 1.6.5l1.9 3.4c.3.6.2 1.3-.3 1.7L8.4 9.6c1.1 2.4 3.4 4.8 6 6l1.2-1.4c.4-.5 1.1-.6 1.7-.3l3.4 1.9c.6.3.8 1 .5 1.6l-1 2c-.5 1-1.6 1.6-2.7 1.4C10.4 19.8 4.2 13.6 3.2 6.5c-.2-1.1.4-2.2 1.4-2.7z"/>', 30, true),
  video: S('<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="M15.5 10.5 21.5 7v10l-6-3.5z"/>', 18, true),
  phoneSm: S('<path d="M6.6 2.8c.6-.3 1.3-.1 1.6.5l1.9 3.4c.3.6.2 1.3-.3 1.7L8.4 9.6c1.1 2.4 3.4 4.8 6 6l1.2-1.4c.4-.5 1.1-.6 1.7-.3l3.4 1.9c.6.3.8 1 .5 1.6l-1 2c-.5 1-1.6 1.6-2.7 1.4C10.4 19.8 4.2 13.6 3.2 6.5c-.2-1.1.4-2.2 1.4-2.7z"/>', 18, true),
  msg: S('<path d="M12 4c4.7 0 8.5 3 8.5 6.8s-3.8 6.8-8.5 6.8c-.9 0-1.7-.1-2.5-.3L5.2 19.5l1-3.4C4.5 14.8 3.5 12.9 3.5 10.8 3.5 7 7.3 4 12 4z"/>', 18, true),
  info: S('<circle cx="12" cy="6.5" r="1.3" fill="currentColor" stroke="none"/><path d="M10.5 10.5H12.5V18M10 18h5"/>', 20),
  back: S('<path d="M15 5l-7 7 7 7"/>', 22),
  del: S('<path d="M9 5h11v14H9l-6-7z" fill="currentColor" stroke="none"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5" stroke="#000" stroke-width="1.8"/>', 30, true),
  out: S('<path d="M7 17 17 7M9 7h8v8"/>', 13),
  inn: S('<path d="M17 7 7 17M15 17H7V9"/>', 13),
  filter: S('<path d="M4 7h16M7 12h10M10 17h4"/>', 22),
  addp: S('<circle cx="14" cy="9" r="3.5"/><path d="M8 19c1-3 3.3-4.5 6-4.5s5 1.5 6 4.5M3 13h5M5.5 10.5v5"/>', 26),
  plus: S('<path d="M12 5v14M5 12h14"/>', 24),
  search: S('<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>', 20),
  exit: S('<path d="M15 5l-7 7 7 7"/>', 20),
};
const KEYS = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['*', ''], ['0', '+'], ['#', '']];
const WD = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const digits = (x) => String(x || '').replace(/\D/g, '');
function when(t) {
  const d = new Date(t), now = new Date();
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t >= day0) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (t >= day0 - 86400000) return '昨天';
  if (t >= day0 - 6 * 86400000) return WD[d.getDay()];
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
// 中文名取拼音首字母：拿每个字母段的第一个汉字做界，用 zh 排序比较（不带拼音库）
const PY_B = '阿八嚓哒妸发旮哈讥咔垃痳拏噢妑七呥扨它穵夕丫帀'.split('');
const PY_L = 'ABCDEFGHJKLMNOPQRSTWXYZ'.split('');
function letterOf(name) {
  const c = String(name || '').trim().charAt(0);
  if (!c) return '#';
  if (/[a-z]/i.test(c)) return c.toUpperCase();
  if (!/[\u4e00-\u9fff]/.test(c)) return '#';
  let L = '#';
  for (let i = 0; i < PY_B.length; i++) { if (c.localeCompare(PY_B[i], 'zh-Hans-CN') >= 0) L = PY_L[i]; else break; }
  return L;
}
const AV_TONES = ['linear-gradient(180deg,#8e8e93,#5a5a5e)', 'linear-gradient(180deg,#6e6e73,#3a3a3c)', 'linear-gradient(180deg,#b0b0b5,#76767b)', 'linear-gradient(180deg,#5a5a5e,#2c2c2e)', 'linear-gradient(180deg,#9c9ca1,#636366)'];
function initAv(p) {
  if (p.avatar) return `<div class="ph-av"><img src="${escapeHtml(p.avatar)}" alt=""></div>`;
  let h = 0; for (const ch of String(p.name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `<div class="ph-av ph-av--init" style="background:${AV_TONES[h % AV_TONES.length]}">${escapeHtml(String(p.name || '?').charAt(0))}</div>`;
}
const fmtDur = (s) => s >= 60 ? `${Math.floor(s / 60)} 分 ${s % 60} 秒` : `${s} 秒`;

export async function render(root, ctx) {
  const win = root.parentElement;
  win.classList.add('win-ph');
  root.classList.add('ph-root');
  root.innerHTML = '';
  const st = { tab: store.kvGet('phoneTab', 'recents'), seg: 'all', num: '', detail: null, q: '' };

  const page = el('div', { class: 'ph-page' });
  const nav = el('nav', { class: 'ph-nav' });
  const TABS = [['favs', '个人收藏', I.star], ['recents', '最近通话', I.clock], ['contacts', '联系人', I.person], ['keypad', '拨号键盘', I.pad]];
  nav.innerHTML = TABS.map(([k, l, ic]) => `<button data-tab="${k}">${ic}<span>${l}</span></button>`).join('');
  root.append(page, nav);
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    st.tab = b.dataset.tab; st.detail = null; store.kvSet('phoneTab', st.tab); draw();
  });

  // ---- 数据：角色 + TA 的单聊 ----
  async function roster() {
    const { listRoster } = await import('../system/app-engine.js?v=20261226024500');
    const ps = await listRoster();
    const chats = ((await store.getAll('chats')) || []).filter(c => !c.mock && c.personaId && c.type !== 'group' && !c.isGroup);
    return ps.map(p => {
      const c = chats.find(x => x.personaId === p.id);
      return { id: p.id, name: c?.title || p.name || 'TA', avatar: c?.avatar || p.avatar || '', code: p.phoneCode || '', chat: c || null };
    });
  }
  const favs = () => store.kvGet('callFavs', []) || [];
  const avHtml = (p, cls = 'ph-av') => p?.name && !p.avatar ? initAv(p).replace('class="ph-av ph-av--init"', `class="${cls} ph-av--init"`) : `<div class="${cls}">${p?.avatar ? `<img src="${escapeHtml(p.avatar)}" alt="">` : I.person}</div>`;

  async function call(p, kind = 'voice') {
    if (!p) return;
    const { startCall } = await import('./chat/call-screen.js?v=20261226024500');
    let msgs = [];
    if (p.chat) try { msgs = ((await store.getAll('messages')) || []).filter(m => m.chatId === p.chat.id).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); } catch (_) {}
    const chat = p.chat || { id: '', title: p.name, avatar: p.avatar, personaId: p.id };
    startCall({ chat, kind, host: root, msgs, onLogged: () => { if (root.isConnected) setTimeout(draw, 700); } });
  }

  async function draw() {
    nav.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === st.tab));
    root.classList.toggle('is-detail', !!st.detail);
    root.querySelectorAll(':scope > .ph-az').forEach(x => x.remove());
    root.classList.toggle('on-contacts', st.tab === 'contacts' && !st.detail);
    const ppl = await roster();
    const byId = Object.fromEntries(ppl.map(p => [p.id, p]));
    const byName = (n) => ppl.find(p => p.name === n) || null;
    if (st.detail) return drawDetail(byId[st.detail] || null, ppl);

    if (st.tab === 'keypad') {
      page.innerHTML = `
        <button class="ph-exit" aria-label="返回桌面">${I.exit}</button>
        <div class="ph-kp">
          <div class="ph-kp-num"><span class="ph-kp-digits"></span><em class="ph-kp-who"></em></div>
          <div class="ph-kp-grid">${KEYS.map(([k, s]) => `<button class="ph-key" data-k="${k}"><b>${k}</b>${s ? `<small>${s}</small>` : ''}</button>`).join('')}</div>
          <div class="ph-kp-row"><span></span><button class="ph-dial" aria-label="拨打">${I.phone}</button><button class="ph-bs" aria-label="删除">${I.del}</button></div>
        </div>`;
      const dg = page.querySelector('.ph-kp-digits'), who = page.querySelector('.ph-kp-who'), bs = page.querySelector('.ph-bs');
      const match = () => st.num ? ppl.find(p => p.code && digits(p.code) === digits(st.num)) : null;
      const upd = () => { dg.textContent = st.num; const m = match(); who.textContent = m ? m.name : ''; bs.style.visibility = st.num ? 'visible' : 'hidden'; };
      page.querySelectorAll('.ph-key').forEach(b => b.addEventListener('click', () => { if (st.num.length < 18) st.num += b.dataset.k; upd(); }));
      bs.addEventListener('click', () => { st.num = st.num.slice(0, -1); upd(); });
      page.querySelector('.ph-dial').addEventListener('click', () => {
        if (!st.num) { const last = (store.kvGet('callLogs', []) || [])[0]; const p = last && (byId[last.personaId] || byName(last.num)); if (p?.code) { st.num = digits(p.code); upd(); } return; }
        const m = match();
        if (!m) { toast('您拨打的号码是空号'); return; }
        st.num = ''; upd(); call(m, 'voice');
      });
      upd();
    } else if (st.tab === 'recents') {
      let logs = (store.kvGet('callLogs', []) || []).filter(l => l && l.at);
      const missed = (l) => l.dir === 'in' && !l.duration && !l.declined;
      if (st.seg === 'missed') logs = logs.filter(missed);
      page.innerHTML = `
        <div class="ph-top"><button class="ph-pill ph-exit2" aria-label="返回桌面">${I.exit}</button>
          <div class="ph-seg"><button data-seg="all" class="${st.seg === 'all' ? 'on' : ''}">所有</button><button data-seg="missed" class="${st.seg === 'missed' ? 'on' : ''}">未接来电</button></div>
          <button class="ph-pill ph-edit">${logs.length ? '清除' : ''}</button></div>
        <h1 class="ph-h1">最近通话</h1>
        <div class="ph-list">${logs.length ? logs.map((l, i) => {
          const p = byId[l.personaId] || byName(l.num);
          return `<div class="ph-row" data-i="${i}">${avHtml(p)}
            <div class="ph-row-main"><b class="${missed(l) ? 'is-miss' : ''}">${escapeHtml(p?.name || l.num)}</b>
              <span>${l.kind === 'video' ? I.video : (l.dir === 'in' ? I.inn : I.out)}${l.kind === 'video' ? 'FaceTime 视频' : (missed(l) ? '未接来电' : l.declined ? '已拒绝' : !l.duration ? '已取消' : l.dir === 'in' ? '来电' : '语音通话')}</span></div>
            <time>${when(l.at)}</time><button class="ph-i" data-pid="${escapeHtml(p?.id || '')}" aria-label="详情">${I.info}</button></div>`;
        }).join('') : `<p class="ph-empty">${st.seg === 'missed' ? '没有未接来电' : '还没有通话记录'}</p>`}</div>`;
      page.querySelectorAll('[data-seg]').forEach(b => b.addEventListener('click', () => { st.seg = b.dataset.seg; draw(); }));
      page.querySelector('.ph-edit').addEventListener('click', async () => { if (!logs.length) return; if (!confirm('清除所有通话记录？')) return; await store.kvSet('callLogs', []); draw(); });
      page.querySelectorAll('.ph-row').forEach(r => r.addEventListener('click', (e) => {
        const l = logs[+r.dataset.i]; const p = byId[l.personaId] || byName(l.num);
        if (e.target.closest('.ph-i')) { if (p) { st.detail = p.id; draw(); } return; }
        if (p) call(p, l.kind === 'video' ? 'video' : 'voice'); else toast('这个联系人已经不在了');
      }));
    } else if (st.tab === 'contacts') {
      const nc = store.kvGet('namecard', {}) || {};
      const meRow = { id: '__me', name: nc.name || nc.nickname || '我', avatar: nc.avatar || '', me: true };
      const q = (st.q || '').trim();
      const all = [...ppl, meRow].filter(p => !q || p.name.includes(q) || (p.code && digits(p.code).includes(digits(q)) && digits(q)));
      const groups = {};
      all.forEach(p => { const L = letterOf(p.name); (groups[L] = groups[L] || []).push(p); });
      const order = Object.keys(groups).sort((x, y) => (x === '#') - (y === '#') || x.localeCompare(y));
      order.forEach(L => groups[L].sort((x, y) => x.name.localeCompare(y.name, 'zh-Hans-CN')));
      page.innerHTML = `
        <div class="ph-top ph-top--title"><button class="ph-pill ph-exit2" aria-label="返回桌面">${I.back}</button><b>联系人</b><button class="ph-pill ph-add" aria-label="添加">${I.plus}</button></div>
        <label class="ph-search">${I.search}<input placeholder="搜索" value="${escapeHtml(st.q || '')}" enterkeyhint="search"></label>
        <div class="ph-clist">${order.length ? order.map(L => `<section data-l="${L}"><h4>${L}</h4>${groups[L].map(p => `
          <div class="ph-row ph-crow" data-pid="${escapeHtml(p.id)}">${initAv(p)}<div class="ph-row-main"><b>${escapeHtml(p.name)}</b></div>${p.me ? '<em class="ph-me-tag">我</em>' : ''}</div>`).join('')}</section>`).join('')
          : `<p class="ph-empty">${q ? '没有找到' : '在讯息里加了角色，就会出现在这里'}</p>`}</div>
        <nav class="ph-az">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split('').map(L => `<button data-l="${L}">${L}</button>`).join('')}</nav>`;
      const inp = page.querySelector('.ph-search input');
      inp.addEventListener('input', () => { st.q = inp.value; const pos = inp.selectionStart; draw().then(() => { const n = page.querySelector('.ph-search input'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) {} } }); });
      page.querySelector('.ph-add').addEventListener('click', () => ctx.openApp ? ctx.openApp('persona') : null);
      const azEl = page.querySelector('.ph-az'); root.append(azEl);
      azEl.addEventListener('click', (e) => {
        const L = e.target.closest('[data-l]')?.dataset.l; if (!L) return;
        const keys = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#';
        const tgt = order.find(x => keys.indexOf(x) >= keys.indexOf(L)) || order[order.length - 1];
        const sec = tgt && page.querySelector(`section[data-l="${tgt}"]`); if (sec) page.scrollTo({ top: sec.offsetTop - 8, behavior: 'smooth' });
      });
      page.querySelectorAll('.ph-crow').forEach(r => r.addEventListener('click', () => {
        if (r.dataset.pid === '__me') { ctx.openApp ? ctx.openApp('chat') : null; return; }
        st.detail = r.dataset.pid; draw();
      }));
    } else { // favs
      const fs = favs().map(id => byId[id]).filter(Boolean);
      page.innerHTML = `
        <div class="ph-top"><button class="ph-pill ph-exit2" aria-label="返回桌面">${I.exit}</button><span></span><span></span></div>
        <h1 class="ph-h1">个人收藏</h1>
        ${fs.length ? `<div class="ph-favs">${fs.map(p => `<button class="ph-fav" data-pid="${escapeHtml(p.id)}">${avHtml(p, 'ph-av ph-av--xl')}<b>${escapeHtml(p.name)}</b><span>${I.phoneSm}语音通话</span></button>`).join('')}</div>`
        : '<p class="ph-empty">在联系人里点 TA，再点「添加到个人收藏」</p>'}`;
      page.querySelectorAll('.ph-fav').forEach(b => b.addEventListener('click', () => call(byId[b.dataset.pid], 'voice')));
    }
    page.querySelectorAll('.ph-exit, .ph-exit2').forEach(b => b.addEventListener('click', () => ctx.goHome()));
  }

  function drawDetail(p) {
    if (!p) { st.detail = null; return draw(); }
    const isFav = favs().includes(p.id);
    const logs = (store.kvGet('callLogs', []) || []).filter(l => l.personaId === p.id || l.num === p.name).slice(0, 6);
    page.innerHTML = `
      <div class="ph-top"><button class="ph-pill ph-back" aria-label="返回">${I.back}</button><span></span><span></span></div>
      <div class="ph-card">${avHtml(p, 'ph-av ph-av--hero')}<h2>${escapeHtml(p.name)}</h2>
        <div class="ph-acts">
          <button data-a="msg">${I.msg}<span>信息</span></button>
          <button data-a="voice">${I.phoneSm}<span>呼叫</span></button>
          <button data-a="video">${I.video}<span>视频</span></button>
        </div></div>
      ${p.code ? `<div class="ph-box"><small>电话</small><b>${escapeHtml(p.code)}</b></div>` : ''}
      ${logs.length ? `<div class="ph-box"><small>最近通话</small>${logs.map(l => `<div class="ph-hist"><span>${when(l.at)}</span><span>${l.kind === 'video' ? 'FaceTime 视频' : l.dir === 'in' ? '来电' : '呼出'}</span><span>${l.duration ? fmtDur(l.duration) : l.dir === 'in' ? (l.declined ? '已拒绝' : '未接') : '已取消'}</span></div>`).join('')}</div>` : ''}
      <div class="ph-box ph-box--btn"><button data-a="fav">${isFav ? '从个人收藏中移除' : '添加到个人收藏'}</button></div>`;
    page.querySelector('.ph-back').addEventListener('click', () => { st.detail = null; draw(); });
    page.querySelector('.ph-card').addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'msg') { if (p.chat) ctx.openApp ? ctx.openApp('chat') : toast('去讯息里找 TA'); else toast('先在讯息里和 TA 开个聊天'); return; }
      call(p, a);
    });
    page.querySelector('[data-a="fav"]').addEventListener('click', async () => {
      const f = favs(); const nx = isFav ? f.filter(x => x !== p.id) : [...f, p.id];
      await store.kvSet('callFavs', nx); drawDetail(p);
    });
  }
  await draw();
}
