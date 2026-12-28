// 钱包 App（2026-12-23，用户：AI 发的红包/亲情卡要有地方落）
// 零钱（充值 / 提现）· TA 送我的亲属卡（本月额度，可以用来付一笔）· 我送出的亲属卡 · 银行卡 · 账单
// 数据都在 system/wallet.js：聊天里收红包、收转账、收亲属卡、发红包、转账都走这里。
import { el, toast, escapeHtml, popDigits } from '../ui.js?v=20261228123621';
import * as store from '../store.js?v=20261228123621';
import { glassSvg } from '../glass-icons.js?v=20261228123621';
import * as W from '../system/wallet.js?v=20261228123621';
let lastBal = null, lastNode = null, lastAt = 0; // 余额变化时数字逐位弹入（transitions.dev number pop-in），跨重绘保留

export const id = 'wallet';
export const name = '钱包';
export const iconName = 'wallet';

const Y = (n) => '¥' + (Number(n) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const X = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const UP = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
const DOWN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
const fmtT = (t) => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const av = (src, nm) => src ? `<img src="${escapeHtml(src)}" alt="">` : `<span>${escapeHtml(String(nm || '?').slice(0, 1))}</span>`;

export async function render(root) {
  root.classList.add('app-wallet');
  const bar = root.parentElement?.querySelector('.appbar');
  if (bar) { bar.querySelector('.appbar__title').textContent = '钱包'; bar.querySelector('.appbar__actions').innerHTML = `<button class="wv-add" data-a="card" aria-label="添加银行卡">${glassSvg('creditcards')}<b>添加银行卡</b></button>`; }

  async function sentCards() {
    try {
      const [msgs, chats] = await Promise.all([store.getAll('messages'), store.getAll('chats')]);
      const byId = new Map((chats || []).map(c => [c.id, c]));
      return (msgs || []).filter(m => m.type === 'familycard' && m.role === 'user' && m.extra?.status !== 'returned')
        .map(m => ({ m, chat: byId.get(m.chatId) })).filter(x => x.chat).sort((a, b) => b.m.createdAt - a.m.createdAt);
    } catch (_) { return []; }
  }

  // ===== iOS Wallet 式卡片叠放（2026-12-27）：零钱卡 · TA 送的亲属卡 · 我送出的亲属卡 · 银行卡 =====
  // 叠着只露每张卡顶上一截；点一张 → 它升到顶、其余收到底部成一摞，下面出这张卡的余额和明细；下滑卡片 / 点卡 / 点底部那摞收回。
  let openId = null;
  const SND = (k) => { try { window.fhBeep?.(k); } catch (_) {} };
  const GRAD = ['#2a2a2e,#0e0e10', '#3b2f5c,#151022', '#18324a,#0a1520', '#4a2a2a,#1a0d0d', '#23402f,#0b1710', '#4a3f22,#1a150a'];
  async function paint() {
    const s = W.loadWalletState();
    const fam = W.listFamilyCards();
    const sent = await sentCards();
    const txs = await W.listTransactions();
    const cards = s.cards || [];
    const deck = [
      { id: 'cash', kind: 'cash', title: '零钱', sub: 'POCKET CASH', big: Y(s.balance), meta: `总资产 ${Y(W.getWalletTotalBalance(s))}`, grad: '#1c1c1e,#000' },
      ...fam.map((c, i) => ({ id: 'fam:' + c.id, kind: 'fam', ref: c, title: `${c.fromName} 的亲属卡`, sub: 'FAMILY CARD', big: Y(Math.max(0, c.limit - c.used)), meta: `本月已用 ${Y(c.used)} / 额度 ${Y(c.limit)}`, pct: c.limit ? Math.min(100, c.used / c.limit * 100) : 0, av: av(c.avatar, c.fromName), grad: GRAD[(i + 1) % GRAD.length] })),
      ...sent.map(({ m, chat }, i) => ({ id: 'sent:' + m.id, kind: 'sent', title: `给 ${chat.title || 'TA'} 的亲属卡`, sub: 'SHARED BY ME', big: Y(m.extra?.limit), meta: m.extra?.status === 'joined' ? '对方已收下 · 每月额度' : '等待对方接收', av: av(chat.avatar, chat.title), grad: GRAD[(i + 3) % GRAD.length] })),
      ...cards.map((c, i) => ({ id: 'card:' + c.id, kind: 'card', ref: c, title: c.title, sub: c.bankLabel, big: Y(c.balance), meta: c.maskedNumber + (c.id === s.defaultCardId ? ' · 默认' : ''), grad: GRAD[(i + 2) % GRAD.length] })),
    ];
    if (openId && !deck.some(d => d.id === openId)) openId = null;
    const txOf = (d) => d.kind === 'cash' ? txs.filter(t => !t.cardId) : (d.ref ? txs.filter(t => t.cardId === d.ref.id) : []);
    const open = deck.find(d => d.id === openId);
    const cardHtml = (d) => `<div class="wv-card wv-${d.kind}" data-id="${d.id}" style="--g:linear-gradient(150deg,${d.grad})">
        <div class="wv-ctop"><div><b>${escapeHtml(d.title)}</b><small>${escapeHtml(d.sub || '')}</small></div>${d.av ? `<i class="wv-av">${d.av}</i>` : `<i class="wv-gi">${glassSvg(d.kind === 'cash' ? 'coin' : 'creditcards')}</i>`}</div>
        <div class="wv-big">${d.big}</div>
        <div class="wv-meta">${escapeHtml(d.meta || '')}</div>
        ${d.pct != null ? `<div class="wv-bar"><s style="width:${d.pct}%"></s></div>` : ''}
        <span class="wv-shine"></span></div>`;
    const list = open ? txOf(open).slice(0, 60) : [];
    root.innerHTML = `
      <div class="wv ${open ? 'is-open' : ''}">
        <div class="wv-deck" style="--n:${deck.length}">${deck.map((d, i) => {
          const isOpen = d.id === openId; const after = open && !isOpen; const k = after ? deck.filter(x => x.id !== openId).indexOf(d) : i;
          return `<div class="wv-slot ${isOpen ? 'on' : ''} ${after ? 'down' : ''}" style="--i:${i};--k:${k}">${cardHtml(d)}</div>`;
        }).join('')}</div>
        ${open ? `<div class="wv-detail">
          <div class="wv-acts">${open.kind === 'cash' ? `<button data-a="in">${DOWN}<span>充值</span></button><button data-a="out">${UP}<span>提现</span></button>`
            : open.kind === 'fam' ? `<button data-a="fampay">${UP}<span>用它付一笔</span></button><button data-a="famdel">${X}<span>解除</span></button>`
            : open.kind === 'card' ? `<button data-a="cardmore">${PLUS}<span>管理这张卡</span></button>` : ''}</div>
          <div class="wv-lh"><b>${open.kind === 'sent' ? '说明' : '收支明细'}</b><small>${open.kind === 'sent' ? '' : list.length + ' 笔'}</small></div>
          <div class="wv-list">${open.kind === 'sent' ? '<div class="wv-empty">这是你在聊天里送出去的亲属卡，对方怎么花由 TA 那边决定。</div>'
            : list.length ? list.map(t => `<div class="wv-tx"><i class="wv-txi">${glassSvg(t.amount > 0 ? 'coin' : t.category === '亲属卡' || t.cardId ? 'creditcards' : 'bill')}</i>
              <div class="wv-txm"><b>${escapeHtml(t.title || '')}</b><small>${fmtT(t.createdAt)}${t.detail ? ' · ' + escapeHtml(t.detail) : ''}</small></div>
              <span class="${t.amount > 0 ? 'in' : ''}">${t.amount > 0 ? '+' : '−'}${Y(Math.abs(t.amount))}</span></div>`).join('')
            : '<div class="wv-empty">还没有记录。聊天里收发转账、红包、亲属卡消费都会记在这里。</div>'}</div>
        </div>` : `<div class="wv-hint">轻点一张卡查看明细</div>`}
      </div>`;

    { const bv = root.querySelector('.wv-cash .wv-big'), cur = Y(s.balance);
      if (bv && lastBal !== null && lastBal !== cur) { bv.dataset.digits = lastBal; popDigits(bv, cur); }
      lastBal = cur; }

    const toggle = (id) => { openId = openId === id ? null : id; SND(openId ? 'sheetOpen' : 'sheetClose'); paint(); };
    root.querySelectorAll('.wv-slot').forEach(sl => {
      const card = sl.querySelector('.wv-card'); const id = card.dataset.id;
      let y0 = null, dy = 0;
      sl.addEventListener('pointerdown', (e) => { y0 = e.clientY; dy = 0; });
      sl.addEventListener('pointermove', (e) => { if (y0 == null || !sl.classList.contains('on')) return; dy = Math.max(0, e.clientY - y0); if (dy > 4) { card.style.transition = 'none'; card.style.transform = `translateY(${dy * 0.6}px)`; } });
      const up = () => {
        if (y0 == null) return; const moved = dy; y0 = null; card.style.transition = ''; card.style.transform = '';
        if (sl.classList.contains('on') && moved > 60) { openId = null; SND('sheetClose'); paint(); return; }   // 下滑收回
        if (moved < 6) toggle(sl.classList.contains('down') ? openId : id);                                // 点底部那摞也是收回
      };
      sl.addEventListener('pointerup', up); sl.addEventListener('pointercancel', () => { y0 = null; card.style.transform = ''; });
    });
    const on = (a, f) => { const b = root.querySelector(`[data-a="${a}"]`) || (a === 'card' && root.parentElement?.querySelector('.appbar [data-a="card"]')); if (b) b.onclick = f; };
    on('in', () => form('充值', [['amt', '金额（¥）', '100', 'num']], async (v) => {
      const n = Number(v.amt); if (!(n > 0)) return '写一下金额';
      await W.creditWalletBalance(n, '充值', '', '余额'); toast('已充值 ' + Y(n));
    }));
    on('out', () => form('提现', [['amt', '金额（¥）', '100', 'num']], async (v) => {
      const r = await W.withdrawWalletBalance(Number(v.amt)); if (!r.ok) return r.error; toast('已提现');
    }));
    on('card', () => form('添加银行卡', [['title', '卡名', '我的储蓄卡'], ['bank', '银行', 'POCKET BANK'], ['no', '卡号后四位', '0000', 'num'], ['bal', '卡内余额（¥）', '0', 'num']], async (v) => {
      W.createWalletCard({ title: v.title || '我的卡', bankLabel: v.bank || 'POCKET BANK', maskedNumber: '**** **** **** ' + String(v.no || '0000').replace(/\D/g, '').slice(-4).padStart(4, '0'), balance: Number(v.bal) || 0 });
      toast('已添加');
    }));
    on('fampay', () => famPop(open?.ref));
    on('famdel', async () => { W.removeFamilyCard(open.ref.id); openId = null; toast('已解除'); paint(); });
    on('cardmore', () => cardPop(open?.ref, s));
  }

  function pop(html) {
    const mask = el('div', { class: 'wl-mask' });
    const box = el('div', { class: 'wl-pop' });
    box.innerHTML = `<button class="wl-pop__x" data-x aria-label="关闭">${X}</button>${html}`;
    mask.append(box); (root.closest('.window') || root).append(mask);
    const close = () => mask.remove();
    mask.addEventListener('click', (e) => { if (e.target === mask || e.target.closest('[data-x]')) close(); });
    return { box, close };
  }

  function form(title, fields, onOk) {
    const p = pop(`<h3>${title}</h3>${fields.map(([k, l, ph, t]) => `<label class="wl-f"><span>${l}</span><input data-k="${k}" placeholder="${ph}"${t === 'num' ? ' type="number" inputmode="decimal" step="0.01"' : ''}></label>`).join('')}
      <button class="wl-pill is-on" data-ok>确定</button>`);
    setTimeout(() => p.box.querySelector('input')?.focus(), 60);
    p.box.querySelector('[data-ok]').onclick = async () => {
      const v = {}; p.box.querySelectorAll('[data-k]').forEach(i => { v[i.dataset.k] = i.value.trim(); });
      const err = await onOk(v); if (err) return toast(err);
      p.close(); paint();
    };
  }

  function famPop(c) {
    if (!c) return;
    const left = Math.max(0, c.limit - c.used);
    const p = pop(`<div class="wl-pfam"><i class="wl-av big">${av(c.avatar, c.fromName)}</i><b>${escapeHtml(c.fromName)} 的亲属卡</b>
      <div class="wl-kv"><span>每月额度</span><b>${Y(c.limit)}</b></div><div class="wl-kv"><span>本月已用</span><b>${Y(c.used)}</b></div><div class="wl-kv"><span>本月剩余</span><b>${Y(left)}</b></div></div>
      <label class="wl-f"><span>用它付一笔</span><input data-k="amt" type="number" inputmode="decimal" step="0.01" placeholder="金额"></label>
      <label class="wl-f"><input data-k="what" placeholder="买了什么（可选）"></label>
      <div class="wl-row"><button class="wl-pill" data-del>解除</button><button class="wl-pill is-on" data-pay>付款</button></div>`);
    p.box.querySelector('[data-pay]').onclick = async () => {
      const amt = Number(p.box.querySelector('[data-k="amt"]').value); const what = p.box.querySelector('[data-k="what"]').value.trim();
      const r = await W.payWithFamilyCard({ cardId: c.id, amount: amt, title: what || '亲属卡消费' });
      if (!r.ok) return toast(r.error);
      toast('已用亲属卡付款 ' + Y(amt)); p.close(); paint();
    };
    p.box.querySelector('[data-del]').onclick = () => { W.removeFamilyCard(c.id); toast('已解除'); p.close(); paint(); };
  }

  function cardPop(c, s) {
    if (!c) return;
    const p = pop(`<h3>${escapeHtml(c.title)}</h3><div class="wl-kv"><span>银行</span><b>${escapeHtml(c.bankLabel)}</b></div>
      <div class="wl-kv"><span>卡号</span><b>${escapeHtml(c.maskedNumber)}</b></div><div class="wl-kv"><span>余额</span><b>${Y(c.balance)}</b></div>
      <div class="wl-row"><button class="wl-pill" data-del>删除</button>${c.id !== s.defaultCardId ? '<button class="wl-pill is-on" data-def>设为默认</button>' : '<button class="wl-pill is-on" data-toin>转入零钱</button>'}</div>`);
    p.box.querySelector('[data-del]').onclick = () => { W.deleteWalletCard(c.id); p.close(); paint(); };
    const d = p.box.querySelector('[data-def]'); if (d) d.onclick = () => { W.setDefaultWalletCard(c.id); p.close(); paint(); };
    const t = p.box.querySelector('[data-toin]'); if (t) t.onclick = () => { p.close(); form('转入零钱', [['amt', '金额（¥）', String(c.balance || 0), 'num']], async (v) => { const r = W.transferCardToWalletBalance(c.id, Number(v.amt)); if (!r.ok) return r.error; toast('已转入'); }); };
  }

  let qd = 0;
  const onUpd = () => { if (root.isConnected) { if (!qd) qd = requestAnimationFrame(() => { qd = 0; if (!document.querySelector('.wl-mask')) paint(); }); } else window.removeEventListener(W.WALLET_UPDATED_EVENT, onUpd); };
  window.addEventListener(W.WALLET_UPDATED_EVENT, onUpd);
  await paint();
}
