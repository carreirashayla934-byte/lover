// js/push-service.js
// ③ 主动推送：推送服务 / 发件箱 / 预览拆分 / 云端个人推送（本地占位可配置）。
// 不接管系统通知权限，只在站内维护一条发件箱 + 横幅预览，复用已有 msg-popup 语汇。
import * as store from './store.js?v=20261226133224';

const KV_OUT = 'pushOutbox';      // [{ id, chatId, title, preview, body, at, read, source }]
const KV_CFG = 'pushServiceCfg';  // { enabled, cloudUrl, splitPreview, maxKeep }

export const DEFAULT_CFG = { enabled: true, cloudUrl: '', splitPreview: true, maxKeep: 60 };
export function getCfg() { return { ...DEFAULT_CFG, ...(store.kvGet(KV_CFG, {}) || {}) }; }
export function setCfg(patch) { const n = { ...getCfg(), ...(patch || {}) }; store.kvSet(KV_CFG, n); return n; }

/** 预览拆分：长文折成一句横幅预览 + 完整正文，避免在锁屏/横幅里露一整段。 */
export function splitPreview(text, limit = 48) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= limit) return { preview: s, body: s, split: false };
  const cut = s.slice(0, limit);
  const p = Math.max(cut.lastIndexOf('，'), cut.lastIndexOf('。'), cut.lastIndexOf(' '), cut.lastIndexOf('、'));
  const preview = (p > limit * 0.5 ? cut.slice(0, p) : cut) + '…';
  return { preview, body: s, split: true };
}

export function enqueue({ chatId = '', title = '', text = '', source = 'local', at = Date.now() } = {}) {
  const cfg = getCfg();
  if (!cfg.enabled) return null;
  const { preview, body, split } = cfg.splitPreview ? splitPreview(text) : { preview: String(text || ''), body: String(text || ''), split: false };
  const all = store.kvGet(KV_OUT, []) || [];
  const rec = { id: store.uid(), chatId, title: String(title || '新消息'), preview, body, split, at, read: false, source };
  all.unshift(rec);
  store.kvSet(KV_OUT, all.slice(0, cfg.maxKeep));
  window.dispatchEvent(new CustomEvent('pb-push', { detail: rec }));
  // 云端个人推送：填了地址就真发；失败进可重试队列 + 本地通知兜底，不再静默丢失
  if (cfg.cloudUrl) {
    const payload = { title: rec.title, preview, text: body, chatId, at };
    fetch(cfg.cloudUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); })
      .catch(() => {
        try { window.pbPushQueue?.queue?.({ cloudUrl: cfg.cloudUrl, title: rec.title, preview, text: body, roleId: chatId }); } catch (_) {}
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted')
            new Notification(rec.title, { body: preview, tag: 'mini-phone-push' });
        } catch (_) {}
      });
  }
  return rec;
}

export function outbox({ unreadOnly = false, limit = 60 } = {}) {
  return (store.kvGet(KV_OUT, []) || []).filter(x => !unreadOnly || !x.read).slice(0, limit);
}
export function markRead(id) {
  const all = store.kvGet(KV_OUT, []) || [];
  const r = all.find(x => x.id === id); if (r) r.read = true;
  store.kvSet(KV_OUT, all); return r || null;
}
export function clearOutbox() { store.kvSet(KV_OUT, []); }

export function initPushService() {
  window.pbPush = { getCfg, setCfg, splitPreview, enqueue, outbox, markRead, clearOutbox, DEFAULT_CFG,
    pendingCount: () => (window.pbPushQueue?.list?.() || []).length };
  return window.pbPush;
}
