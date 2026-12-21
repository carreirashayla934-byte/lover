// 语音/视频/群通话屏（对照 voice-call-screen / video-call-screen / group-call-screen / call-vibration / call-volume-control）
// 关键：通话屏复用同一套 stateValues + innerMonologue，挂断后落一条 [内心]。
import { uid, now, put, all, kvGet, kvSet, cleanText, emit } from './base.js?v=20261221234000';
export const CALL_TYPES = ['voice','video','group'];
export const CALL_VIBRATION_PATTERNS = { incoming:[80,60,80], connected:[30], ended:[40] };
let _active = null;
export function startCall({ type='voice', roleId='', sessionId='', characters=[], initiator='user', initiatorName='我' } = {}) {
  if (!CALL_TYPES.includes(type)) return { ok:false, error:'未知通话类型' };
  const rec = { id: uid('call'), type, roleId, sessionId, characters, initiator, initiatorName,
    startedAt: now(), status:'connected', volume: 0.8, muted:false, createdAt: now() };
  _active = rec;
  emit('yyk-call-start', rec); return { ok:true, call:rec };
}
export const activeCall = () => _active;
export function setCallVolume(v) { if (_active) _active.volume = Math.max(0, Math.min(1, Number(v)||0)); return _active; }
export function toggleCallMute() { if (_active) _active.muted = !_active.muted; return _active; }
/** 提示词：通话屏把当前状态链 + 独白作为可见上下文（不另起一套）。 */
export function buildCallStatePrompt({ stateText='', innerMonologue='' } = {}) {
  return ['【通话中·状态复用】', stateText ? '状态值：'+cleanText(stateText) : '',
    innerMonologue ? '内心独白：'+cleanText(innerMonologue) : '',
    '通话期间保持第一人称，不写旁白，不解释数值。'].filter(Boolean).join('\n');
}
/** 挂断：写 callSessions，并把独白折成一句第一人称 [内心] 进心声流。 */
export async function endCall({ innerMonologue='', stateText='', durationSec=0 } = {}) {
  const c = _active; if (!c) return { ok:false, error:'无进行中通话' };
  const rec = { ...c, status:'ended', endedAt: now(), durationSec,
    stateText: cleanText(stateText), innerMonologue: cleanText(innerMonologue) };
  await put('callSessions', rec);
  const thought = cleanText(innerMonologue).slice(0,80) || '挂断之后，房间忽然安静了。';
  try { const bridge = await import('../app-thought-bridge.js?v=20261221234000');
    await bridge.pbAddThought?.({ text: '[内心] ' + thought, source: 'call', roleId: c.roleId }); } catch (_) {}
  try { await put('mascotEvents', { id: uid('me'), kind:'callEnd', text: thought, createdAt: now() }); } catch (_) {}
  _active = null;
  emit('yyk-call-end', rec); return { ok:true, session:rec, thought };
}
export const listCallSessions = async () => ((await all('callSessions'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
