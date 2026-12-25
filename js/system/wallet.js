// 钱包 / 转账 / 扫码支付（对照 wallet-storage.ts + wallet-types.ts + transfer.ts + scan-pay-card + exchange-rates）
import { uid, now, kvGet, kvSet, put, all, emit, cleanText } from './base.js?v=20261226042500';
export const WALLET_BALANCE_ACCOUNT_ID = 'wallet_balance_account';
export const WALLET_UPDATED_EVENT = 'wallet-state-updated';
export const EXCHANGE_RATES = { CNY: 1, USD: 0.14, JPY: 21.6, HKD: 1.09, EUR: 0.13 };
export function createDefaultWalletState() {
  return { currency: 'CNY', balance: 1200, cards: [], defaultCardId: '', updatedAt: now() };
}
export function loadWalletState() { return { ...createDefaultWalletState(), ...(kvGet('yykWalletState', {}) || {}) }; }
export function saveWalletState(state) { const s = { ...state, updatedAt: now() }; kvSet('yykWalletState', s); emit(WALLET_UPDATED_EVENT, s); return s; }
export function formatWalletAmount(amount, currency = loadWalletState().currency || 'CNY') {
  const n = Number(amount) || 0; const sym = { CNY: '¥', USD: '$', JPY: '¥', HKD: 'HK$', EUR: '€' }[currency] || '¥';
  return sym + n.toFixed(2);
}
export const getWalletBalance = (state) => Number(state?.balance) || 0;
export function getWalletTotalBalance(state) { return getWalletBalance(state) + (state?.cards || []).reduce((s,c)=>s+(Number(c.balance)||0),0); }
export async function changeWalletCurrency(currency) {
  const s = loadWalletState(); if (!EXCHANGE_RATES[currency]) return { ok: false, error: '不支持的币种' };
  s.currency = currency; saveWalletState(s); return { ok: true, state: s };
}
export function createWalletCard(input = {}) {
  const s = loadWalletState();
  const card = { id: uid('wc'), title: input.title || '我的卡', bankLabel: input.bankLabel || 'POCKET BANK',
    maskedNumber: input.maskedNumber || '**** **** **** 0000', cardStyle: input.cardStyle || 'mono',
    balance: Number(input.balance) || 0, note: input.note || '', accentLabel: input.accentLabel || '', createdAt: now() };
  s.cards = [...(s.cards || []), card]; if (!s.defaultCardId) s.defaultCardId = card.id;
  return saveWalletState(s);
}
export function deleteWalletCard(cardId) {
  const s = loadWalletState(); const before = (s.cards||[]).length;
  s.cards = (s.cards||[]).filter(c=>c.id!==cardId); if (s.defaultCardId===cardId) s.defaultCardId = (s.cards[0]||{}).id||'';
  saveWalletState(s); return { ok: s.cards.length < before, state: s };
}
export const setDefaultWalletCard = (cardId) => saveWalletState({ ...loadWalletState(), defaultCardId: cardId });
async function tx(input) {
  const rec = { id: uid('wt'), ...input, createdAt: now() };
  await put('walletTransactions', rec); emit(WALLET_UPDATED_EVENT, rec); return rec;
}
export async function creditWalletBalance(amount, title, detail, category = '余额') {
  const s = loadWalletState(); const n = Number(amount)||0; s.balance = getWalletBalance(s) + n; saveWalletState(s);
  return { ok: true, state: s, transaction: await tx({ kind:'credit', amount:n, title, detail, category }) };
}
export async function payWithWalletBalance(input) {
  const s = loadWalletState(); const n = Number(input.amount)||0;
  if (n <= 0) return { ok:false, error:'金额无效' };
  if (getWalletBalance(s) < n) return { ok:false, error:'余额不足' };
  s.balance = getWalletBalance(s) - n; saveWalletState(s);
  return { ok:true, state:s, transaction: await tx({ kind:'pay', amount:-n, title:input.title||'支付', detail:input.detail||'', category:'余额' }) };
}
export async function payWithWalletCard(input) {
  const s = loadWalletState(); const c = (s.cards||[]).find(x=>x.id===input.cardId);
  if (!c) return { ok:false, error:'卡不存在' }; const n = Number(input.amount)||0;
  if ((Number(c.balance)||0) < n) return { ok:false, error:'卡内余额不足' };
  c.balance = (Number(c.balance)||0) - n; saveWalletState(s);
  return { ok:true, state:s, transaction: await tx({ kind:'pay', amount:-n, cardId:c.id, title:input.title||'支付', detail:input.detail||'', category:'卡' }) };
}
export function transferCardToWalletBalance(cardId, amount) {
  const s = loadWalletState(); const c=(s.cards||[]).find(x=>x.id===cardId); const n=Number(amount)||0;
  if(!c || (Number(c.balance)||0)<n) return { ok:false, error:'卡或余额不足' };
  c.balance=(Number(c.balance)||0)-n; s.balance=getWalletBalance(s)+n; saveWalletState(s);
  return { ok:true, state:s, transactions:[{ kind:'cardToBalance', amount:n }] };
}
export const listTransactions = async () => ((await all('walletTransactions'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
export const convertAmount = (amount, from, to) => (Number(amount)||0)/(EXCHANGE_RATES[from]||1)*(EXCHANGE_RATES[to]||1);

// ===== 亲属卡（2026-12-23）：TA 送的、你收下的卡。每月额度，按自然月重置已用额度 =====
const monthKey = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
function rollFamily(c) { const k = monthKey(); return c.month === k ? c : { ...c, month: k, used: 0 }; }
export function listFamilyCards() { return (loadWalletState().familyCards || []).map(rollFamily); }
export function addFamilyCard(input = {}) {
  const s = loadWalletState(); const list = s.familyCards || [];
  if (input.msgId && list.some(c => c.msgId === input.msgId)) return s;
  const card = { id: uid('fc'), msgId: input.msgId || '', chatId: input.chatId || '', pid: input.pid || '', fromName: input.fromName || 'TA',
    avatar: input.avatar || '', limit: Number(input.limit) || 0, used: 0, month: monthKey(), createdAt: now() };
  s.familyCards = [...list, card]; return saveWalletState(s);
}
export function removeFamilyCard(id) { const s = loadWalletState(); s.familyCards = (s.familyCards || []).filter(c => c.id !== id); return saveWalletState(s); }
export async function payWithFamilyCard(input) {
  const s = loadWalletState(); const list = (s.familyCards || []).map(rollFamily);
  const c = list.find(x => x.id === input.cardId); const n = Number(input.amount) || 0;
  if (!c) return { ok: false, error: '卡不存在' };
  if (n <= 0) return { ok: false, error: '金额无效' };
  if (c.limit - c.used < n) return { ok: false, error: '本月额度不够' };
  c.used = Math.round((c.used + n) * 100) / 100; s.familyCards = list; saveWalletState(s);
  return { ok: true, card: c, transaction: await tx({ kind: 'family', amount: -n, cardId: c.id, title: input.title || '亲属卡消费', detail: `${c.fromName} 的亲属卡`, category: '亲属卡' }) };
}
export async function withdrawWalletBalance(amount) {
  const s = loadWalletState(); const n = Number(amount) || 0;
  if (n <= 0) return { ok: false, error: '金额无效' };
  if (getWalletBalance(s) < n) return { ok: false, error: '零钱不够' };
  s.balance = getWalletBalance(s) - n;
  const c = (s.cards || []).find(x => x.id === s.defaultCardId); if (c) c.balance = (Number(c.balance) || 0) + n;
  saveWalletState(s);
  return { ok: true, state: s, transaction: await tx({ kind: 'withdraw', amount: -n, title: '提现', detail: c ? '到 ' + c.title : '', category: '余额' }) };
}
