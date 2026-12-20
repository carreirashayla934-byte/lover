// 桌宠 / 吉祥物（对照 mascot-state / mascot-engine / mascot-events / mascot-float / mascot-prompts / mascot-tools）
import { uid, now, put, all, kvGet, kvSet, cleanText, emit } from './base.js?v=20261220155000';
export const MASCOT_TRANSITION_MS = 320;
const listeners = new Set();
let _state = 'idle', _panelOpen = false, _widgetRect = null;
export const getMascotState = () => _state;
export const isMascotPanelOpen = () => _panelOpen;
export const getMascotWidgetRect = () => _widgetRect;
function notify() { listeners.forEach(f => { try { f(); } catch (_) {} }); emit('yyk-mascot', { state:_state, panel:_panelOpen }); }
export function activateMascot(rect) { _widgetRect = rect || null; _state = 'active'; notify(); return _state; }
export function deactivateMascot() { _state = 'idle'; _panelOpen = false; notify(); return _state; }
export function toggleMascotPanel() { _panelOpen = !_panelOpen; _state = _panelOpen ? 'chat' : 'active'; notify(); return _panelOpen; }
export function closeMascotPanel() { _panelOpen = false; notify(); return false; }
export const subscribeMascot = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const MASCOT_TOOLS = ['get_time','get_state','get_recent_memory','play_sound'];
export function buildMascotPrompt({ charName='', stateText='' }={}) {
  return '【桌宠】你是'+charName+'身边的小家伙。只说一句短话，不写旁白、不解释系统。'+(stateText?'\n当前状态：'+cleanText(stateText):'');
}
/** mascotChatWithTools 的本地等价：工具调用 → 一句回应 → 事件落库。 */
export async function mascotChatWithTools(text, { charName='', stateText='' }={}) {
  const tool = /时间|几点/.test(text) ? 'get_time' : /状态|心情/.test(text) ? 'get_state' : /记得|以前/.test(text) ? 'get_recent_memory' : '';
  const t = cleanText(text).slice(0,80);
  let reply = '我在呢。';
  if (tool === 'get_time') reply = '现在是 ' + new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}) + '。';
  else if (tool === 'get_state') reply = '我把状态记着呢，别急。';
  else if (tool === 'get_recent_memory') reply = '上次那句话我还留着。';
  const ev = { id: uid('me'), kind:'chat', tool, text:t, reply, createdAt: now() };
  await put('mascotEvents', ev); emit('yyk-mascot-event', ev);
  return { reply, tool, prompt: buildMascotPrompt({ charName, stateText }), event: ev };
}
export const listMascotEvents = async () => ((await all('mascotEvents'))||[]).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
