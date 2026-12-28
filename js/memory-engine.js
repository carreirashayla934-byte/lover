// 记忆引擎：三层记忆（短期滚动 / 中期归档 / 长期条目）+ 自动总结 + 去重 + 时间加权衰减 + 上下文注入。
// 文本总结走 api.js 主配置（completeChat）；向量化走独立单开的 Embedding 接口（vector-api.js）。

import * as store from './store.js?v=20261229040116';
import { completeChat, getConfig, chatReady } from './api.js?v=20261229040116';
import { getVecConfig, vecReady, embedTexts, embedOne, cosineSim } from './vector-api.js?v=20261229040116';

// 5 个分类（对应参考图 Tab）
export const CATEGORIES = ['关系', '关键', '剧情', '生活', '纪念日'];
export const CATEGORY_META = {
  关系:   { icon: '♥', label: '关系' },
  关键:   { icon: '⚡', label: '关键' },
  剧情:   { icon: '#', label: '剧情' },
  生活:   { icon: '◡', label: '生活' },
  纪念日: { icon: '✦', label: '纪念日' },
};
// 手动总结可选的总结范围（对应参考图）
export const SUMMARY_SCOPES = [
  { id: 'chat',      label: '线上聊天', desc: '剧情进展、关系变化、重要对话' },
  { id: 'event',     label: '关键事件', desc: '在一起、分手、吵架、和好、重大决定' },
  { id: 'life',      label: '生活细节', desc: '喜好、习惯、讨厌的东西' },
  { id: 'anniversary', label: '纪念日 / 约定', desc: '重要日期、承诺、计划' },
  { id: 'preference', label: '互动偏好', desc: '回复风格、聊天习惯偏好' },
];

// 记忆设置（存 kv，默认）
export const MEM_DEFAULTS = {
  memFrequency: 15,   // 每 N 轮对话触发一次自动总结
  memDays: 30,        // 记忆窗口天数；'all' 表示全部
  memAuto: true,      // 自动提取开关
  memScope: ['chat','event','life','anniversary','preference'],
};
export async function getMemConfig() {
  const kv = await store.kvAll();
  return { ...MEM_DEFAULTS, ...kv };
}

// ---------- 时间加权衰减：越近权重越高 ----------
// 半衰期 30 天；返回 0..1 的权重系数
export function decayWeight(createdAt, halfLifeDays = 30) {
  const days = (Date.now() - createdAt) / 86400000;
  return Math.pow(0.5, Math.max(0, days) / halfLifeDays);
}

// 按记忆窗口过滤（memDays）
export async function withinWindow(item, cfg) {
  if (cfg.memDays === 'all') return true;
  const days = Number(cfg.memDays) || 30;
  return (Date.now() - item.createdAt) <= days * 86400000;
}

// ---------- 去重：与已有记忆内容高度相似则跳过 ----------
function normalize(s) {
  return String(s || '').replace(/[\s，。！？、,.!?；;："'「」]/g, '').toLowerCase();
}
function bigrams(s) { const t = normalize(s).replace(/[\d\-:]/g, ''); const r = new Set(); for (let i = 0; i < t.length - 1; i++) r.add(t.slice(i, i + 2)); return r; }
function overlapRatio(x, y) { const a = bigrams(x), b = bigrams(y); if (!a.size || !b.size) return 0; let k = 0; a.forEach(g => { if (b.has(g)) k++; }); return k / Math.min(a.size, b.size); }
export function isDuplicate(content, existing) {
  const a = normalize(content);
  if (!a) return false;
  // 完全相同
  if (existing.some(m => normalize(m.content) === a)) return true;
  // 包含关系（较短的一方被较长的一方包含，且长度差不大）
  return existing.some(m => {
    const b = normalize(m.content);
    if (b.length < 6 || a.length < 6) return false;
    return (a.includes(b) || b.includes(a)) && Math.abs(a.length - b.length) <= 4;
  });
}

// ============ 向量记忆（单开 Embedding 接口）============
// 记忆条目的向量存 IndexedDB 的 memvec store：{ id(同记忆id), personaId, vec:number[] }
// 没有向量 / 接口未配置时，自动回退到关键词检索，保证功能不中断。

function vecEnabled(cfgVec) {
  return Boolean(cfgVec.vecOn && vecReady(cfgVec));
}

// 已向量化 id 的内存集合（仅加速用，权威数据始终是 memvec store）
const _vecIds = new Set();
async function existingVecIds() {
  const rows = await store.getAll('memvec');
  _vecIds.clear();
  rows.forEach(r => _vecIds.add(r.id));
  return _vecIds;
}

/** 给一批记忆条目补向量（已存在的跳过）。返回补向量的条数。 */
export async function vectorizeItems(memories, onProgress) {
  const vc = await getVecConfig();
  if (!vecEnabled(vc)) return 0;
  const have = await existingVecIds();
  const pending = memories.filter(m => m && m.id && m.content && !have.has(m.id));
  if (!pending.length) return 0;
  const BATCH = 16;
  let done = 0;
  for (let i = 0; i < pending.length; i += BATCH) {
    const slice = pending.slice(i, i + BATCH);
    const vecs = await embedTexts(slice.map(m => m.content));
    for (let j = 0; j < slice.length; j++) {
      const vec = vecs[j];
      if (!Array.isArray(vec) || !vec.length) continue;
      // 记录生成时的模型与维度，供后续检测「换模型/改维度导致旧向量失效」
      await store.put('memvec', {
        id: slice[j].id, personaId: slice[j].personaId || '', vec,
        model: vc.vecModel || '', dim: vec.length, createdAt: Date.now(),
      });
      _vecIds.add(slice[j].id);
      done++;
    }
    onProgress?.(done, pending.length);
  }
  return done;
}

/** 重建某角色（或全部）的向量索引 */
export async function rebuildVectors(personaId = null, onProgress) {
  const vc = await getVecConfig();
  if (!vecEnabled(vc)) throw new Error('请先启用向量记忆并配置好接口');
  let items = personaId ? await store.getByIndex('memories', 'personaId', personaId) : await store.getAll('memories');
  items = items.filter(m => m && m.content && !m.deleted);
  // 清掉该范围旧向量，避免残留
  const old = personaId ? await store.getByIndex('memvec', 'personaId', personaId) : await store.getAll('memvec');
  for (const v of old) { await store.del('memvec', v.id); _vecIds.delete(v.id); }
  return vectorizeItems(items, onProgress);
}

/** 向量统计：总数 / 已向量化 / 启用状态 / 维度或模型是否与当前配置一致 */
export async function vectorStats(personaId = '') {
  const vc = await getVecConfig();
  const items = personaId
    ? await store.getByIndex('memories', 'personaId', personaId)
    : await store.getAll('memories');
  const allVecs = personaId
    ? await store.getByIndex('memvec', 'personaId', personaId)
    : await store.getAll('memvec');

  // 检测旧向量是否因换模型/改维度而失效（可靠信号，避免误报）：
  // 1) 存储的向量里出现不止一种维度 —— 说明中途换过模型/维度；
  // 2) 记录了 model 的条目，其模型与当前配置不同。
  // 不直接拿 vecDim 配置比对：部分端点会忽略 dimensions 参数，那样会误报。
  const curModel = String(vc.vecModel || '');
  const dims = new Set();
  let modelMismatch = 0;
  for (const v of allVecs) {
    const dim = Number(v.dim) || (Array.isArray(v.vec) ? v.vec.length : 0);
    if (dim > 0) dims.add(dim);
    const model = String(v.model || '');
    if (model && curModel && model !== curModel) modelMismatch++;
  }
  const dimMismatch = dims.size > 1 || modelMismatch > 0;
  const mismatchCount = modelMismatch || (dims.size > 1 ? allVecs.length : 0);
  return {
    on: vecEnabled(vc),
    ready: vecReady(vc),
    total: items.filter(m => !m.deleted).length,
    vectorized: allVecs.length,
    dimMismatch, mismatchCount,
  };
}

/** 语义检索：按与查询文本的余弦相似度打分（仅对有向量的条目） */
async function semanticScores(personaId, queryText, items) {
  const vc = await getVecConfig();
  if (!vecEnabled(vc) || !queryText) return null;
  let qvec;
  try { qvec = await embedOne(queryText); } catch (_) { return null; }
  if (!qvec) return null;
  const rows = await store.getByIndex('memvec', 'personaId', personaId);
  const map = new Map(rows.map(r => [r.id, r.vec]));
  const scores = new Map();
  for (const m of items) {
    const v = map.get(m.id);
    if (Array.isArray(v) && v.length) scores.set(m.id, cosineSim(qvec, v));
  }
  return scores;
}

// ---------- 解析模型返回的 JSON（容错：去 ``` / 取首个数组） ----------
function parseJsonArray(text) {
  if (!text) return [];
  let s = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  const start = s.indexOf('[');
  const end = s.lastIndexOf(']');
  if (start >= 0 && end > start) s = s.slice(start, end + 1);
  try {
    const arr = JSON.parse(s);
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    // 兜底：按行提取 {…}
    const out = [];
    const re = /\{[^{}]*\}/g;
    let m;
    while ((m = re.exec(String(text))) && out.length < 12) {
      try { out.push(JSON.parse(m[0])); } catch (_) {}
    }
    return out;
  }
}

// ---------- 约定 / 推测 ----------
const DAY = 86400000;
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** 约定离今天还有几天（负数 = 过期），没日期返回 null */
export function promiseDays(m) {
  const due = m?.promise?.due;
  if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return null;
  const [y, mo, d] = due.split('-').map(Number);
  const t = new Date(y, mo - 1, d).getTime(), now = new Date(); now.setHours(0, 0, 0, 0);
  return Math.round((t - now.getTime()) / DAY);
}
export function promiseWhen(m) {
  const n = promiseDays(m);
  if (n === null) return '没定日子';
  if (n === 0) return '就是今天';
  if (n === 1) return '明天';
  if (n > 1) return `还有 ${n} 天（${m.promise.due}）`;
  return `已经过了 ${-n} 天（${m.promise.due}）`;
}
export function promiseShort(m) {
  const n = promiseDays(m);
  return n === null ? '' : n === 0 ? '今天' : n > 0 ? `${n}天后` : `过期${-n}天`;
}
/** 一条记忆注入时的写法：推测的标出来，免得当成定论 */
export function memLine(m) {
  return `- [${m.category}${m.pinned ? '·固定' : ''}] ${m.content}${m.certain === false && !m.confirmed ? '（这是推测，还没证实，别当事实说）' : ''}`;
}
/** 没兑现的约定，按日子排（近的在前，没日期的最后） */
export async function openPromises(personaId) {
  const rows = ((await store.getByIndex('memories', 'personaId', personaId)) || []).filter(m => m && !m.deleted && m.promise && !m.promise.done);
  return rows.sort((a, b) => (promiseDays(a) ?? 9e9) - (promiseDays(b) ?? 9e9));
}

// ---------- 从聊天消息生成记忆 ----------
/**
 * @param {Array<{role,content}>} chatMessages 聊天原文
 * @param {string} personaId 归属角色
 * @param {string[]} scopes 总结范围
 * @param {string} mode 'auto' | 'manual'
 * @returns {Promise<{added:number, skipped:number, items:Array}>}
 */
export async function summarizeChat(chatMessages, personaId, scopes, mode = 'manual') {
  if (!Array.isArray(chatMessages) || !chatMessages.length) return { added: 0, skipped: 0, items: [] };
  const cfg = await getMemConfig();
  const scopeIds = Array.isArray(scopes) && scopes.length ? scopes : cfg.memScope;
  const scopeText = SUMMARY_SCOPES.filter(s => scopeIds.includes(s.id)).map(s => `- ${s.label}：${s.desc}`).join('\n');
  const convo = chatMessages.slice(-60).map(m => `${m.role === 'user' ? '用户' : '角色'}：${m.content}`).join('\n');

  // 2026-12-28 用户：记忆衔接不好、TA 一直提过时的事 → 总结时把已有记忆一起给模型，过时/变了的直接改写（不再只加不改）
  const existing = ((await store.getAll('memories')) || []).filter(m => m && !m.deleted && m.personaId === personaId)
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)).slice(0, 40);
  const refOf = new Map(existing.map((m, i) => ['m' + (i + 1), m]));
  const existText = existing.map((m, i) => `m${i + 1}｜[${m.category}] ${m.content}`).join('\n');
  const prompt = `你是角色记忆整理助手。请从下面的聊天记录里，提取值得长期记住的信息，并修正已经过时的旧记忆。
只输出一个 JSON 对象：{"add":[新记忆…],"update":[{"ref":"m3","content":"改写后的内容"}]}
add 里每个元素格式：{"category":"分类","content":"记忆内容","importance":1-3,"certain":true,"promise":null}
category 必须是以下之一：关系、关键、剧情、生活、纪念日。
importance：1 普通，2 重要，3 核心。
certain：对方亲口说的、或确实发生的 = true；只是从语气里猜的、对方没明说的 = false（例如"她好像不太喜欢香菜"）。
promise：如果这条是两人之间的约定/承诺/计划（"下周六一起去看海""我答应戒奶茶"），写成 {"due":"YYYY-MM-DD 或空字符串","who":"用户/角色/一起"}，并把 category 设为 纪念日；不是约定就写 null。
今天是 ${ymd()}，"明天""下周六"这类说法请换算成具体日期。
update：已有记忆里，被这段聊天证明已经过时、变了、或已经发生完的（例如旧记忆写"明天考试"，聊天里说"考完了"），用 ref 指出来并改写成现在正确的说法（写清楚已经发生、带日期）；没变的不要列。
add 里不要重复已有记忆里已经有的事。都没有就输出 {"add":[],"update":[]}。不要输出解释，只输出 JSON。

已有记忆（ref｜内容）：
${existText || '（暂无）'}

本次需要关注的总结范围：
${scopeText || '- 全部重要信息'}

聊天记录：
${convo}`;

  const raw = await completeChat(
    [{ role: 'user', content: prompt }],
    { temperature: 0.3, maxTokens: 1800, system: '你是记忆整理助手，严格只输出 JSON，不要任何解释文字。' }
  );
  let parsed = [], updates = [];
  try {
    const t = String(raw || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}'), sq = t.indexOf('[');
    if (a >= 0 && b > a && (sq < 0 || a < sq)) { const o = JSON.parse(t.slice(a, b + 1)); parsed = Array.isArray(o.add) ? o.add : []; updates = Array.isArray(o.update) ? o.update : []; }
    else parsed = parseJsonArray(raw);
  } catch (_) { parsed = parseJsonArray(raw); }
  let updated = 0; const justUpdated = [];
  for (const u of updates) {
    const m = refOf.get(String(u?.ref || '').trim()); const c = String(u?.content || '').trim();
    if (!m || !c || c === m.content) continue;
    await store.put('memories', { ...m, content: c, prevContent: m.content, updatedAt: Date.now(), ...(m.promise && /已|完|过了|结束/.test(c) ? { promise: { ...m.promise, done: true } } : {}) });
    updated++; justUpdated.push(c);
  }

  // 归属角色：没有角色时用全局（''）
  const all = (await store.getAll('memories')).filter(m => m.personaId === personaId);
  let added = 0, skipped = 0;
  const items = [];
  for (const row of parsed) {
    let category = CATEGORIES.includes(row.category) ? row.category : '剧情';
    const content = String(row.content || '').trim();
    if (!content) continue;
    if (isDuplicate(content, all.concat(items))) { skipped++; continue; }
    // 2026-12-28 实测：模型同一轮既改写旧记忆又新增一条同件事 → 和本轮刚改写的内容高度重合就不再新增
    if (justUpdated.some(c => overlapRatio(content, c) >= 0.5)) { skipped++; continue; }
    const item = {
      id: store.uid(),
      personaId,
      category,
      content,
      source: mode === 'auto' ? 'auto' : 'manual',
      pinned: false,
      confirmed: mode === 'manual',
      importance: Math.min(3, Math.max(1, Number(row.importance) || 1)),
      certain: row.certain !== false,
      ...(row.promise && typeof row.promise === 'object' ? { promise: { due: /^\d{4}-\d{2}-\d{2}$/.test(String(row.promise.due || '')) ? row.promise.due : '', who: String(row.promise.who || '一起'), done: false } } : {}),
      weight: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await store.put('memories', item);
    all.push(item);
    items.push(item);
    added++;
  }
  // 向量记忆：新入库的条目自动补向量（单开接口可用时）
  if (items.length) {
    try { await vectorizeItems(items); } catch (_) { /* 向量失败不影响文本记忆 */ }
  }
  return { added, skipped, updated, items };
}

// ---------- 每日归档 / 每月总结 ----------
/** 汲取对方「记忆体系」：日/月摘要统一由 memory-system.writeDigest 产出
 *  （AI 摘要 / 抽取式降级），自有 memlogs 只作投影，不再自己拼一段 AI 请求、不再两套各写一遍。 */
async function systemDigest(personaId, kind, messages) {
  try {
    const M = await import('./system/memory-system.js?v=20261229040116');
    const rec = await M.writeDigest(personaId, kind, messages);
    return rec?.text || '';
  } catch (_) { return ''; }
}
export async function archiveDay(chatMessages, personaId) {
  if (!chatMessages.length) return null;
  const content = await systemDigest(personaId, '日', chatMessages);
  if (!content) return null;
  const now = new Date();
  const key = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const log = { id: store.uid(), personaId, type: 'day', key, content, createdAt: Date.now() };
  await store.put('memlogs', log);
  return log;
}

export async function archiveMonth(personaId) {
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const logs = (await store.getByIndex('memlogs', 'personaId', personaId)).filter(l => l.key.startsWith(monthKey));
  if (!logs.length) return null;
  const content = await systemDigest(personaId, '月', logs.map(l => ({ role: 'assistant', content: l.content })));
  if (!content) return null;
  const log = { id: store.uid(), personaId, type: 'month', key: monthKey, content, createdAt: Date.now() };
  await store.put('memlogs', log);
  return log;
}

// ---------- 注入聊天上下文 ----------
/**
 * 根据角色与当前用户输入，构建要注入 system 的记忆文本。
 * 长期条目：按 重要度 × 时间衰减 排序，取窗口内 top N；命中关键词的优先。
 */
export async function buildMemoryContext(personaId, userText = '') {
  const cfg = await getMemConfig();
  let items = (await store.getByIndex('memories', 'personaId', personaId)).filter(m => !m.deleted);
  items = items.filter(m => withinWindowSync(m, cfg));

  const q = normalize(userText);
  const keywords = q ? Array.from(new Set(q.match(/.{2,4}/g) || [])) : [];
  // 语义相似度（向量记忆启用时）：余弦值映射为额外加分，与关键词命中叠加
  const sema = await semanticScores(personaId, userText, items);
  const scored = items.map(m => {
    const recency = decayWeight(m.createdAt);
    const importance = (m.importance || 1) / 3;
    const pinBoost = m.pinned ? 0.5 : 0;
    const hit = keywords.some(k => normalize(m.content).includes(k)) ? 0.6 : 0;
    const sim = sema && sema.has(m.id) ? Math.max(0, sema.get(m.id)) : 0;
    const semaBoost = sim * 0.9; // 语义命中（0~0.9）
    return { m, score: recency + importance * 0.4 + pinBoost + Math.max(hit, semaBoost) };
  }).sort((a, b) => b.score - a.score);

  const picked = scored.slice(0, 12).map(x => x.m);
  if (!picked.length) return '';

  const lines = picked.map(memLine);
  // 加最近一篇每日归档作为"最近在聊"
  const recentLog = (await store.getByIndex('memlogs', 'personaId', personaId))
    .filter(l => l.type === 'day')
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (recentLog) lines.push(`\n最近的心情/日记：${recentLog.content}`);

  return `【关于你和角色的记忆】\n${lines.join('\n')}\n（自然地运用这些记忆，不要生硬复述。）`;
}

/** 给聊天注入挑记忆条目：置顶必带；其余按 重要度 × 时间衰减 + 本轮话题命中 排序。
 *  记忆窗口（memDays）只管自动总结出来的条目，手动记的 / 置顶的 / 核心的永远在。 */
export async function pickMemories(personaId, userText = '', n = 10) {
  const cfg = await getMemConfig();
  let items = ((await store.getByIndex('memories', 'personaId', personaId)) || []).filter(m => m && m.content && !m.deleted);
  items = items.filter(m => m.pinned || m.source !== 'auto' || (m.importance || 1) >= 3 || withinWindowSync(m, cfg));
  if (!items.length) return [];
  const q = normalize(userText);
  const keys = q.length >= 2 ? Array.from(new Set(q.match(/.{2}/g) || [])) : [];
  let sema = null;
  try { sema = await semanticScores(personaId, userText, items); } catch (_) {}
  const scored = items.map(m => {
    const c = normalize(m.content);
    const hitN = keys.filter(k => c.includes(k)).length;
    const hit = keys.length ? Math.min(1, hitN / Math.max(2, keys.length / 2)) : 0;
    const sim = sema && sema.has(m.id) ? Math.max(0, sema.get(m.id)) : 0;
    return { m, score: (m.pinned ? 10 : 0) + ((m.importance || 1) / 3) * 0.6 + decayWeight(m.createdAt, 60) * 0.5 + Math.max(hit, sim) * 1.2 };
  }).sort((a, b) => b.score - a.score);
  return scored.slice(0, n).map(x => x.m);
}

function withinWindowSync(item, cfg) {
  if (cfg.memDays === 'all') return true;
  const days = Number(cfg.memDays) || 30;
  return (Date.now() - item.createdAt) <= days * 86400000;
}

// ---------- 定期整理：找出过时/低权重记忆，给出建议 ----------
export function cleanupSuggestions(personaId) {
  return store.getByIndex('memories', 'personaId', personaId).then(items => {
    const stale = items.filter(m => decayWeight(m.createdAt) < 0.25 && !m.pinned).sort((a, b) => a.createdAt - b.createdAt);
    const dupGroups = [];
    const seen = new Set();
    items.forEach(m => {
      if (seen.has(m.id)) return;
      const group = items.filter(n => n.id !== m.id && normalize(n.content) === normalize(m.content));
      if (group.length) { dupGroups.push([m, ...group]); group.forEach(g => seen.add(g.id)); }
    });
    return { stale, dupGroups };
  });
}

// ---------- 导入 / 导出（记忆专用，跨应用转移关系） ----------
export async function exportMemory(personaId) {
  const [items, logs, personas] = await Promise.all([
    personaId ? store.getByIndex('memories', 'personaId', personaId) : store.getAll('memories'),
    personaId ? store.getByIndex('memlogs', 'personaId', personaId) : store.getAll('memlogs'),
    store.getAll('personas'),
  ]);
  // 体系层四张表随记忆一起导出（记忆体系的「注入/摘要/场景/便签」不丢）
  const SYS_TABLES = ['coreMemories', 'memoryDigests', 'sceneMemories', 'stickyNotes'];
  const system = {};
  for (const t of SYS_TABLES) {
    system[t] = personaId ? await store.getByIndex(t, 'personaId', personaId) : await store.getAll(t);
  }
  return {
    format: 'mini-phone-memory', version: 2, exportedAt: Date.now(),
    persona: personaId ? (personas.find(p => p.id === personaId) || null) : null,
    data: { memories: items, memlogs: logs, system },
  };
}

export async function importMemory(payload, { personaId = null } = {}) {
  if (!payload || payload.format !== 'mini-phone-memory') throw new Error('不是有效的记忆文件');
  const d = payload.data || {};
  const target = personaId || payload.persona?.id || '';
  let count = 0;
  const imported = [];
  for (const m of (Array.isArray(d.memories) ? d.memories : [])) {
    const item = { ...m, id: store.uid(), personaId: target, updatedAt: Date.now() };
    await store.put('memories', item);
    imported.push(item);
    count++;
  }
  for (const l of (Array.isArray(d.memlogs) ? d.memlogs : [])) {
    await store.put('memlogs', { ...l, id: store.uid(), personaId: target });
  }
  // 新导入的记忆即时补向量（单开接口可用时）；向量失败不影响导入本身
  if (imported.length) {
    try { await vectorizeItems(imported); } catch (_) {}
  }
  // 体系层随记忆一起回来（按当前角色归位，避免孤立数据）
  const sys = d.system || {};
  for (const [t, rows] of Object.entries(sys)) {
    if (!Array.isArray(rows)) continue;
    for (const r of rows) {
      try { await store.put(t, { ...r, id: store.uid(), personaId: target }); } catch (_) {}
    }
  }
  return count;
}

export { chatReady };
