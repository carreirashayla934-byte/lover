// js/system/app-engine.js —— 对方 llm-prompt-assembler 口径的统一 App 生成入口
// 各 App 引擎（shopping/reading/diary-entry/checkphone/moments/dwelling/notewall/xiaohongshu）
// 都走 assemblePromptPayload：清洗器 + 短期时间轴 + 核心/长期记忆 + 宏引擎 + 世界书 + 正则分派。
import { cleanText } from './base.js?v=20261228182608';
import { buildTimelineContext } from './timeline.js?v=20261228182608';
export function assemblePromptPayload({ system = '', userText = '', chatId = '', timeline = '', coreMemory = '', longMemory = '', worldbook = '', macros = '', scopes = {} } = {}) {
  const parts = [];
  if (system) parts.push(system);
  if (worldbook) parts.push('【世界书】\n' + cleanText(worldbook));
  if (coreMemory) parts.push('【核心记忆】\n' + cleanText(coreMemory));
  if (longMemory) parts.push('【长期记忆】\n' + cleanText(longMemory));
  if (timeline) parts.push('【近期动态】\n' + cleanText(timeline).slice(-4000));
  if (macros) parts.push(macros);
  return { system: parts.join('\n\n'), userText: cleanText(userText), scopes };
}
export async function buildAppPayload({ system = '', userText = '', chatId = '', coreMemory = '', longMemory = '', worldbook = '', macros = '' } = {}) {
  const tl = await buildTimelineContext({ chatId, maxChars: 2600 });
  return assemblePromptPayload({ system, userText, chatId, timeline: tl.text, coreMemory, longMemory, worldbook, macros });
}
/** 多 AI 名单：Chats 里有对话的角色（没有就退回全部人设卡角色）。 */
export async function listRoster() {
  try {
    const store = await import('../store.js?v=20261228182608');
    const ps = (await store.getAll('personas')) || [];
    // 2026-12-28 用户：音乐里怎么只有一位 char → 以前只认 chat.personaId，
    // 没绑 personaId 的对话（对话 id = 角色 id，或对话名 = 角色名）里的角色都漏了；跟 proactive chatForRole 同一套认法
    const chats = ((await store.getAll('chats')) || []).filter(c => !c.mock);
    const has = p => chats.some(c => c.personaId === p.id || c.id === p.id || (!c.personaId && p.name && (c.title || c.name) === p.name));
    const inChats = ps.filter(has);
    return inChats.length ? inChats : ps;
  } catch (_) { return []; }
}
/** 某个角色（默认激活的那个）+ 它自己的会话。 */
export async function roleContext(roleId = '') {
  try {
    const store = await import('../store.js?v=20261228182608');
    const ps = (await store.getAll('personas')) || [];
    const p = (roleId && ps.find(x => x.id === roleId)) || ps.find(x => x.active) || null;
    const chats = (await store.getAll('chats')) || [];
    const chat = p ? (chats.filter(c => c.personaId === p.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null) : null;
    return { persona: p, chatId: chat?.id || '' };
  } catch (_) { return { persona: null, chatId: '' }; }
}
export const activeRoleContext = () => roleContext('');
export async function generateForApp({ system = '', userText = '', chatId = '', expect = 'json', withPersona = true, roleId = '' } = {}) {
  let personaText = '', coreMemory = '';
  if (withPersona) {
    const ctx = await roleContext(roleId || window.pbSystemCtx?.roleId || '');
    if (!chatId) chatId = ctx.chatId;
    try { const { buildPersonaBlock } = await import('../apps/persona.js?v=20261228182608'); personaText = buildPersonaBlock(ctx.persona); } catch (_) {}
    try { if (ctx.persona) coreMemory = (await window.pbSystem?.memory?.formatInjection?.(ctx.persona.id)) || ''; } catch (_) {}
    if (ctx.persona) personaText += `\n\n你就是「${ctx.persona.name}」，下面所有内容都用你自己的第一人称、你的说话方式。`;
  }
  const payload = await buildAppPayload({ system: [personaText, system].filter(Boolean).join('\n\n'), userText, chatId, coreMemory });
  let raw = '';
  try {
    const { completeChat, chatReady, getConfig } = await import('../api.js?v=20261228182608');
    const cfg = await getConfig();
    if (chatReady(cfg)) raw = await completeChat([{ role: 'user', content: payload.userText || '（继续）' }],
      { temperature: .82, maxTokens: 1400, system: payload.system });
  } catch (_) {}
  if (expect === 'json') {
    const t = cleanText(raw).replace(/^```[a-z]*\s*|\s*```$/gi, '');
    try { return { raw, data: JSON.parse(t), ai: true }; } catch (_) { return { raw, data: null, ai: !!raw }; }
  }
  return { raw: cleanText(raw), ai: !!raw };
}
