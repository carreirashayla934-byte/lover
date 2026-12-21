// 一起听（对照 listen-together.ts + music-sharing-protocol + music-listening-* + listening-*）
import { uid, now, put, all, del, cleanText, emit } from './base.js?v=20261222071500';
export const CHARACTER_LISTENING_INVITE_PROTOCOL = '<listeningInvite>邀请你一起听</listeningInvite>';
let _room = null; const subs = new Set();
export const subscribeListeningRoom = (fn) => { subs.add(fn); return () => subs.delete(fn); };
export const getListeningRoom = () => _room;
function notify() { subs.forEach(f=>{try{f();}catch(_){}}); emit('yyk-listening-room', _room); }
export function settleListeningTime() { return { startedAt: now(), tick: 0, label: new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) }; }
export function reconcileListeningMembers(room) { if(!room) return []; return (room.members||[]).filter(m=>m.status!=='退出'); }
export function inviteListeningRoom(sessionId, characterId) {
  _room = { id: uid('lr'), sessionId, characterId, kind:'solo', members:[
    { id:'user', name:'我', status:'在听' }, { id:characterId, name:'角色', status:'待回应' }],
    song: '夜航', ...settleListeningTime(), createdAt: now() };
  notify(); return _room;
}
export function inviteGroupListeningRoom(sessionId, initiatorId) {
  _room = { id: uid('lr'), sessionId, kind:'group', initiatorId,
    members:[{ id:initiatorId||'user', name:'我', status:'在听' }], song:'合奏', ...settleListeningTime(), createdAt: now() };
  notify(); return _room;
}
export function respondGroupListeningMember(roomId, sessionId, characterId, action, batchId) {
  if (!_room || _room.id !== roomId) return { ok:false, error:'房间不存在' };
  const m = (_room.members||[]).find(x=>x.id===characterId);
  if (m) m.status = action === '退出' ? '退出' : (action === '拒绝' ? '拒绝' : '在听');
  else _room.members.push({ id:characterId, name:'角色', status: action==='拒绝'?'拒绝':'在听' });
  _room.batchId = batchId || ''; notify(); return { ok:true, room:_room, action };
}
export function joinGroupListeningAsUser(sessionId) { return inviteGroupListeningRoom(sessionId, 'user'); }
export function leaveListeningRoom(sessionId) { const r=_room; _room=null; notify(); return { ok:true, left:r }; }
export function recordListeningGlow(roomId) { const e={ id:uid('lg'), roomId, at:now() }; emit('yyk-listening-glow', e); return e; }
export function listeningRoomPrompt(characterId, sessionId) {
  return '【一起听】你们在同一首歌里。只写一句 20 字内、第一人称的感触，不要旁白，不要解释协议。';
}
export const groupListeningRoomPrompt = (sessionId, characterIds=[]) =>
  '【群聊一起听】在场：'+characterIds.join('、')+'。每人最多一句，不发言的不写。';
/** applyListeningRoomReply：剥离邀请/回应协议标签，只留可显示文本。 */
export function applyListeningRoomReply(text, sessionId, actorId, batchId) {
  let t = cleanText(text).replace(/<listeningInvite>[\s\S]*?<\/listeningInvite>/g, '')
    .replace(/\[listening[^\]]*\]/g, '').trim();
  if (_room) _room.lastReply = t.slice(0,80);
  recordListeningGlow(_room?.id || '');
  return t;
}
export async function respondToListeningInvitation(id, sessionId, accept) {
  const rec = { id: uid('li'), roomId:id, sessionId, accepted:!!accept, createdAt: now() };
  await put('listeningRooms', rec);
  if (_room && _room.id===id) _room.members = reconcileListeningMembers(_room);
  emit('yyk-listening-invitation', rec); return rec;
}
export const listListeningRooms = async () => ((await all('listeningRooms'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
