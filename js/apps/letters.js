// 慢递（2026-12-26）：写给 TA 的信隔一段时间才送到，TA 读完回信，回信也在路上走一阵。
// 引擎在 system/letters.js；多 AI：收件人从 Chats 里的角色挑，每封信只属于一个角色。
import { escapeHtml as esc, toast, confirmDialog } from '../ui.js?v=20261226093500';
import * as store from '../store.js?v=20261226093500';
import * as L from '../system/letters.js?v=20261226093500';

export const id = 'letters';
export const name = '慢递';
export const iconName = 'send';

const V = '20261226093500';
const PEN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l4.2-1 10.6-10.6a2.1 2.1 0 0 0-3-3L5.2 16 4 20z"/><path d="M14.5 6.5l3 3"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
const ENV = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3.5 7l8.5 6.2L20.5 7"/></svg>';
const TRASH = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
const fmtD = (t) => { const d = new Date(t); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const fmtT = (t) => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const avHtml = (src, nm, cls = 'lt-av') => src ? `<i class="${cls}" style="background-image:url('${esc(src)}')"></i>` : `<i class="${cls}">${esc(String(nm || '?').slice(0, 1))}</i>`;
const paras = (t) => String(t || '').split(/\n+/).map(s => s.trim()).filter(Boolean).map(s => `<p>${esc(s)}</p>`).join('');

function postmark(t, label = 'SLOW MAIL') {
  const d = new Date(t);
  return `<svg class="lt-pm" viewBox="0 0 80 80"><g fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="40" cy="40" r="30"/><circle cx="40" cy="40" r="24" opacity=".5"/></g>
    <path id="pmArc" d="M16 40a24 24 0 0 1 48 0" fill="none"/><text font-size="7" letter-spacing="2" fill="currentColor"><textPath href="#pmArc" startOffset="50%" text-anchor="middle">${label}</textPath></text>
    <text x="40" y="44" font-size="10" font-weight="700" text-anchor="middle" fill="currentColor">${d.getMonth() + 1}.${d.getDate()}</text>
    <text x="40" y="56" font-size="6.5" text-anchor="middle" fill="currentColor" opacity=".7">${d.getFullYear()}</text>
    <g stroke="currentColor" stroke-width="1.2" opacity=".55"><path d="M66 30c4 2 8 2 12 0M66 40c4 2 8 2 12 0M66 50c4 2 8 2 12 0"/></g></svg>`;
}

export async function render(root, ctx = {}) {
  root.classList.add('app-letters');
  const bar = root.parentElement?.querySelector('.appbar'); if (bar) bar.style.display = 'none';
  const { listRoster } = await import('../system/app-engine.js?v=' + V);
  let roster = await listRoster();
  const me = () => store.kvGet('namecard', {}) || {};
  let tab = 'in', who = 'all', tick = 0;
  const roleOf = (id) => roster.find(r => r.id === id);
  const onChange = () => { if (!root.isConnected) return window.removeEventListener('letters-changed', onChange); if (root.querySelector('.lt-home')) home(); };
  window.addEventListener('letters-changed', onChange);

  // ---------- 信箱 ----------
  function statusPill(l) {
    const left = l.deliverAt - Date.now();
    if (l.from === 'me') {
      if (l.status === 'transit') return `<em class="lt-st">在路上 · 还有 ${L.spanText(left)}</em>`;
      if (l.status === 'delivered') return '<em class="lt-st">已送到 · TA 在读</em>';
      const rep = L.list().find(x => x.id === l.replyId);
      if (rep && rep.status === 'transit') return `<em class="lt-st">回信在路上 · ${L.spanText(rep.deliverAt - Date.now())}</em>`;
      return '<em class="lt-st dark">TA 回信了</em>';
    }
    if (l.status === 'transit') return '';
    return l.read ? '<em class="lt-st">已读</em>' : '<em class="lt-st dark">新来信</em>';
  }
  function envCard(l, i) {
    const r = roleOf(l.roleId);
    const nm = r?.name || l.roleName || 'TA';
    const head = l.from === 'me' ? `寄给 ${esc(nm)}` : `${esc(nm)} 寄来`;
    return `<button class="lt-env${l.from === 'ta' && !l.read ? ' new' : ''}" data-open="${l.id}" style="--i:${i}">
      <span class="lt-stamp">${avHtml(r?.avatar, nm, 'lt-stamp__in')}</span>
      <span class="lt-env__m"><small>${head} · ${fmtD(l.from === 'me' ? l.sentAt : l.deliverAt)}</small>
        <b>${esc(l.title || String(l.body).slice(0, 16))}</b>${statusPill(l)}</span>
      ${postmark(l.from === 'me' ? l.sentAt : l.deliverAt)}</button>`;
  }
  async function home() {
    roster = await listRoster();
    const all = L.list();
    const pick = (x) => who === 'all' || x.roleId === who;
    const inbox = all.filter(x => x.from === 'ta' && x.status === 'arrived' && pick(x)).sort((a, b) => b.deliverAt - a.deliverAt);
    const sent = all.filter(x => x.from === 'me' && pick(x)).sort((a, b) => b.sentAt - a.sentAt);
    const road = all.filter(x => x.status === 'transit' && pick(x)).sort((a, b) => a.deliverAt - b.deliverAt);
    const next = road[0];
    const rows = tab === 'in' ? inbox : sent;
    const unread = all.filter(x => x.from === 'ta' && x.status === 'arrived' && !x.read).length;
    root.innerHTML = `<div class="lt-home">
      <header class="lt-top"><div><h1>慢递</h1><small>Slow Mail · 慢一点送到</small></div>
        <span class="lt-topr"><button class="lt-ib" data-a="desk" aria-label="回到桌面"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11 12 4l8 7M6.5 9.5V20h11V9.5"/></svg></button><button class="lt-ib dark" data-a="write" aria-label="写信">${PEN}</button></span></header>
      ${next ? (() => {
        const tot = next.deliverAt - next.sentAt, done = Math.min(1, Math.max(0, (Date.now() - next.sentAt) / tot));
        const nm = roleOf(next.roleId)?.name || next.roleName || 'TA';
        return `<section class="lt-road"><div class="lt-road__t"><small>${next.from === 'me' ? '你的信 · 正在寄往' : '有一封信 · 正在寄来'}</small><b>${esc(next.from === 'me' ? nm : nm + ' 的信')}</b></div>
          <div class="lt-road__track"><i class="a"></i><s style="width:${Math.round(done * 100)}%"></s><span class="lt-road__env" style="left:${Math.round(done * 100)}%">${ENV}</span><i class="b"></i></div>
          <div class="lt-road__f"><span>${fmtT(next.sentAt)} 寄出</span><span>${next.from === 'ta' ? '内容到了才能看' : '还有 ' + L.spanText(next.deliverAt - Date.now())}</span></div>
          ${road.length > 1 ? `<div class="lt-road__more">另有 ${road.length - 1} 封在路上</div>` : ''}</section>`;
      })() : `<section class="lt-road empty"><div class="lt-road__t"><small>信箱很安静</small><b>写一封慢一点的信</b></div><p>选好送达时间寄出去。信到了 TA 手里，TA 会读完再回你，回信也要在路上走一阵。</p></section>`}
      ${roster.length > 1 ? `<div class="lt-pills"><button class="lt-pill${who === 'all' ? ' on' : ''}" data-who="all">全部</button>${roster.map(r => `<button class="lt-pill${who === r.id ? ' on' : ''}" data-who="${esc(r.id)}">${avHtml(r.avatar, r.name, 'lt-av xs')}${esc(r.name)}</button>`).join('')}</div>` : ''}
      <div class="lt-seg"><button class="${tab === 'in' ? 'on' : ''}" data-tab="in">收到的${unread ? `<i>${unread}</i>` : ''}</button><button class="${tab === 'out' ? 'on' : ''}" data-tab="out">寄出的</button></div>
      <div class="lt-list m-stagger">${rows.length ? rows.map(envCard).join('') : `<div class="lt-empty">${tab === 'in' ? '还没有收到信。寄出一封，TA 读完会回你。' : '还没有寄出过信。'}</div>`}</div>
      <label class="lt-opt"><span><b>TA 也会主动写信</b><small>偶尔，没配接口时不会写</small></span><input type="checkbox" data-a="pro" ${L.prefs().proactive ? 'checked' : ''}><i></i></label>
    </div>`;
    root.querySelector('[data-a="desk"]').onclick = () => ctx.goHome?.();
    root.querySelector('[data-a="write"]').onclick = () => compose();
    root.querySelector('[data-a="pro"]').onchange = (e) => L.setPrefs({ proactive: e.target.checked });
    root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; home(); });
    root.querySelectorAll('[data-who]').forEach(b => b.onclick = () => { who = b.dataset.who; home(); });
    root.querySelectorAll('[data-open]').forEach(b => b.onclick = () => read(b.dataset.open));
    clearTimeout(tick); tick = setTimeout(() => { if (root.isConnected && root.querySelector('.lt-home')) home(); }, 60000);
  }

  // ---------- 读信 ----------
  async function read(id) {
    const l = L.list().find(x => x.id === id); if (!l) return home();
    const r = roleOf(l.roleId);
    const nm = r?.name || l.roleName || 'TA';
    const mine = l.from === 'me';
    const orig = l.replyTo ? L.list().find(x => x.id === l.replyTo) : null;
    const rep = l.replyId ? L.list().find(x => x.id === l.replyId) : null;
    root.innerHTML = `<div class="lt-read">
      <header class="lt-nav"><button class="lt-ib" data-a="back">${BACK}</button><div><b>${mine ? '寄给 ' + esc(nm) : esc(nm) + ' 的来信'}</b><small>${mine ? fmtT(l.sentAt) + ' 寄出' : fmtT(l.deliverAt) + ' 送达'}</small></div><button class="lt-ib" data-a="del" aria-label="删除">${TRASH}</button></header>
      <article class="lt-paper lt-open">
        ${postmark(mine ? l.sentAt : l.deliverAt)}
        ${l.title ? `<h2>${esc(l.title)}</h2>` : ''}
        <div class="lt-body">${paras(l.body)}</div>
        ${l.ps ? `<p class="lt-ps">P.S. ${esc(l.ps)}</p>` : ''}
        <div class="lt-sign"><span>${esc(l.sign || (mine ? me().name || '我' : nm))}</span><small>${fmtD(l.sentAt)}</small></div>
      </article>
      <div class="lt-meta">
        <div><span>寄出</span><b>${fmtT(l.sentAt)}</b></div>
        <div><span>路上</span><b>${L.spanText(l.deliverAt - l.sentAt)}</b></div>
        <div><span>${l.status === 'transit' ? '预计送达' : '送达'}</span><b>${fmtT(l.deliverAt)}</b></div>
      </div>
      ${orig ? `<button class="lt-link" data-go="${orig.id}">${ENV}<span>这是回你 ${fmtD(orig.sentAt)} 的那封信</span></button>` : ''}
      ${mine && rep && rep.status === 'arrived' ? `<button class="lt-link" data-go="${rep.id}">${ENV}<span>看 TA 的回信</span></button>` : ''}
      ${mine && l.status === 'delivered' ? '<div class="lt-hint">信已经到 TA 手里了，TA 读完会写回信。没配模型接口的话，回信会等到接口配好再写。</div>' : ''}
      ${!mine ? `<button class="lt-go" data-a="reply">${PEN}<span>回一封信</span></button>` : ''}
    </div>`;
    if (l.from === 'ta' && !l.read) L.patch(id, { read: true });
    root.querySelector('[data-a="back"]').onclick = home;
    root.querySelector('[data-a="reply"]')?.addEventListener('click', () => compose({ roleId: l.roleId, replyTo: l.id, title: '回信' }));
    root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => read(b.dataset.go));
    root.querySelector('[data-a="del"]').onclick = async () => {
      if (!await confirmDialog({ title: '删除这封信？', body: '删掉以后找不回来。', confirmText: '删除', danger: true })) return;
      L.remove(id); home();
    };
  }

  // ---------- 写信 ----------
  function compose(pre = {}) {
    if (!roster.length) return toast('先在消息里加一个角色');
    let roleId = pre.roleId || (who !== 'all' ? who : '') || roster[0].id, dur = 2;
    const draftKey = 'letterDraft';
    const draft = store.kvGet(draftKey, {}) || {};
    let title = pre.title ?? (draft.title || ''), body = draft.body || '';
    const paint = () => {
      const r = roleOf(roleId);
      root.innerHTML = `<div class="lt-write">
        <header class="lt-nav"><button class="lt-ib" data-a="back">${BACK}</button><div><b>${pre.replyTo ? '回信' : '写信'}</b><small>Write a letter</small></div><span class="lt-ib ghost"></span></header>
        <div class="lt-to"><span>寄给</span><div class="lt-pills in">${roster.map(x => `<button class="lt-pill${x.id === roleId ? ' on' : ''}" data-role="${esc(x.id)}"${pre.replyTo ? ' disabled' : ''}>${avHtml(x.avatar, x.name, 'lt-av xs')}${esc(x.name)}</button>`).join('')}</div></div>
        <article class="lt-paper edit">
          <span class="lt-stamp big">${avHtml(r?.avatar, r?.name, 'lt-stamp__in')}</span>
          <input class="lt-title" maxlength="24" placeholder="信封上写一句话（可不填）" value="${esc(title)}">
          <textarea class="lt-ta" placeholder="亲爱的${esc(r?.name || 'TA')}：">${esc(body)}</textarea>
          <div class="lt-sign"><span>${esc(me().name || '我')}</span><small>${fmtD(Date.now())}</small></div>
        </article>
        <div class="lt-card"><div class="lt-card__h"><b>多久送到</b><small>预计 ${fmtT(Date.now() + L.DURATIONS[dur][1])}</small></div>
          <div class="lt-durs">${L.DURATIONS.map((d, i) => `<button class="${i === dur ? 'on' : ''}" data-dur="${i}">${d[0]}</button>`).join('')}</div></div>
        <button class="lt-go" data-a="send">${ENV}<span>封好寄出</span></button>
      </div>`;
      const ta = root.querySelector('.lt-ta'), ti = root.querySelector('.lt-title');
      const keep = () => { body = ta.value; title = ti.value; if (!pre.replyTo) store.kvSet(draftKey, { title, body }); };
      ta.oninput = keep; ti.oninput = keep;
      root.querySelector('[data-a="back"]').onclick = () => (pre.replyTo ? read(pre.replyTo) : home());
      root.querySelectorAll('[data-role]').forEach(b => b.onclick = () => { keep(); roleId = b.dataset.role; paint(); });
      root.querySelectorAll('[data-dur]').forEach(b => b.onclick = () => { keep(); dur = +b.dataset.dur; paint(); });
      root.querySelector('[data-a="send"]').onclick = async () => {
        keep();
        if (body.trim().length < 2) return toast('信还是空的');
        const rr = roleOf(roleId);
        const rec = L.send({ roleId, roleName: rr?.name || '', title: title.trim(), body: body.trim(), sign: me().name || '', duration: L.DURATIONS[dur][1], replyTo: pre.replyTo || '' });
        if (!pre.replyTo) store.kvSet(draftKey, {});
        await seal(root.querySelector('.lt-paper'));
        toast('信寄出去了', 2200, 'success');
        tab = 'out'; home();
      };
    };
    paint();
  }

  // 封信：信纸折起，缩进信封，信封飞走
  function seal(paper) {
    return new Promise(res => {
      if (!paper) return res();
      const env = document.createElement('div'); env.className = 'lt-seal';
      env.innerHTML = `<div class="lt-seal__env"><i class="flap"></i><b>${ENV}</b></div>`;
      root.append(env);
      paper.classList.add('lt-fold');
      requestAnimationFrame(() => requestAnimationFrame(() => env.classList.add('in')));
      setTimeout(() => env.classList.add('fly'), 700);
      setTimeout(() => { env.remove(); res(); }, 1250);
    });
  }

  home();
}
