// js/regex-scopes.js
// ③ 正则渲染规则分派：按生效环节 [1]用户输入 / [2]AI输出 / [5]世界书 / [6]思维链 分派。
// 沿用已有 regexes 表的规则数据，给规则加 scope 字段（缺省按 AI 输出处理，兼容存量）。
// 剧情模式（regexScopesOff）下不解析 [状态栏]/[内心]，标签原样留正文。
import * as store from './store.js?v=20261226034500';

export const SCOPES = {
  1: '用户输入',
  2: 'AI输出',
  5: '世界书',
  6: '思维链',
};
const KV_SCOPE = 'regexRuleScopes';   // { [ruleId]: scope }
const KV_OFF = 'regexScopesOff';      // 剧情模式总开关

export function getScopeMap() { return store.kvGet(KV_SCOPE, {}) || {}; }
export function getScope(rule) {
  const map = getScopeMap();
  return Number(map[rule?.id] ?? rule?.scope ?? 2);
}
export function setScope(ruleId, scope) {
  const all = getScopeMap();
  if (!SCOPES[Number(scope)]) delete all[ruleId]; else all[ruleId] = Number(scope);
  store.kvSet(KV_SCOPE, all); return all[ruleId] || 2;
}
export const isOff = () => store.kvGet(KV_OFF, false) === true;
export function setOff(v) { store.kvSet(KV_OFF, !!v); return !!v; }

/** 剧情模式下 [状态栏]/[内心] 标签原样保留（只跳过这两类，不吞内容）。 */
export function stripInnerTags(text, keep = false) {
  if (keep) return String(text || '');
  return String(text || '').replace(/\[(状态栏|内心)\][\s\S]*?\[\/\1\]/g, '').trim();
}

function safeRun(rule, text) {
  try {
    const flags = String(rule.flags || 'g').replace(/[^gimsuy]/g, '');
    const re = new RegExp(rule.findRegex || rule.pattern || '', flags);
    const repl = String(rule.replaceString ?? rule.replace ?? '');
    return String(text).replace(re, repl);
  } catch (_) { return text; }
}

/** 单环节清洗：按规则顺序只跑该 scope 的规则；trimStrings / placement 由 mask-engine 侧兼容。 */
export async function applyScoped(scope, text, { keepInnerTags = false } = {}) {
  let out = String(text ?? '');
  // 剧情模式：整组正则不生效，[状态栏]/[内心] 标签原样留在正文，不做任何解析
  if (isOff()) return String(text ?? '');
  try {
    const rules = await store.getAll('regexes');
    for (const r of (rules || [])) {
      if (r.disabled || r.enabled === false) continue;
      if (getScope(r) !== Number(scope)) continue;
      out = safeRun(r, out);
    }
  } catch (_) { /* 规则表未就绪时原样返回 */ }
  if (scope === 2 || scope === 1) out = stripInnerTags(out, false);
  return out;
}

/** 一次组装请求时依次跑各环节（输入 → 世界书 → 输出 → 思维链），供上层选用。 */
export async function applyPipeline({ userInput = '', world = '', aiOutput = '', thought = '' } = {}) {
  return {
    userInput: await applyScoped(1, userInput),
    world: await applyScoped(5, world),
    aiOutput: await applyScoped(2, aiOutput),
    thought: await applyScoped(6, thought),
  };
}

export function initRegexScopes() {
  window.pbRegexScopes = { SCOPES, getScope, setScope, isOff, setOff, applyScoped, applyPipeline, stripInnerTags };
  return window.pbRegexScopes;
}
