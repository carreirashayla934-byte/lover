// js/system/session-merge.js —— 对方 chat-session-merge 口径
// 同一角色的单聊、同一批成员的群聊算重复；合并=消息并入最近活跃会话，其余一站式清掉。
import { all, byIndex, put, del, emit } from './base.js?v=20261226033000';
export const CHAT_SESSIONS_MERGED_EVENT = 'chat-sessions-merged';
const dismissKey = 'ai_phone_dismissed_session_merge_signatures';
const sig = (ids) => [...ids].sort().join('|');
export async function findDuplicateSessionGroups() {
  const chats = (await all('chats')) || [], groups = (await all('groupChats')) || [];
  const byPersona = new Map();
  for (const c of chats) {
    const k = 'p:' + (c.personaId || c.id);
    (byPersona.get(k) || byPersona.set(k, []).get(k)).push({ type: 'chat', rec: c, signature: 'p:' + (c.personaId || c.id) });
  }
  const byMembers = new Map();
  for (const g of groups) {
    const k = 'g:' + sig((g.members || []).map(m => m.name || m));
    (byMembers.get(k) || byMembers.set(k, []).get(k)).push({ type: 'group', rec: g, signature: k });
  }
  return [...byPersona.values(), ...byMembers.values()].filter(x => x.length > 1).map((items, i) => ({
    id: 'merge_' + i, signature: items[0].signature,
    keep: [...items].sort((a, b) => (b.rec.updatedAt || b.rec.createdAt || 0) - (a.rec.updatedAt || a.rec.createdAt || 0))[0],
    items,
  }));
}
export function dismissMergeSignatures(list) {
  const cur = JSON.parse(localStorage.getItem(dismissKey) || '[]');
  localStorage.setItem(dismissKey, JSON.stringify([...new Set([...cur, ...list])]));
}
export async function findPromptableDuplicateSessionGroups() {
  const cur = JSON.parse(localStorage.getItem(dismissKey) || '[]');
  return (await findDuplicateSessionGroups()).filter(g => !cur.includes(g.signature));
}
export async function mergeDuplicateSessionGroup(group) {
  const keep = group.keep;
  for (const it of group.items) {
    if (it === keep) continue;
    const src = it.rec.id, dst = keep.rec.id;
    if (it.type === 'chat' && keep.type === 'chat') {
      const ms = (await byIndex('messages', 'chatId', src)) || [];
      for (const m of ms) await put('messages', { ...m, chatId: dst });
      await del('chats', src);
    } else if (it.type === 'group' && keep.type === 'group') {
      const ms = (await byIndex('groupMessages', 'groupId', src)) || [];
      for (const m of ms) await put('groupMessages', { ...m, groupId: dst });
      const ts = (await byIndex('groupTurns', 'groupId', src)) || [];
      for (const t of ts) await put('groupTurns', { ...t, groupId: dst });
      await del('groupChats', src);
    }
  }
  emit(CHAT_SESSIONS_MERGED_EVENT, { signature: group.signature, keep: keep.rec.id });
  return { merged: group.items.length - 1, keep: keep.rec.id };
}
