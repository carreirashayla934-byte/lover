// 好友申请引擎（对照 float-yyk/lib/friend-request-engine.ts + friend-request-storage.ts）
import { uid, now, put, all, del, cleanText, kvGet, kvSet, emit } from './base.js?v=20261221125000';
export const PENDING_REPLY_PREFIX = 'pending_friend_reply_';
const PREFIX = PENDING_REPLY_PREFIX;
/** 删好友反应（多 AI）：被删的那个角色过一会儿发来好友申请，验证消息按 TA 的人设写；没 API 就不发。 */
export async function triggerDeleteFriendReaction(characterId) {
  if (!characterId) return { skipped: 'no-role' };
  const p = ((await all('personas')) || []).find(x => x.id === characterId);
  if (!p) return { skipped: 'no-role' };
  let text = '';
  try {
    const { generateForApp } = await import('./app-engine.js?v=20261221125000');
    text = cleanText((await generateForApp({ roleId: characterId, expect: 'text', userText: '写验证消息',
      system: `【好友申请】你是「${p.name}」，刚发现她把你从聊天列表里删了。用你的口吻写一句好友申请的验证消息（25 字内），只输出这句话。` })).raw || '').replace(/^["「“]|["」”]$/g, '').slice(0, 60);
  } catch (_) {}
  if (!text) return { skipped: 'no-api' };
  const rec = { id: uid('fr'), kind: 'deleted', characterId, name: p.name || '', text, status: 'pending', createdAt: now() };
  await put('friendRequests', rec);
  emit('yyk-friend-request', rec); return rec;
}
/** 拒绝：只标记，不再自动生成第二条。 */
export async function rejectFriendRequest(id) {
  const r = ((await all('friendRequests')) || []).find(x => x.id === id);
  if (r) await put('friendRequests', { ...r, status: 'rejected', rejectedAt: now() });
  return { ok: !!r };
}
export const triggerRejectReaction = (characterId) => triggerDeleteFriendReaction(characterId);
/** 通过：把这个角色的对话加回 Chats（人设卡还在，不改激活状态）。 */
export async function handleAcceptFriendRequest(characterId, opts = {}) {
  const p = ((await all('personas')) || []).find(x => x.id === characterId);
  if (!p) return { ok: false };
  const cs = (await all('chats')) || [];
  let chat = cs.find(c => c.personaId === p.id);
  if (!chat) { chat = { id: uid('c'), title: p.name, preview: opts.text || '我们重新是好友了', avatar: p.avatar || '', personaId: p.id,
    createdAt: now(), updatedAt: now(), pinned: 0, unread: 1, order: cs.length + 1 };
    await put('chats', chat); }
  const pend = ((await all('friendRequests')) || []).filter(x => x.status === 'pending' && x.characterId === characterId);
  for (const x of pend) await put('friendRequests', { ...x, status: 'accepted', acceptedAt: now() });
  emit('yyk-friend-accepted', { persona: p, chat });
  return { ok: true, persona: p, chat, accepted: pend.length };
}
export const listRequests = async () => ((await all('friendRequests')) || []).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
export const pendingCount = async () => ((await listRequests()).filter(x => x.status === 'pending')).length;
export const makePendingId = (id) => PREFIX + id;
