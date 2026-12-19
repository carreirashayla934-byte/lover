// js/system/app-engine.js —— 对方 llm-prompt-assembler 口径的统一 App 生成入口
// 各 App 引擎（shopping/reading/diary-entry/checkphone/moments/dwelling/notewall/xiaohongshu）
// 都走 assemblePromptPayload：清洗器 + 短期时间轴 + 核心/长期记忆 + 宏引擎 + 世界书 + 正则分派。
import { cleanText } from './base.js?v=20261220033714';
import { buildTimelineContext } from './timeline.js?v=20261220033714';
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
export async function generateForApp({ system = '', userText = '', chatId = '', expect = 'json' } = {}) {
  const payload = await buildAppPayload({ system, userText, chatId });
  let raw = '';
  try {
    const { completeChat, chatReady, getConfig } = await import('../api.js?v=20261220033714');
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
