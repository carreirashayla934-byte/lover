// 钱包 / 转账 / 扫码支付（对照 wallet-storage.ts + wallet-types.ts + transfer.ts + scan-pay-card + exchange-rates）
import { uid, now, kvGet, kvSet, put, all, emit, cleanText } from './base.js?v=20261222071500';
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
