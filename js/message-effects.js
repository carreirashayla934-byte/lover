// js/message-effects.js
// ③ 消息效果：Tapback 点回 / 转发协议 / 屏幕特效 / 重试版本。
// 纯逻辑 + 极轻自创呈现（气泡上的小 chip、全屏一次性特效），不改已有气泡结构。
import * as store from './store.js?v=20261222232000';

const KV_TAP = 'msgTapbacks';      // { [msgId]: emoji }
const KV_FWD = 'msgForwards';      // [{ id, fromChat, toChat, text, at }]
const KV_VER = 'msgRetryVersions'; // { [msgId]: [旧文本...] }

export const TAP_EMOJIS = ['❤️', '👍', '👎', '😂', '‼️', '❓'];

export function getTapbacks() { return store.kvGet(KV_TAP, {}) || {}; }
export function tapback(msgId, emoji) {
  const all = getTapbacks();
  if (!TAP_EMOJIS.includes(emoji)) return null;
  if (all[msgId] === emoji) delete all[msgId]; else all[msgId] = emoji;
  store.kvSet(KV_TAP, all);
  window.dispatchEvent(new CustomEvent('pb-tapback', { detail: { msgId, emoji: all[msgId] || '' } }));
  return all[msgId] || '';
}

/** 转发协议：认 [转发]内容[/转发]，也支持手动转发调用；落发件箱记录。 */
export function parseForward(raw) {
  const m = String(raw || '').match(/\[转发\]([\s\S]*?)\[\/转发\]/);
  return m ? { text: m[1].trim(), clean: String(raw).replace(/\[转发\][\s\S]*?\[\/转发\]/, '').trim() } : null;
}
export function forwardMessage({ msgId = '', fromChat = '', toChat = '', text = '' }) {
  const all = store.kvGet(KV_FWD, []) || [];
  const rec = { id: store.uid(), msgId, fromChat, toChat, text: String(text || '').slice(0, 500), at: Date.now() };
  all.unshift(rec); store.kvSet(KV_FWD, all.slice(0, 200));
  window.dispatchEvent(new CustomEvent('pb-forward', { detail: rec }));
  return rec;
}
export function listForwards() { return store.kvGet(KV_FWD, []) || []; }

/** 屏幕特效：[特效:名称] 触发一次性 CSS class 闪动；名称白名单防注入。 */
const EFFECTS = new Set(['heart', 'confetti', 'shake', 'flash', 'rain', 'glow']);
export function parseScreenEffect(raw) {
  const m = String(raw || '').match(/\[特效[:：]\s*([^\]\n]{1,20})\]/);
  const name = m ? String(m[1]).trim().toLowerCase() : '';
  return { name: EFFECTS.has(name) ? name : '', clean: m ? String(raw).replace(m[0], '').trim() : String(raw || '') };
}
export function playScreenEffect(name) {
  if (!EFFECTS.has(name)) return false;
  const n = document.createElement('div');
  n.className = 'pb-fx pb-fx--' + name;
  n.setAttribute('aria-hidden', 'true');
  document.body.append(n);
  setTimeout(() => n.remove(), 1400);
  window.dispatchEvent(new CustomEvent('pb-effect', { detail: { name } }));
  return true;
}

/** 重试版本：保留旧文本再替换，可回看上一版。 */
export function saveRetryVersion(msgId, oldText) {
  const all = store.kvGet(KV_VER, {}) || {};
  if (!msgId || !String(oldText || '').trim()) return [];
  all[msgId] = [...(all[msgId] || []), String(oldText).slice(0, 1000)].slice(-5);
  store.kvSet(KV_VER, all);
  return all[msgId];
}
export function retryVersions(msgId) { return (store.kvGet(KV_VER, {}) || {})[msgId] || []; }

/** 给一条气泡行追加 Tapback chip（自创极轻 UI，挂在已有 msg-col 内）。 */
export function decorateBubble(node, msgId) {
  if (!node || !msgId) return;
  const emoji = getTapbacks()[msgId];
  if (!emoji) return;
  const col = node.querySelector('.msg-col');
  if (!col || col.querySelector('.pb-tap')) return;
  const chip = document.createElement('span');
  chip.className = 'pb-tap'; chip.textContent = emoji;
  col.append(chip);
}

/** 一轮 AI 回复的统一效果处理：转发 → 特效 → 返回清洗后文本。 */
export function applyEffects(raw, { chatId = '' } = {}) {
  let text = String(raw || '');
  const fwd = parseForward(text);
  if (fwd) { forwardMessage({ fromChat: chatId, text: fwd.text }); text = fwd.clean; }
  const fx = parseScreenEffect(text);
  if (fx.name) playScreenEffect(fx.name);
  return { text: fx.clean, forward: fwd, effect: fx.name };
}

export function initMessageEffects() {
  window.pbMsgEffects = { TAP_EMOJIS, getTapbacks, tapback, parseForward, forwardMessage, listForwards, parseScreenEffect, playScreenEffect, saveRetryVersion, retryVersions, decorateBubble, applyEffects };
  window.addEventListener('pb-tapback', (e) => {
    const id = e.detail?.msgId;
    document.querySelectorAll(`[data-msg-id="${CSS.escape(String(id))}"]`).forEach(n => {
      n.querySelector('.pb-tap')?.remove();
      if (e.detail?.emoji) decorateBubble(n, id);
    });
  });
  return window.pbMsgEffects;
}
