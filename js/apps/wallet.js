// 钱包 App（2026-12-23，用户：AI 发的红包/亲情卡要有地方落）
// 零钱（充值 / 提现）· TA 送我的亲属卡（本月额度，可以用来付一笔）· 我送出的亲属卡 · 银行卡 · 账单
// 数据都在 system/wallet.js：聊天里收红包、收转账、收亲属卡、发红包、转账都走这里。
import { el, toast, escapeHtml, popDigits } from '../ui.js?v=20261226201403';
import * as store from '../store.js?v=20261226201403';
import * as W from '../system/wallet.js?v=20261226201403';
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
  if (bar) { bar.querySelector('.appbar__title').textContent = '钱包'; bar.querySelector('.appbar__actions').innerHTML = ''; }

  async function sentCards() {
    try {
      const [msgs, chats] = await Promise.all([store.getAll('messages'), store.getAll('chats')]);
      const byId = new Map((chats || []).map(c => [c.id, c]));
      return (msgs || []).filter(m => m.type === 'familycard' && m.role === 'user' && m.extra?.status !== 'returned')
        .map(m => ({ m, chat: byId.get(m.chatId) })).filter(x => x.chat).sort((a, b) => b.m.createdAt - a.m.createdAt);
    } catch (_) { return []; }
  }

  async function paint() {
    const s = W.loadWalletState();
    const fam = W.listFamilyCards();
    const sent = await sentCards();
    const txs = (await W.listTransactions()).slice(0, 40);
    const cards = s.cards || [];
    root.innerHTML = `
      <section class="wl-hero">
        <div class="wl-hero__k">零钱</div>
        <div class="wl-hero__v">${Y(s.balance)}</div>
        <div class="wl-hero__s">总资产 ${Y(W.getWalletTotalBalance(s))}${fam.length ? ` · 亲属卡本月可用 ${Y(fam.reduce((t, c) => t + Math.max(0, c.limit - c.used), 0))}` : ''}</div>
        <div class="wl-hero__btns"><button class="wl-hb" data-a="in">${DOWN}<span>充值</span></button><button class="wl-hb" data-a="out">${UP}<span>提现</span></button></div>
      </section>

      <div class="wl-h"><b>亲属卡</b><small>TA 送你的，每月额度自动重置</small></div>
      ${fam.length ? fam.map(c => {
        const left = Math.max(0, c.limit - c.used), pct = c.limit ? Math.min(100, c.used / c.limit * 100) : 0;
        return `<button class="wl-fam" data-fam="${c.id}"><i class="wl-av">${av(c.avatar, c.fromName)}</i>
          <div class="wl-fam__m"><b>${escapeHtml(c.fromName)} 的亲属卡</b><span>每月 ${Y(c.limit)} · 本月剩 ${Y(left)}</span><em><s style="width:${pct}%"></s></em></div></button>`;
      }).join('') : '<div class="wl-empty">还没有。聊天里 TA 送你亲属卡、你点「收下」后会出现在这里。</div>'}

      ${sent.length ? `<div class="wl-h"><b>我送出的亲属卡</b></div>
        ${sent.map(({ m, chat }) => `<div class="wl-fam is-sent"><i class="wl-av">${av(chat.avatar, chat.title)}</i>
          <div class="wl-fam__m"><b>给 ${escapeHtml(chat.title || 'TA')}</b><span>每月 ${Y(m.extra?.limit)} · ${m.extra?.status === 'joined' ? '对方已收下' : '等待对方接收'}</span></div></div>`).join('')}` : ''}

      <div class="wl-h"><b>银行卡</b><button class="wl-add" data-a="card">${PLUS}<span>添加</span></button></div>
      ${cards.length ? `<div class="wl-cards">${cards.map(c => `<div class="wl-card${c.id === s.defaultCardId ? ' is-def' : ''}" data-card="${c.id}">
          <div class="wl-card__t"><b>${escapeHtml(c.title)}</b><small>${escapeHtml(c.bankLabel)}</small></div>
          <div class="wl-card__n">${escapeHtml(c.maskedNumber)}</div>
          <div class="wl-card__f"><span>${Y(c.balance)}</span>${c.id === s.defaultCardId ? '<em>默认</em>' : ''}</div></div>`).join('')}</div>` : '<div class="wl-empty">提现会转到默认银行卡。</div>'}

      <div class="wl-h"><b>账单</b></div>
      <div class="wl-bill">${txs.length ? txs.map(t => `<div class="wl-tx"><div><b>${escapeHtml(t.title || '')}</b><small>${fmtT(t.createdAt)}${t.detail ? ' · ' + escapeHtml(t.detail) : ''}</small></div>
          <span class="${t.amount > 0 ? 'is-in' : ''}">${t.amount > 0 ? '+' : '−'}${Y(Math.abs(t.amount))}</span></div>`).join('') : '<div class="wl-empty">还没有账单。</div>'}</div>`;

    { const bv = root.querySelector('.wl-hero__v'), cur = Y(s.balance);
      if (bv && lastBal !== null && lastBal !== cur) { bv.dataset.digits = lastBal; popDigits(bv, cur); lastNode = bv; lastAt = Date.now(); }
      else if (bv && lastNode && lastBal === cur && Date.now() - lastAt < 900) bv.replaceWith(lastNode); // 紧接着又重绘一次：沿用正在跳的那个节点
      lastBal = cur; }
    root.querySelector('[data-a="in"]').onclick = () => form('充值', [['amt', '金额（¥）', '100', 'num']], async (v) => {
      const n = Number(v.amt); if (!(n > 0)) return '写一下金额';
      await W.creditWalletBalance(n, '充值', '', '余额'); toast('已充值 ' + Y(n));
    });
    root.querySelector('[data-a="out"]').onclick = () => form('提现', [['amt', '金额（¥）', '100', 'num']], async (v) => {
      const r = await W.withdrawWalletBalance(Number(v.amt)); if (!r.ok) return r.error; toast('已提现');
    });
    root.querySelector('[data-a="card"]').onclick = () => form('添加银行卡', [['title', '卡名', '我的储蓄卡'], ['bank', '银行', 'POCKET BANK'], ['no', '卡号后四位', '0000', 'num'], ['bal', '卡内余额（¥）', '0', 'num']], async (v) => {
      W.createWalletCard({ title: v.title || '我的卡', bankLabel: v.bank || 'POCKET BANK', maskedNumber: '**** **** **** ' + String(v.no || '0000').replace(/\D/g, '').slice(-4).padStart(4, '0'), balance: Number(v.bal) || 0 });
      toast('已添加');
    });
    root.querySelectorAll('[data-fam]').forEach(b => b.onclick = () => famPop(fam.find(c => c.id === b.dataset.fam)));
    root.querySelectorAll('[data-card]').forEach(b => b.onclick = () => cardPop(cards.find(c => c.id === b.dataset.card), s));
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
