// 提示词预设模块。
// 内置一份 SillyTavern 风格的完整预设（assets/preset-default.json，86 条 prompt / 11 个场景组）。
// 设计取舍：预设数据完整保存、可查看/导入/导出；但只把「与微信私聊契合且宏可安全解析」的
// 部分真正注入请求——否则 8 万字正文 + 几十个 {{xxx}} 占位宏会撑爆 token 并污染输出。
// 真正生效的两块：
//   1) 生成参数（temperature / top_p / top_k / *_penalty 等）→ 合并进 API 请求；
//   2) 核心 system prompt（微信体沉浸指令等，只含 {{char}}/{{user}} 宏）→ 拼进 system prompt。
import { kvGet, kvSet } from './store.js?v=20261226020000';

const ACTIVE_KEY = 'presetActive';   // 当前激活的预设对象（完整 JSON）
const ON_KEY = 'presetOn';           // 是否启用预设注入，默认 true
const BUILTIN_URL = './assets/preset-default.json?v=20261226020000';

let builtinCache = null;

// 惰性读取内置预设（fetch 一次后缓存）
export async function loadBuiltin() {
  if (builtinCache) return builtinCache;
  try {
    const res = await fetch(BUILTIN_URL, { cache: 'force-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    builtinCache = await res.json();
  } catch (_) {
    builtinCache = null;
  }
  return builtinCache;
}

// 当前预设：用户导入过的优先，否则回退到内置
export async function getActive() {
  const saved = kvGet(ACTIVE_KEY, null);
  if (saved && Array.isArray(saved.prompts)) return saved;
  return await loadBuiltin();
}

export function isOn() {
  return kvGet(ON_KEY, true) !== false;
}
export function setOn(on) {
  kvSet(ON_KEY, !!on);
}

// 用一份预设替换当前激活预设
export async function activate(preset) {
  if (!preset || !Array.isArray(preset.prompts)) throw new Error('不是有效的预设文件');
  kvSet(ACTIVE_KEY, preset);
  return preset;
}

// 恢复内置预设
export async function resetBuiltin() {
  try { localStorage.removeItem('mp:' + ACTIVE_KEY); } catch (_) {}
  const b = await loadBuiltin();
  if (b) kvSet(ACTIVE_KEY, b);
  return b;
}

// 解析并校验一份预设 JSON 文本（导入用）
export function parsePreset(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (_) { throw new Error('JSON 解析失败，请检查文件内容'); }
  if (!obj || !Array.isArray(obj.prompts)) throw new Error('缺少 prompts 字段，像不是本项目的预设');
  return obj;
}

// 生成参数：只挑 OpenAI 兼容端点普遍支持的键，且过滤空值
const PARAM_KEYS = [
  'temperature', 'top_p', 'top_k', 'frequency_penalty',
  'presence_penalty', 'repetition_penalty', 'openai_max_tokens',
];
export function generateParams(preset) {
  if (!preset) return {};
  const out = {};
  for (const k of PARAM_KEYS) {
    const v = preset[k];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    // max_tokens=0 表示不限，不要传给端点（部分端点会把 0 当非法值）
    if (k === 'openai_max_tokens' && Number(v) <= 0) continue;
    out[k] = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(out[k])) delete out[k];
  }
  return out;
}

// 宏替换：只处理私聊里可能出现的少量宏，未知宏一律清空，避免 {{xxx}} 泄漏进 prompt
function applyMacros(text, ctx = {}) {
  const now = new Date();
  const map = {
    '{{char}}': ctx.char || '对方',
    '{{user}}': ctx.user || '我',
    '{{timeContext}}': `当前时间：${now.toLocaleString('zh-CN', { hour12: false })}`,
    '{{当前日程}}': ctx.schedule || '（无）',
  };
  let out = String(text || '');
  for (const [k, v] of Object.entries(map)) out = out.split(k).join(v);
  return out.replace(/\{\{[^}]+\}\}/g, '').trim();
}

// 可安全注入的 system 片段：只取「微信私聊相关 + 只含已知宏」的条目。
// 判定：content 里的宏去掉白名单后为空 → 说明都能解析。
const SAFE_MACROS = /\{\{(char|user|timeContext|当前日程)\}\}/g;
const CHAT_IDS = ['chat_immersion_instruction']; // 核心私聊沉浸指令（只含 {{char}}）
export function injectionPrompt(preset, ctx = {}) {
  if (!preset || !Array.isArray(preset.prompts)) return '';
  const byId = {};
  preset.prompts.forEach(p => { if (p && p.identifier) byId[p.identifier] = p; });
  const parts = [];
  for (const id of CHAT_IDS) {
    const p = byId[id];
    if (!p || p.enabled === false || !p.content) continue;
    const content = String(p.content);
    // 检查是否只含已知宏
    const stripped = content.replace(SAFE_MACROS, '');
    if (/\{\{[^}]+\}\}/.test(stripped)) continue; // 含未知宏，跳过
    parts.push(applyMacros(content, ctx));
  }
  return parts.join('\n\n').trim();
}

// 预设概况（设置页展示用）
export function summary(preset) {
  if (!preset) return { name: '未加载', prompts: 0, groups: 0, version: '' };
  const prompts = Array.isArray(preset.prompts) ? preset.prompts : [];
  const groups = new Set(prompts.map(p => p && p.displayGroup).filter(Boolean));
  return {
    name: preset.name || '未命名预设',
    desc: preset.description || '',
    prompts: prompts.length,
    groups: groups.size,
    version: preset.builtInVersion ? 'v' + preset.builtInVersion : '',
    builtIn: !!preset.builtIn,
    params: generateParams(preset),
  };
}
