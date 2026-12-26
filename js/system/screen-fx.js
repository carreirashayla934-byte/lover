// js/system/screen-fx.js —— 对方 chat-screen-effects 口径
// 两类全局配置：表情雨规则（触发词+自定义表情）+ 内置全屏特效（礼花/烟花/爱心/炸弹/骰子）。
import { uid, now, kvGet, kvSet, put, all, del, emit } from './base.js?v=20261226143000';

export const FX_RULES_EVENT = 'chat-screen-effect-rules-updated';
export const BUILTIN_SCREEN_EFFECTS = [
  { id: 'confetti', label: '礼花', emoji: '🎊' },
  { id: 'fireworks', label: '烟花', emoji: '🎆' },
  { id: 'hearts', label: '爱心', emoji: '💗' },
  { id: 'bomb', label: '炸弹', emoji: '💣' },
  { id: 'dice', label: '骰子', emoji: '🎲' },
];
export const DEFAULT_FX_RULES = [
  { id: 'fx_birthday', keyword: '生日, 生辰', emojis: '🎂🎉', enabled: true },
  { id: 'fx_newyear', keyword: '新年, 跨年', emojis: '🎆✨', enabled: true },
];
const RKEY = 'ai_phone_chat_screen_effect_rules_v1';
const BKEY = 'ai_phone_builtin_screen_effects_v1';

export function loadChatScreenEffectRules() { return kvGet(RKEY, null) || DEFAULT_FX_RULES; }
export function saveChatScreenEffectRules(r) { kvSet(RKEY, r); emit(FX_RULES_EVENT, { rules: r }); return r; }
export function resetChatScreenEffectRules() { return saveChatScreenEffectRules(DEFAULT_FX_RULES.map(x => ({ ...x }))); }
export function createChatScreenEffectRule(keyword = '', emojis = '') {
  const r = { id: uid('fx'), keyword, emojis, enabled: true }; saveChatScreenEffectRules([...loadChatScreenEffectRules(), r]); return r;
}
export function loadBuiltinScreenEffectSettings() {
  const d = {}; for (const x of BUILTIN_SCREEN_EFFECTS) d[x.id] = { enabled: true };
  return { ...d, ...(kvGet(BKEY, {}) || {}) };
}
export function saveBuiltinScreenEffectSettings(s) { kvSet(BKEY, s); emit(FX_RULES_EVENT, {}); return s; }
export function resetBuiltinScreenEffectSettings() { return saveBuiltinScreenEffectSettings({}); }

export function matchChatScreenEffectRule(text) {
  const t = String(text || '');
  for (const r of loadChatScreenEffectRules()) {
    if (!r.enabled) continue;
    const ks = String(r.keyword || '').split(/[,，、\s]+/).filter(Boolean);
    if (ks.some(k => t.includes(k))) return { type: 'emoji_rain', rule: r, emojis: Array.from(String(r.emojis || '🎉')) };
  }
  return null;
}
export function parseBuiltinEffect(text) {
  const t = String(text || '').trim();
  const m = /^\[特效[:：]\s*([^\]\s]+)\s*\]$/.exec(t);
  if (!m) return null;
  const hit = BUILTIN_SCREEN_EFFECTS.find(x => x.id === m[1] || x.label === m[1] || x.emoji === m[1]);
  return hit && loadBuiltinScreenEffectSettings()[hit.id]?.enabled ? hit : null;
}
export function rollChatDiceFace() { return 1 + Math.floor(Math.random() * 6); }
export function formatChatDiceResultMessage(face) { return `🎲 掷出了 ${face} 点`; }
export function isDiceOnlyMessage(text) { return /^🎲\s*掷出了\s*[1-6]\s*点$/.test(String(text || '').trim()); }
export function buildScreenEffectPromptHint() {
  const names = BUILTIN_SCREEN_EFFECTS.filter(x => loadBuiltinScreenEffectSettings()[x.id]?.enabled).map(x => x.label);
  return names.length ? `【全屏特效】单独发送 [特效:${names[0]}] 这类标签可播放${names.join('/')}；不要把它混进普通回复。` : '';
}
/** 播放：DOM 浮层动画，不改消息数据。 */
export function playScreenEffect(host, type, { emojis = [] } = {}) {
  if (!host) return;
  const layer = document.createElement('div');
  layer.className = 'yyk-fx-layer';
  layer.setAttribute('aria-hidden', 'true');
  host.appendChild(layer);
  const list = type === 'emoji_rain' ? (emojis.length ? emojis : ['🎉']) : [BUILTIN_SCREEN_EFFECTS.find(x => x.id === type)?.emoji || '✨'];
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('span');
    s.textContent = list[i % list.length];
    s.style.left = (2 + Math.random() * 94) + '%';
    s.style.animationDelay = (Math.random() * .5) + 's';
    s.style.animationDuration = (1.1 + Math.random() * .9) + 's';
    layer.appendChild(s);
  }
  setTimeout(() => layer.remove(), 2600);
}
