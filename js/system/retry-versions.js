// js/system/retry-versions.js —— 对方 chat-retry-versions 口径
// 重试不是覆盖：同一条消息形成版本序列，可来回切换，删会话时一起清干净。
import { uid, now, put, byIndex, all, del, emit } from './base.js?v=20261226164008';
export const retryMessageStart = (m) => (m?.extra?.retryRootId || m?.id || '');
export async function findRetrySeries(messageId) {
  const rows = (await byIndex('retryVersions', 'messageId', messageId)) || [];
  return rows.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}
export async function beginRetryVersion(message) {
  const root = retryMessageStart(message);
  const rows = await findRetrySeries(root);
  const v = { id: uid('rv'), messageId: root, index: rows.length,
    content: String(message?.content || ''), createdAt: now(), status: 'pending' };
  await put('retryVersions', v); return v;
}
export async function finishRetryVersion(id, content) {
  // 版本 id 与 messageId 是两个维度：必须按 id 找，否则会把同一条记录覆盖到别的序列下
  const v = ((await all('retryVersions')) || []).find(x => x.id === id) || { id, messageId: id };
  await put('retryVersions', { ...v, content: String(content || ''), status: 'done', createdAt: now() });
  emit('chat-retry-version-finished', { id, messageId: v.messageId, content });
}
export async function selectRetryVersion(root, index) {
  const rows = await findRetrySeries(root);
  return rows[Math.max(0, Math.min(rows.length - 1, index))] || null;
}
export const retrySourceText = (v) => String(v?.content || '');
export async function recoverPendingRetryVersions() {
  const rows = (await byIndex('retryVersions', 'createdAt', 0)) || [];
  for (const v of rows) if (v.status === 'pending') await del('retryVersions', v.id);
}
export async function clearChatRetryVersions(messageId) {
  const rows = await findRetrySeries(messageId);
  for (const v of rows) await del('retryVersions', v.id);
}
