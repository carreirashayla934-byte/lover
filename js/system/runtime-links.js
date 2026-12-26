// js/system/runtime-links.js —— 对方「通话复用 / 推送服务 / 正则渲染分派」补齐
import { cleanText, put, byIndex, kvGet, kvSet, uid, now, emit } from './base.js?v=20261226162908';

// ---------- 通话屏复用同一套 stateValues + innerMonologue ----------
/** 挂断时写一条 session：状态快照 + 内心独白，通话屏与状态面板读同一份。 */
export async function commitCallSession(roleId, { stateValues = [], innerMonologue = '', duration = 0, kind = 'voice' } = {}) {
  const rec = { id: uid('call'), roleId, kind, duration, stateValues, innerMonologue: cleanText(innerMonologue),
    createdAt: now() };
  await put('callSessions', rec);
  try { window.pbAddThought?.('call', rec.innerMonologue || '挂断之后，屋里安静得有点过分。', roleId, { kind: 'call-end' }); } catch (_) {}
  emit('sys-call-session', rec); return rec;
}
export const listCalls = (roleId) => byIndex('callSessions', 'roleId', roleId);
/** 通话屏可复用的状态提示串。 */
export function callStateLine(values = []) {
  return values.length ? values.map(x => `${x.name} ${Math.round(x.value)}`).join(' · ') : '';
}

// ---------- 云端个人推送 ----------
export async function savePushProfile(roleId, patch = {}) {
  const id = `push_${roleId}`;
  const cur = (await byIndex('pushProfiles', 'roleId', roleId))[0] || { id, roleId, createdAt: now() };
  const rec = { ...cur, ...patch, updatedAt: now() };
  await put('pushProfiles', rec); emit('sys-push-profile', rec); return rec;
}
export const getPushProfile = async (roleId) => (await byIndex('pushProfiles', 'roleId', roleId))[0] || null;

// 云端个人推送：失败不再静默丢失，进可重试队列；本地通知作降级兜底。
const QKEY = 'sysPushQueue';
export const pushQueue = () => kvGet(QKEY, []) || [];
export function queuePush(rec) {
  const q = pushQueue();
  q.push({ id: uid('pq'), tries: 0, at: now(), ...rec });
  kvSet(QKEY, q.slice(-40));
  emit('sys-push-queued', rec);
  return q.length;
}
export async function retryPushQueue() {
  const q = pushQueue();
  if (!q.length) return { sent: 0, left: 0 };
  const left = [];
  let sent = 0;
  for (const rec of q) {
    try {
      const r = await fetch(rec.cloudUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: rec.title, preview: rec.preview, text: rec.text, roleId: rec.roleId }) });
      if (r.ok) { sent++; continue; }
      throw new Error('HTTP ' + r.status);
    } catch (_) {
      if ((rec.tries || 0) + 1 < 5) left.push({ ...rec, tries: (rec.tries || 0) + 1 });
    }
  }
  kvSet(QKEY, left);
  kvSet('sysPushLast', { sent, left: left.length, at: now() });
  return { sent, left: left.length };
}
export const pushStatus = () => ({ pending: pushQueue().length, ...(kvGet('sysPushLast', {}) || {}) });

/** 长文折一句横幅 + 完整正文；统一走对方「推送服务」一条链路：
 *  预览拆分 → 发件箱 → 云端个人推送（按角色档案）→ 失败入重试队列 → 本地通知兜底。
 *  不再自己重复发一次 POST / 重复弹一次通知。 */
export async function dispatchPush(roleId, text, { title = '' } = {}) {
  const p = await getPushProfile(roleId);
  const preview = cleanText(text).slice(0, 48);
  const result = { preview, full: cleanText(text), enqueued: false, profile: p || null };
  try {
    const P = window.pbPush;
    if (p?.enabled && p?.cloudUrl && P?.setCfg) P.setCfg({ cloudUrl: p.cloudUrl });
    const rec = P?.enqueue?.({ chatId: roleId, title: title || '来信', text: result.full, source: 'sys' });
    result.enqueued = !!rec;
    if (rec) result.outboxId = rec.id;
  } catch (_) { result.enqueued = false; }
  emit('sys-push-dispatch', result); return result;
}

// ---------- 正则渲染分派：按生效环节生效 ----------
export const SCOPES = { 1: '用户输入', 2: 'AI输出', 5: '世界书', 6: '思维链' };
/** 剧情模式：[状态栏]/[内心] 标签原样留正文，不解析。 */
// 完整规则表：按生效环节 [1]用户输入 / [2]AI输出 / [5]世界书 / [6]思维链 分派，
// 每条规则 { scope, pattern, flags, replacement, enabled, plotMode }；默认空表，不改动任何既有文本。
const RULE_KEY = 'sysRegexRules';
/** 推荐环节规则表：默认不载入（保持既有文本零改动），一键载入后按环节生效。 */
export const RECOMMENDED_RULES = [
  { scope: 1, pattern: '[\\u200B-\\u200D\\uFEFF]', flags: 'g', replacement: '', enabled: true, plotMode: false, note: '用户输入：去零宽字符' },
  { scope: 2, pattern: '\\[(状态栏|内心)\\]\\s*\\[/(状态栏|内心)\\]', flags: 'g', replacement: '', enabled: true, plotMode: false, note: 'AI输出：去空标签对' },
  { scope: 2, pattern: '［', flags: 'g', replacement: '[', enabled: true, plotMode: true, note: 'AI输出：全角左括号归一' },
  { scope: 2, pattern: '］', flags: 'g', replacement: ']', enabled: true, plotMode: true, note: 'AI输出：全角右括号归一' },
  { scope: 5, pattern: '<!--[\\s\\S]*?-->', flags: 'g', replacement: '', enabled: true, plotMode: false, note: '世界书：去注释' },
  { scope: 6, pattern: '(数值|状态值)[:：]\\s*\\d+', flags: 'g', replacement: '', enabled: true, plotMode: false, note: '思维链：去元词汇数值行' },
];
export const listScopedRules = () => kvGet(RULE_KEY, []) || [];
export function setScopedRules(rules) { kvSet(RULE_KEY, rules || []); emit('sys-regex-rules', rules); return rules; }
export function loadRecommendedRules() {
  const cur = listScopedRules();
  const merged = [...cur];
  for (const r of RECOMMENDED_RULES) if (!merged.some(x => x.pattern === r.pattern && Number(x.scope) === Number(r.scope))) merged.push({ ...r });
  return setScopedRules(merged);
}
export function clearScopedRules() { return setScopedRules([]); }
export function applyScoped(scope, text, { plotMode = false } = {}) {
  let t = String(text || '');
  if (plotMode && (scope === 2 || scope === 5) && /\[状态栏\]|\[内心\]/.test(t)) return t;
  if (scope === 2) {
    t = t.replace(/\[状态栏\][\s\S]*?\[\/状态栏\]/g, '').replace(/\[内心\][\s\S]*?\[\/内心\]/g, '');
  }
  if (scope === 6) t = t.replace(/\b(?:thought|innerMonologue)\s*[:=]\s*"[^"]*"/gi, '');
  // 环节规则表（剧情模式下只跑显式标了 plotMode 的规则）
  for (const r of listScopedRules()) {
    if (!r || r.enabled === false || Number(r.scope) !== Number(scope)) continue;
    if (plotMode && !r.plotMode) continue;
    try { t = t.replace(new RegExp(r.pattern, r.flags || 'g'), r.replacement ?? ''); } catch (_) {}
  }
  return t;
}
export function applyPipeline({ userInput = '', world = '', aiOutput = '', thought = '', plotMode = false } = {}) {
  return {
    userInput: applyScoped(1, userInput, { plotMode }),
    world: applyScoped(5, world, { plotMode }),
    aiOutput: applyScoped(2, aiOutput, { plotMode }),
    thought: applyScoped(6, thought, { plotMode }),
  };
}

// 队列自动重试：网络恢复后无需手动干预；定时检查不阻塞任何 UI。
window.pbPushQueue = { list: pushQueue, retry: retryPushQueue, status: pushStatus, queue: queuePush };
setInterval(() => { retryPushQueue().catch(() => {}); }, 60 * 1000);
