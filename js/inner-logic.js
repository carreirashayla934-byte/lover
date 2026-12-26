// js/inner-logic.js
// 内心逻辑引擎 —— 模仿 float-yyk 的「内心 / 状态」体系，纯逻辑层，不画任何界面。
// 六层：输出契约 → 解析容错 → 状态链 → 状态区宏 → 内心驱动行为 → 全 App 第一人称心声。
// 由 main.js 调 initInnerLogic() 注册到 window.__pbInner，chat.js 通过全局钩子调用，
// 避免与聊天页形成静态 import 环（单文件打包的占位符解析也更稳）。

import * as store from './store.js?v=20261226135000';
import { completeChatOnce, chatReady, getConfig } from './api.js?v=20261226135000';

const V = '20261226135000';
const KV_REGION = 'innerRegionConfig';      // 会话级状态区配置
const KV_CHAIN = 'innerStateChain';         // 角色级状态链（自定义名数值）
const KV_ARCHIVE = 'innerAppThoughts';      // 全 App 第一人称心声档案
const KV_FOLLOW = 'innerFollowUpConfig';    // 纯焦虑驱动追问配置

// ---------- ① 输出契约层 ----------
// 规则对齐对方内置预设：第一人称、绝不写「用户」、禁止把正文动作抄进心声。
export const INNER_RULE = `【内心心声契约·最高优先级】
- 角色没说出口的心里话必须写成第一人称，用「我」自称；称呼对方一律用「她」或「他」，绝不写「用户」。
- 身份绝不能混：「我」只指角色本人（左侧／灰色气泡的发言者，assistant），「她」或「他」只指用户（右侧／蓝色气泡、自称「我」的那位，user）。绝不能把「我」自己刚说过的台词写成「她说…」「他刚…」，也不能用「我」去复述用户说过的话。
- 心声写动作背后的念头、犹豫、情绪余味，绝对禁止复述或照抄正文里的动作、对话、情节；「我把灯拧暗」「我看着她」这类动作描写不能写进心声。
- 心声要像本人手机里留下的一句碎碎念或短句反应，不要像第三方心理分析报告，不要解释「为什么这体现人物特质」。
- [状态栏] 与 [内心] 只写给渲染层的折叠内容，不属于聊天消息本身，不要被当作台词发出去。`;

export const NATIVE_STATUS_SECTION = [
  '## 状态数值',
  '【逻辑】基于当前状态 {{state}}，根据本轮对话的情绪起伏进行实时增减（范围 0-100）。',
  '【格式】[好感度:X][占有欲:X][焦虑值:X]',
  '【示例】[好感度:85][占有欲:60][焦虑值:45]',
  '',
  '## 内心想法',
  '【逻辑】反映角色在回复前的真实心理活动、潜台词或情绪波动。',
  '【格式】[内心]在此处填写内心的潜台词[/内心]',
].join('\n');

export const NATIVE_STATUS_SECTION_GROUP = [
  '### 状态值与内心',
  '【格式】每个本轮发言角色都必须先输出自己的状态值和内心想法，且必须放在该角色的同一个 [角色名]: 块内。',
  '[角色名]: [好感度:X][占有欲:X][焦虑值:X]',
  '[内心]该角色此刻没有说出口的真实想法[/内心]',
  '消息正文',
  '【规则】不同角色的状态值互不混用；谁发言，就只输出谁自己的状态值和内心；不发言的角色不要输出。',
].join('\n');

export const STATUS_COMPOSITION_NATIVE = '【输出构成】输出格式由四个部分组成：状态数值、内心想法、聊天消息、富媒体动作（可选）。';
export const STATUS_COMPOSITION_OFF = '【输出构成】输出格式由两个部分组成：聊天消息、富媒体动作（可选）。';
export const STATUS_COMPOSITION_CUSTOM = '【输出构成】输出格式由三个部分组成：状态栏、聊天消息、富媒体动作（可选）。';

// ---------- ② 解析容错层 ----------
const RICH_MEDIA_NAMES = new Set(['红包', '转账', '照片', '位置', '表情包', '引用', '语音', '音乐']);

/** 抽 [名称:数值]：全角/半角冒号、钳 0-100、同名取最后一次、排除时间戳与富媒体名。 */
export function parseStateValues(text) {
  const src = String(text || '');
  const re = /\[([^\[\]:：]+)[：:](\d+(?:\.\d+)?)\]/g;
  const map = new Map();
  let m;
  while ((m = re.exec(src)) !== null) {
    const name = String(m[1] || '').trim();
    const value = parseFloat(m[2]);
    if (name && !isNaN(value) && !/^\d+$/.test(name) && !RICH_MEDIA_NAMES.has(name)) {
      map.set(name, Math.max(0, Math.min(100, value)));
    }
  }
  const cleanText = src.replace(re, (full, rawName) => (map.has(String(rawName).trim()) ? '' : full)).trim();
  return { cleanText, stateValues: [...map].map(([name, value]) => ({ name, value })) };
}

/** 本轮没输出的字段继承上一轮；fresh 与合并快照分开留。 */
export function mergeStateValues(previous, current) {
  if (!current || !current.length) return (previous || []).slice();
  const map = new Map((previous || []).map(s => [s.name, s.value]));
  for (const s of current) map.set(s.name, s.value);
  return [...map].map(([name, value]) => ({ name, value }));
}

const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 抽 [标签]...[/标签] 块。兼容 [] ／ 全角 ［］ ／ 中文 【】、标签名两侧空格、
 * 英文 inner 别名、漏写闭合标签（取同一行且 <400 字，避免吞掉聊天正文）。
 */
export function extractTagBlock(text, tag = '内心') {
  const src = String(text || '');
  const name = tag === '内心' ? `(?:${esc(tag)}|inner)` : esc(tag);
  const OPEN = `(?:\\[|\\uff3b|\\u3010)\\s*${name}\\s*(?:\\]|\\uff3d|\\u3011)`;
  const CLOSE = `(?:\\[|\\uff3b|\\u3010)\\s*\\/\\s*${name}\\s*(?:\\]|\\uff3d|\\u3011)`;
  let block = '';
  const closed = new RegExp(`${OPEN}([\\s\\S]*?)${CLOSE}`, 'g');
  let out = src.replace(closed, (_, b) => { if (!block) block = String(b || '').trim(); return ''; });
  if (!block) {
    const openRx = new RegExp(`${OPEN}([^\\n]*)`, 'g');
    out = src.replace(openRx, (full, b) => {
      const body = String(b || '').trim();
      if (block || body.length > 400 || body.length === 0) return full;
      block = body; return '';
    });
  }
  return { text: out.trim(), block };
}

/**
 * 统一解析顺序：状态值 → [状态栏] → [内心] → 双换行拆段 → 富媒体标记。
 * 返回 freshStateValues（本轮真出的）与 stateValues（与历史合并后的完整快照）。
 */
export function parseInnerResponse(raw, previous = []) {
  const src = String(raw || '');
  const a = parseStateValues(src);
  const b = extractTagBlock(a.cleanText, '状态栏');
  const c = extractTagBlock(b.text, '内心');
  const parts = c.text.split(/\n\n+/).map(s => s.trim()).filter(Boolean);
  return {
    parts,
    cleanText: c.text,
    freshStateValues: a.stateValues,
    stateValues: mergeStateValues(previous, a.stateValues),
    statusPanel: b.block,
    innerMonologue: c.block,
  };
}

// ---------- ③ 状态链层 ----------
const allChains = () => store.kvGet(KV_CHAIN, {}) || {};
export function getStateChain(roleId) { return allChains()[roleId] || []; }
export function saveStateChain(roleId, values) {
  const all = allChains(); all[roleId] = values || [];
  store.kvSet(KV_CHAIN, all);
  return values || [];
}
/** {{state}} 的解析值，供下一轮提示词携带完整状态快照。 */
export function buildStatePrompt(roleId) {
  const chain = getStateChain(roleId);
  if (!chain.length) return '（暂无记录，按初次相遇自然反应）';
  return chain.map(s => `${s.name}:${Math.round(s.value)}`).join(' / ');
}
export function injectStateMacros(text, roleId) {
  return String(text || '')
    .replace(/\{\{state\}\}/g, buildStatePrompt(roleId))
    .replace(/\{\{char\}\}/g, '{{char}}')
    .replace(/\{\{user\}\}/g, '{{user}}');
}

// ---------- ④ 状态区宏层 ----------
export const REGION_SECTION_MACRO = '{{statusRegionSection}}';
export const REGION_EXAMPLE_MACRO = '{{statusRegionExampleLine}}';
export const REGION_COMPOSITION_MACRO = '{{statusRegionComposition}}';
export const DEFAULT_REGION = { mode: 'native', contract: '', renderHtml: '', previewRaw: '' };

export function getRegionConfig(sessionId) {
  const all = store.kvGet(KV_REGION, {}) || {};
  const raw = all[sessionId] || {};
  return {
    mode: ['off', 'custom'].includes(raw.mode) ? raw.mode : 'native',
    contract: typeof raw.contract === 'string' ? raw.contract : '',
    renderHtml: typeof raw.renderHtml === 'string' ? raw.renderHtml : '',
    previewRaw: typeof raw.previewRaw === 'string' ? raw.previewRaw : '',
  };
}
export function setRegionConfig(sessionId, patch) {
  const all = store.kvGet(KV_REGION, {}) || {};
  const next = { ...DEFAULT_REGION, ...(all[sessionId] || {}), ...(patch || {}) };
  if (next.mode === 'native' && !next.contract.trim() && !next.renderHtml.trim()) delete all[sessionId];
  else all[sessionId] = next;
  store.kvSet(KV_REGION, all);
  window.dispatchEvent(new CustomEvent('inner-region-updated', { detail: { sessionId, config: next } }));
  return next;
}
export const isCustomRegion = c => c && c.mode === 'custom' && !!c.contract.trim();

export function resolveRegionSection(config, variant = 'single') {
  if (config.mode === 'off') return '';
  if (isCustomRegion(config)) {
    const body = '## 状态栏\n' + config.contract.trim();
    if (variant !== 'group') return body;
    return body + '\n\n【群聊补充】每个本轮发言的角色都要在自己的 [角色名]: 块内、正文之前，按上面的契约各输出一份 [状态栏]...[/状态栏]；不同角色的数据互不混用，不发言的角色不输出。';
  }
  return variant === 'group' ? NATIVE_STATUS_SECTION_GROUP : NATIVE_STATUS_SECTION;
}
export function resolveRegionComposition(config) {
  if (config.mode === 'off') return STATUS_COMPOSITION_OFF;
  return isCustomRegion(config) ? STATUS_COMPOSITION_CUSTOM : STATUS_COMPOSITION_NATIVE;
}
export function resolveRegionExampleLine(config) {
  if (config.mode === 'off') return '如果决定静默，不输出任何内容。';
  if (isCustomRegion(config)) return '如果决定静默，按照以下格式输出：\n[状态栏]（按状态栏契约输出）[/状态栏]';
  return '如果决定静默，按照以下格式输出：\n[好感度:X][占有欲:X][焦虑值:X]\n[内心]你的所有内心想法写在这里。[/内心]';
}
/** 把契约/构成/静默行三块拼进本次请求的 world.after，不动用户世界书数据。 */
export function buildRegionPrompt(sessionId, { variant = 'single' } = {}) {
  const cfg = getRegionConfig(sessionId);
  const sec = resolveRegionSection(cfg, variant);
  return [resolveRegionComposition(cfg), sec, INNER_RULE, resolveRegionExampleLine(cfg)].filter(Boolean).join('\n\n');
}

/**
 * 本次聊天请求要追加的规则。与本项目原有 <状态> 块协议并存但不重复：
 *   native → 只补「内心心声契约」+ 状态链快照（不再重复注入状态数值章节，避免两套协议打架）
 *   off    → 连内心契约一起撤掉，AI 自然不再写心声
 *   custom → 自定义状态栏契约 + 内心契约 + 状态链快照
 */
export function buildChatAppend(sessionId, roleId) {
  const cfg = getRegionConfig(sessionId);
  if (cfg.mode === 'off') return '';
  const snapshot = `【当前状态快照】${buildStatePrompt(roleId)}。状态值根据本轮互动自然增减，未提及的维度保持原值。`;
  if (isCustomRegion(cfg)) {
    return [resolveRegionComposition(cfg), '## 状态栏\n' + cfg.contract.trim(), INNER_RULE, snapshot].filter(Boolean).join('\n\n');
  }
  return [INNER_RULE, snapshot].join('\n\n');
}

/** 解析任意提示词文本里的状态区宏（社区预设作者可自愿声明）。 */
export function applyRegionMacros(text, sessionId, variant = 'single') {
  const cfg = getRegionConfig(sessionId);
  return String(text || '')
    .replace(/\{\{statusRegionSection\}\}/g, resolveRegionSection(cfg, variant))
    .replace(/\{\{statusRegionComposition\}\}/g, resolveRegionComposition(cfg))
    .replace(/\{\{statusRegionExampleLine\}\}/g, resolveRegionExampleLine(cfg))
    .replace(/\{\{statusRegionFullExample\}\}/g, cfg.mode === 'off' ? '' : (isCustomRegion(cfg) ? '[状态栏]（按状态栏契约输出）[/状态栏]' : '[好感度:72][占有欲:25][焦虑值:15]\n[内心]等了对方一整晚，回复这么冷淡，心里有点堵得慌。[/内心]'));
}

export const presetSupportsRegion = (texts = []) => texts.some(t => String(t).includes(REGION_SECTION_MACRO));

// ---------- ⑤ 内心驱动行为层 ----------
/** 纯焦虑驱动追问：没有焦虑字段或低于阈值 → 不排程（不是定时轮询）。 */
export function shouldFollowUp(stateValues, cfg = {}) {
  const fieldName = cfg.anxietyFieldName || '焦虑值';
  const threshold = Number(cfg.threshold ?? 60);
  const e = (stateValues || []).find(s => s.name === fieldName || s.name === 'anxiety' || s.name === '焦虑');
  if (e == null) return { ok: false, reason: '无焦虑字段' };
  if (Number(e.value) < threshold) return { ok: false, reason: `焦虑 ${Math.round(e.value)} < ${threshold}` };
  return { ok: true, anxiety: Number(e.value), doubled: true };
}
export function getFollowUpConfig() {
  return { anxietyFieldName: '焦虑值', threshold: 60, ...(store.kvGet(KV_FOLLOW, {}) || {}) };
}
export function setFollowUpConfig(patch) {
  const n = { ...getFollowUpConfig(), ...(patch || {}) };
  store.kvSet(KV_FOLLOW, n); return n;
}

/** 心声补提：<心理活动> / [内心] 缺失、为空、或与正文重合时，轻量请求补一条真正的心声。失败静默降级。 */
export async function repairInnerVoice({ raw, visibleText = '', personaName = '', signal } = {}) {
  const parsed = parseInnerResponse(raw, []);
  const voice = String(parsed.innerMonologue || '').trim();
  const plain = String(visibleText || parsed.cleanText || '').replace(/\s/g, '');
  const overlap = voice && plain && (plain.includes(voice.replace(/\s/g, '').slice(0, 12)) || voice.replace(/\s/g, '').includes(plain.slice(0, 12)));
  if (voice && !overlap) return voice;
  try {
    const cfg = await getConfig();
    if (!chatReady(cfg)) return '';
    const persona = personaName ? `你是「${personaName}」。` : '';
    const prompt = `${persona}请补写一条角色此刻没有说出口的内心心声。要求：「我」只指角色本人（${personaName || '当前角色'}），「她/他」只指用户；第一人称、用「我」；只写念头与情绪，不复述任何动作或对白，更不能把角色自己刚说过的话写成「她说…」；20-60 字；只输出心声文本本身，不要标签、不要解释。\n\n刚才的对话内容：\n${String(visibleText || raw || '').slice(-400)}`;
    const out = await completeChatOnce([{ role: 'user', content: prompt }], signal || null, { before: '', after: '' });
    const text = String(out || '').replace(/<\/?心理活动>|\[\/?内心\]|```/g, '').trim().slice(0, 80);
    return text || '';
  } catch (_) { return ''; }
}

// ---------- ⑥ 全 App 第一人称心声层 ----------
// 各 App 的 [详情]/[备注]/[心声]/[内心想法]/[感受]/NOTE 统一收进一条档案流，
// 校验器强制非空且像本人语气（不以「用户」「作为」「体现了」开头）。
export const APP_THOUGHT_FIELDS = {
  album: '感受', notes: '备注', music: '内心', call: '内心',
  moments: '内心想法', namecard: '详情', memory: '心声', reminder: '心声',
};
export function validateAppThought(text) {
  const t = String(text || '').trim();
  if (!t) return { ok: false, why: '心声为空' };
  if (/^(用户|作为|体现了|这说明|从心理|根据设定)/.test(t)) return { ok: false, why: '像第三方分析报告' };
  if (t.length > 160) return { ok: false, why: '过长' };
  return { ok: true, text: t };
}
export function recordAppThought(app, roleId, text, meta = {}) {
  const v = validateAppThought(text);
  if (!v.ok) return null;
  const list = store.kvGet(KV_ARCHIVE, []) || [];
  const rec = { id: store.uid(), app, roleId: roleId || '', field: APP_THOUGHT_FIELDS[app] || '心声', text: v.text, createdAt: Date.now(), ...meta };
  list.unshift(rec);
  store.kvSet(KV_ARCHIVE, list.slice(0, 200));
  window.dispatchEvent(new CustomEvent('inner-thought-added', { detail: rec }));
  return rec;
}
export function listAppThoughts({ roleId = '', app = '', limit = 40 } = {}) {
  return (store.kvGet(KV_ARCHIVE, []) || [])
    .filter(x => (!roleId || !x.roleId || x.roleId === roleId) && (!app || x.app === app))
    .slice(0, limit);
}
export function clearAppThoughts() { store.kvSet(KV_ARCHIVE, []); }

// ---------- 挂接：一轮回复的统一入口 ----------
/**
 * chat.js 在拿到 raw 后调用。做：容错解析 → 状态链合并 → 心声补提 → 档案落库 → 追问判定。
 * 返回 { text, freshStateValues, stateValues, statusPanel, innerMonologue, followUp }
 */
/** 把新格式 <状态> 面板折成引擎认识的 [名称:数值] / [内心] / [状态栏]，只用于喂解析器，不改原文本。 */
function panelToEngineFeed(raw) {
  const src = String(raw || '');
  const m = src.match(/<状态>([\s\S]*?)<\/状态>/);
  if (!m) return src;
  const b = m[1];
  const tags = [];
  for (const name of ['好感度', '焦虑值', '占有欲', '性欲值', '当前情绪', '内心独白', '最近变动']) {
    const hit = b.match(new RegExp('(?:^|\\n)\\s*' + name + '\\s*[:：]\\s*([^\\n]*)'));
    if (!hit) continue;
    const val = hit[1].trim();
    if (['好感度', '焦虑值', '占有欲', '性欲值'].includes(name)) {
      const n = val.match(/-?\d+/); if (n) tags.push(`[${name}:${n[0]}]`);
    } else if (name === '内心独白') tags.push(`[内心]${val.replace(/^[「『]+|[」』]+$/g, '')}[/内心]`);
    else if (name === '最近变动') tags.push(`[状态栏]${val}[/状态栏]`);
  }
  return src.replace(/<状态>[\s\S]*?<\/状态>/, '') + '\n' + tags.join('\n');
}

export async function consumeRound(raw, { roleId = '', sessionId = '', personaName = '', visibleText = '', signal, noRepair = false } = {}) {
  const prev = getStateChain(roleId);
  const p = parseInnerResponse(panelToEngineFeed(raw), prev);
  saveStateChain(roleId, p.stateValues);
  let voice = p.innerMonologue;
  if (!voice && !noRepair) {
    const repaired = await repairInnerVoice({ raw, visibleText: visibleText || p.cleanText, personaName, signal });
    if (repaired) voice = repaired;
  }
  if (voice) recordAppThought('memory', roleId, voice, { kind: 'chat', sessionId });
  const followUp = shouldFollowUp(p.stateValues, getFollowUpConfig());
  const out = { ...p, innerMonologue: voice, followUp, regionConfig: getRegionConfig(sessionId) };
  window.dispatchEvent(new CustomEvent('inner-round', { detail: out }));
  return out;
}

export function initInnerLogic() {
  window.__pbInner = {
    parseStateValues, mergeStateValues, extractTagBlock, parseInnerResponse,
    getStateChain, saveStateChain, buildStatePrompt, injectStateMacros,
    getRegionConfig, setRegionConfig, resolveRegionSection, buildRegionPrompt, buildChatAppend,
    applyRegionMacros, presetSupportsRegion, isCustomRegion,
    shouldFollowUp, getFollowUpConfig, setFollowUpConfig, repairInnerVoice,
    validateAppThought, recordAppThought, listAppThoughts, clearAppThoughts,
    consumeRound, INNER_RULE, APP_THOUGHT_FIELDS,
  };
  return window.__pbInner;
}
