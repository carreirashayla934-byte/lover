// 好友申请引擎（对照 float-yyk/lib/friend-request-engine.ts + friend-request-storage.ts）
import { uid, now, put, all, del, cleanText, kvGet, kvSet, emit } from './base.js?v=20261220043800';
export const PENDING_REPLY_PREFIX = 'pending_friend_reply_';
const PREFIX = PENDING_REPLY_PREFIX;
/** 删好友反应：角色发来一段碎碎念，落成待回复条目。 */
export async function triggerDeleteFriendReaction(characterId) {
  const rec = { id: uid('fr'), kind: 'deleted', characterId, text: '列表里忽然空了一格。',
    status: 'pending', createdAt: now() };
  await put('friendRequests', rec);
  emit('yyk-friend-request', rec); return rec;
}
/** 拒绝申请反应。 */
export async function triggerRejectReaction(characterId) {
  const rec = { id: uid('fr'), kind: 'rejected', characterId, text: '那就算了，我记性不好。',
    status: 'pending', createdAt: now() };
  await put('friendRequests', rec);
  emit('yyk-friend-request', rec); return rec;
}
/** 接受申请：建人设 + 会话，并把 pending 条目标记 accepted。 */
export async function handleAcceptFriendRequest(characterId, opts = {}) {
  const name = opts.name || '新联系人';
  let p = ((await all('personas')) || []).find(x => x.id === characterId);
  if (!p) { p = { id: characterId || uid('p'), name, avatar: '', active: true, createdAt: now(), updatedAt: now() };
    await put('personas', p); }
  const cs = (await all('chats')) || [];
  let chat = cs.find(c => c.personaId === p.id);
  if (!chat) { chat = { id: uid('c'), title: p.name, preview: '开始新的对话', avatar: '', personaId: p.id,
    createdAt: now(), updatedAt: now(), pinned: 0, unread: 0, order: cs.length + 1 };
    await put('chats', chat); }
  const pend = ((await all('friendRequests')) || []).filter(x => x.status === 'pending');
  for (const x of pend) await put('friendRequests', { ...x, status: 'accepted', acceptedAt: now() });
  emit('yyk-friend-accepted', { persona: p, chat });
  return { ok: true, persona: p, chat, accepted: pend.length };
}
export const listRequests = async () => ((await all('friendRequests')) || []).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
export const pendingCount = async () => ((await listRequests()).filter(x => x.status === 'pending')).length;
export const makePendingId = (id) => PREFIX + id;
