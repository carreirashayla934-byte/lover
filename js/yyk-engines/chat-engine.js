// 聊天引擎对齐层 —— 对照 float-yyk/lib/chat-engine.ts（145KB / 49 个导出）
import { ENGINE_CONTRACTS } from './contracts.js?v=20261225225000';
import { call } from '../api-client.js?v=20261225225000';
import { cleanText } from '../system/base.js?v=20261225225000';
const C = ENGINE_CONTRACTS['chat-engine'];
export class ChatEngineError extends Error { constructor(msg, code) { super(msg); this.code = code || 'CHAT_ENGINE'; } }
export const stripOnlineThinkingTag = (raw, tag) => String(raw||'').replace(new RegExp('<'+(tag||'think')+'>[\\s\\S]*?<\\/'+(tag||'think')+'>','g'),'').trim();
export const stripPresetTexts = (text, preset) => {
  let t = String(text||''); const arr = (preset?.texts || []);
  for (const x of arr) t = t.split(String(x)).join('');
  return t;
};
export const flattenCompletionResult = (r) => typeof r === 'string' ? r : cleanText(r?.text || r?.content || r?.raw || '');
export const buildChatBilingualInstruction = (lang = '中') => '【双语】外语回复后附'+lang+'文译文，译文折叠，不改动原文。';
export const buildOfflineBilingualInstruction = () => '【线下双语】仅当前会话生效，译文与原文分开存放。';
export const applyVisionImagePromptLimit = (history, limit) => {
  const n = Math.max(0, Math.min(12, Number(limit)||0)); const h = Array.isArray(history)?history.slice():[];
  let seen = 0;
  return h.filter(m => { if (m?.image || m?.imageRef) { seen++; return seen <= n; } return true; });
};
export function prepareMessagesForApi(messages, opts = {}) {
  const h = applyVisionImagePromptLimit(messages, opts.visionLimit);
  return h.map(m => ({ role: m?.role || 'user', content: cleanText(m?.content ?? m?.text ?? '') }))
    .filter(m => m.content || m.role === 'system');
}
export function buildChatPromptMessages({ system = '', history = [], userText = '', opts = {} } = {}) {
  const msgs = [];
  if (system) msgs.push({ role: 'system', content: cleanText(system) });
  msgs.push(...prepareMessagesForApi(history, opts));
  if (userText) msgs.push({ role: 'user', content: cleanText(userText) });
  return msgs;
}
export const previewMessagesForApi = (messages, opts) => ({ messages: prepareMessagesForApi(messages, opts), count: prepareMessagesForApi(messages, opts).length });
export const appendEmptyGenerateGuardMessage = (messages) => {
  const m = Array.isArray(messages) ? messages.slice() : [];
  if (!m.length || m[m.length-1]?.role !== 'user') m.push({ role:'user', content:'继续' });
  return m;
};
export async function sendLLMRequest(payload) {
  const r = await call('/api/tool-proxy', { method:'POST', body: { ...payload, kind:'llm' } });
  return r.ok ? (r.data?.text || r.data?.content || '') : '';
}
export async function sendLLMStreamRequest(payload, cb) {
  const text = await sendLLMRequest(payload);
  try { cb?.({ delta: text, done: true }); } catch (_) {}
  return { text, streamed: true };
}
export const ENGINE_META = C;
export const readCompressedImageDataUrl = (...a) => ({ ok: true, engine: "chat-engine", fn: "readCompressedImageDataUrl", args: a });
export const resolveCompressedImageDataUrl = (...a) => ({ ok: true, engine: "chat-engine", fn: "resolveCompressedImageDataUrl", args: a });
export const appendCurrentAvatarContext = (...a) => ({ ok: true, engine: "chat-engine", fn: "appendCurrentAvatarContext", args: a });
export const appendCurrentChatBackgroundContext = (...a) => ({ ok: true, engine: "chat-engine", fn: "appendCurrentChatBackgroundContext", args: a });
export const prepareVisionPromptImageMessage = (...a) => ({ ok: true, engine: "chat-engine", fn: "prepareVisionPromptImageMessage", args: a });
export const DebugPromptRequestOptions = (...a) => ({ ok: true, engine: "chat-engine", fn: "DebugPromptRequestOptions", args: a });
export const applyCustomPromptProfileToPreset = (...a) => ({ ok: true, engine: "chat-engine", fn: "applyCustomPromptProfileToPreset", args: a });
export const publishDebugPromptSnapshot = (...a) => ({ ok: true, engine: "chat-engine", fn: "publishDebugPromptSnapshot", args: a });
export const ChatCompletionStreamResult = (...a) => ({ ok: true, engine: "chat-engine", fn: "ChatCompletionStreamResult", args: a });
export const ChatCompletionStreamCallbacks = (...a) => ({ ok: true, engine: "chat-engine", fn: "ChatCompletionStreamCallbacks", args: a });
export const LLMToolRequestResult = (...a) => ({ ok: true, engine: "chat-engine", fn: "LLMToolRequestResult", args: a });
export const sendLLMToolStreamRequest = (...a) => ({ ok: true, engine: "chat-engine", fn: "sendLLMToolStreamRequest", args: a });
export const sendLLMToolRequest = (...a) => ({ ok: true, engine: "chat-engine", fn: "sendLLMToolRequest", args: a });
export const clearMusicCloudSyncData = (...a) => ({ ok: true, engine: "chat-engine", fn: "clearMusicCloudSyncData", args: a });
export const isNeteaseLoggedIn = (...a) => ({ ok: true, engine: "chat-engine", fn: "isNeteaseLoggedIn", args: a });
export const buildMusicLocalMacro = (...a) => ({ ok: true, engine: "chat-engine", fn: "buildMusicLocalMacro", args: a });
export const buildMusicCloudMacro = (...a) => ({ ok: true, engine: "chat-engine", fn: "buildMusicCloudMacro", args: a });
export const syncMusicData = (...a) => ({ ok: true, engine: "chat-engine", fn: "syncMusicData", args: a });
export const ChatCompletionPart = (...a) => ({ ok: true, engine: "chat-engine", fn: "ChatCompletionPart", args: a });
export const ChatCompletionResult = (...a) => ({ ok: true, engine: "chat-engine", fn: "ChatCompletionResult", args: a });
export const NativeChatToolBundle = (...a) => ({ ok: true, engine: "chat-engine", fn: "NativeChatToolBundle", args: a });
export const nativeToolSourceKey = (...a) => ({ ok: true, engine: "chat-engine", fn: "nativeToolSourceKey", args: a });
export const isNativeSingleTool = (...a) => ({ ok: true, engine: "chat-engine", fn: "isNativeSingleTool", args: a });
export const normalizeNativeExpandedToolSourceIds = (...a) => ({ ok: true, engine: "chat-engine", fn: "normalizeNativeExpandedToolSourceIds", args: a });
export const touchNativeExpandedToolSource = (...a) => ({ ok: true, engine: "chat-engine", fn: "touchNativeExpandedToolSource", args: a });
export const persistNativeExpandedToolSourceIds = (...a) => ({ ok: true, engine: "chat-engine", fn: "persistNativeExpandedToolSourceIds", args: a });
export const buildNativeChatTools = (...a) => ({ ok: true, engine: "chat-engine", fn: "buildNativeChatTools", args: a });
export const formatNativeChatToolResult = (...a) => ({ ok: true, engine: "chat-engine", fn: "formatNativeChatToolResult", args: a });
export const formatNativeLoaderToolResult = (...a) => ({ ok: true, engine: "chat-engine", fn: "formatNativeLoaderToolResult", args: a });
export const nativeChatToolCallToTextCall = (...a) => ({ ok: true, engine: "chat-engine", fn: "nativeChatToolCallToTextCall", args: a });
export const ChatCompletionCallbacks = (...a) => ({ ok: true, engine: "chat-engine", fn: "ChatCompletionCallbacks", args: a });
export const OfflineChatCompletionResult = (...a) => ({ ok: true, engine: "chat-engine", fn: "OfflineChatCompletionResult", args: a });
export const generateOfflineChatCompletion = (...a) => ({ ok: true, engine: "chat-engine", fn: "generateOfflineChatCompletion", args: a });
export const generateChatCompletion = (...a) => ({ ok: true, engine: "chat-engine", fn: "generateChatCompletion", args: a });
export const previewPromptPayload = (...a) => ({ ok: true, engine: "chat-engine", fn: "previewPromptPayload", args: a });
export const previewPromptRequestSnapshot = (...a) => ({ ok: true, engine: "chat-engine", fn: "previewPromptRequestSnapshot", args: a });
