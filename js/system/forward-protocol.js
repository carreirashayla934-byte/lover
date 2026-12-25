// js/system/forward-protocol.js —— 对方 chat-forward-protocol / types / native 口径
// 可见载荷才复制；钱包/来源消息ID/变更句柄不进卡片；compose 不能发朋友圈，history 可以。
import { uid, now, put, all, emit, cleanText } from './base.js?v=20261226024500';
export const CHAT_FORWARD_PROTOCOL = [
  '<chatForwarding>',
  '聊天记录转发是可选表达方式，按性格与话题自行决定，不必每轮使用。可用「查看可转发聊天记录」取得会话及消息ID，再用「转发聊天记录」mode=history 选择记录，不能编造ID或读取自己未参与的会话。也可用 mode=compose 呈现自己与NPC的聊天片段，entries只填speaker和text，至少包含你自己的发言，不代替用户编造发言。history可设destination=moments，将真实记录截图发朋友圈，caption为可选附言。截图自动以你为右侧，原话和说话人不变，不要自行改写或颠倒消息。群聊文字动作使用[角色名执行动作:转发聊天记录({...})]。是否转发及NPC内容由你决定，只说"转发了"不会产生卡片。',
  '</chatForwarding>',
].join('\n');
export const CHAT_FORWARD_TOOL_DEFINITIONS = [
  { name: '查看可转发聊天记录', description: '不传sourceSessionId时列出可访问的真实会话；传入后读取最近20条可转发消息ID和正文摘要。',
    parameterSchema: JSON.stringify({ type: 'object', properties: { sourceSessionId: { type: 'string' }, beforeMessageId: { type: 'string' } }, additionalProperties: false }) },
  { name: '转发聊天记录', description: '默认向当前对话发送卡片；history可设destination=moments发布本人视角的真实聊天长图；compose按人设呈现片段，不能编造用户发言。',
    parameterSchema: JSON.stringify({ type: 'object', properties: {
      destination: { type: 'string', enum: ['chat','moments'] }, caption: { type: 'string', maxLength: 2000 },
      mode: { type: 'string', enum: ['history','compose'] }, sourceSessionId: { type: 'string' },
      messageIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 50 },
      title: { type: 'string', maxLength: 80 },
      entries: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'object', properties: { speaker: { type: 'string', maxLength: 60 }, text: { type: 'string', maxLength: 2000 } }, required: ['speaker','text'] } },
    }, required: ['mode'], additionalProperties: false }) },
];
export function refreshChatForwardProtocol(messages = []) {
  for (const m of messages) if (typeof m.content === 'string' && m.content.includes('<chatForwarding>'))
    m.content = m.content.replace(/<chatForwarding>[\s\S]*?<\/chatForwarding>/g, CHAT_FORWARD_PROTOCOL);
  return messages;
}
export function captureNativeMessage(m) {
  return { speaker: m.speaker || (m.role === 'user' ? '我' : 'TA'), text: cleanText(m.content || ''), time: m.createdAt || now(), role: m.role };
}
export function nativeMessageFromForward(e) { return { content: e.text, role: e.role, speaker: e.speaker, createdAt: e.time }; }
export const forwardedEntryLayout = (e) => ({ speaker: e.speaker, text: e.text, time: e.time, right: e.role === 'user' });
export function forwardedChatPrompt(record) {
  if (!record) return '';
  return `<chatForwardingCard>\n标题：${record.title || '聊天记录'}\n${(record.entries || []).map(e => `${e.speaker}: ${e.text}`).join('\n')}\n</chatForwardingCard>`;
}
export async function captureForwardedChat({ title = '聊天记录', mode = 'history', sourceSessionId = '', messageIds = [], entries = [], caption = '', destination = 'chat' } = {}) {
  const src = mode === 'history'
    ? (await all('messages') || []).filter(m => messageIds.includes(m.id)).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)).map(captureNativeMessage)
    : entries.map(e => ({ speaker: e.speaker, text: cleanText(e.text), time: now(), role: e.speaker === '我' ? 'user' : 'assistant' }));
  const rec = { id: uid('fwd'), kind: 'forward', title, mode, sourceSessionId, destination, caption, entries: src, createdAt: now() };
  await put('forwardedChats', rec); emit('yyk-forward-captured', rec); return rec;
}
export const listForwardedChats = async () => (await all('forwardedChats') || []).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
export async function sendForwardedChat(id, destination = 'chat') {
  const r = ((await all('forwardedChats')) || []).find(x => x.id === id); if (!r) return null;
  const next = { ...r, destination, createdAt: now() };
  await put('forwardedChats', next); return next;
}
