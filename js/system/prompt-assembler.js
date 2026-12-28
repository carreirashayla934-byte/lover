// js/system/prompt-assembler.js —— 对方「提示词组装」
// 清洗器 / 短期记忆组装 / 宏引擎 / 线下提示词构建器。
import { cleanText, kvGet, kvSet, emit } from './base.js?v=20261228182608';

/** 全量宏集：对方提示词组装器的占位符都认，未知宏原样保留（便于自定义契约）。 */
export const MACROS = [
  ['state', '状态链快照'], ['stateSnapshot', '状态快照（同 {{state}}）'], ['stateValues', '状态数值串'],
  ['char', '角色名'], ['charName', '角色名（别名）'], ['user', '我的称呼'], ['userName', '我的称呼（别名）'],
  ['timeContext', '时间语境'], ['statusPanel', '状态栏内容'], ['内心', '内心独白'],
  ['innerMonologue', '内心独白（别名）'], ['monologue', '内心独白（别名）'], ['emotion', '当前情绪'], ['desireTier', '性欲档位'],
  ['statusRegionSection', '状态区章节'], ['statusRegionComposition', '输出构成行'], ['statusRegionExampleLine', '完整示例行'],
  ['shortTermMemory', '短期记忆'], ['worldbook', '世界书'], ['worldBefore', '世界书前置'], ['worldAfter', '世界书后置'],
  ['persona', '人设描述'], ['coreMemory', '核心记忆注入'], ['memoryInjection', '记忆注入（别名）'],
  ['offlinePrompt', '线下提示词'], ['sessionId', '会话 id'], ['roleId', '角色 id'],
];
export function resolveMacros(text, ctx = {}) {
  const c = ctx || {};
  const pick = (...keys) => { for (const k of keys) { const v = c[k]; if (v !== undefined && v !== null && v !== '') return v; } return ''; };
  const map = {
    '{{state}}': pick('state', 'stateSnapshot'), '{{stateSnapshot}}': pick('state', 'stateSnapshot'),
    '{{stateValues}}': pick('stateValues', 'state', 'stateSnapshot'),
    '{{char}}': pick('charName', 'char', 'personaName'), '{{charName}}': pick('charName', 'char', 'personaName'),
    '{{user}}': pick('userName', 'user') || '我', '{{userName}}': pick('userName', 'user') || '我',
    '{{timeContext}}': pick('timeContext'), '{{statusPanel}}': pick('statusPanel', 'previewRaw'),
    '{{内心}}': pick('innerMonologue', 'monologue'), '{{innerMonologue}}': pick('innerMonologue', 'monologue'),
    '{{monologue}}': pick('innerMonologue', 'monologue'), '{{emotion}}': pick('emotion', 'currentEmotion'),
    '{{desireTier}}': pick('desireTier'),
    '{{statusRegionSection}}': pick('regionSection', 'region'),
    '{{statusRegionComposition}}': pick('composition'), '{{statusRegionExampleLine}}': pick('exampleLine'),
    '{{shortTermMemory}}': pick('shortTermMemory', 'shortTerm'),
    '{{worldbook}}': pick('worldbook'), '{{worldBefore}}': pick('worldBefore'), '{{worldAfter}}': pick('worldAfter'),
    '{{persona}}': pick('persona'), '{{coreMemory}}': pick('coreMemory', 'memoryInjection'),
    '{{memoryInjection}}': pick('coreMemory', 'memoryInjection'),
    '{{offlinePrompt}}': pick('offlinePrompt', 'offline'),
    '{{sessionId}}': pick('sessionId'), '{{roleId}}': pick('roleId'),
  };
  let out = String(text || '');
  for (const [k, v] of Object.entries(map)) out = out.split(k).join(String(v == null ? '' : v));
  return out;
}

/** 短期记忆组装：按角色取最近 N 条，折成一段带说话人标记的文本。 */
export function assembleShortTerm(messages = [], { limit = 12, charName = 'TA' } = {}) {
  return messages.slice(-limit).map(m => {
    const who = m.role === 'user' ? '我' : charName;
    return `${who}: ${cleanText(m.content || '')}`;
  }).filter(x => !/:\s*$/.test(x)).join('\n');
}

/** 清洗器（对方口径）：去代码块、压多余空白、去空标签对；
 *  刻意不做全角归一，避免把中文提示词里的【】／：改坏。 */
export function cleaner(raw, { keepInnerTags = false } = {}) {
  let t = String(raw || '').replace(/```[a-z]*\s*([\s\S]*?)```/gi, '$1').replace(/\r/g, '');
  if (!keepInnerTags) t = t.replace(/\[状态栏\][\s\S]*?\[\/状态栏\]/g, '').replace(/\[内心\][\s\S]*?\[\/内心\]/g, '');
  return t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** 线下提示词构建器：线下模式独立成节，不污染线上短句口语约束。 */
export function buildOfflinePrompt({ charName = '', scene = '', offlineNotes = '' } = {}) {
  return [
    '【线下模式】', `此刻 ${charName} 与我不在聊天框里，而是一起${scene || '待在同一个空间'}。`,
    '要写动作、神态、语气和身边的细节（放在（）里），让人有画面感；不写旁白式心理分析、不替我说话或做动作、不写「用户」。',
    offlineNotes ? `现场备注：${offlineNotes}` : '',
  ].filter(Boolean).join('\n');
}

/** 总装（对方口径）：清洗器 → 短期记忆组装 → 按序拼节 → 宏引擎全量解析。
 *  不再是「只产出快照挂全局」，chat 请求链路直接取它的结果。 */
export function assemble({ base = '', preset = '', persona = '', worldBefore = '', worldAfter = '',
  shortTerm = '', region = '', offline = '', macros = {}, messages = [], keepInnerTags = false,
  charName = '', shortTermLimit = 12 } = {}) {
  const clean = t => cleaner(t, { keepInnerTags });
  const st = shortTerm || (messages.length ? assembleShortTerm(messages, { limit: shortTermLimit, charName }) : '');
  const parts = [base, preset, persona, clean(worldBefore), region, offline, st, clean(worldAfter)].filter(Boolean);
  const text = parts.join('\n\n');
  const out = resolveMacros(text, { ...macros, charName: macros.charName || charName });
  emit('sys-prompt-assembled', { length: out.length, sections: parts.length, shortTerm: !!st });
  return out;
}

/** 把组装器挂到全局供现有链路自愿调用（不覆盖任何现有全局）。 */
export function expose() {
  window.pbPromptAssembler = { resolveMacros, assembleShortTerm, cleaner, buildOfflinePrompt, assemble, MACROS };
}
