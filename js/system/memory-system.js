// js/system/memory-system.js —— 对方「记忆体系」
// 核心记忆构建 / 注入格式化 / 摘要 / Embedding 语义检索 / 场景记忆 / 便签墙记忆。
import { cleanText, clamp, similarity, put, all, byIndex, kvGet, kvSet, uid, now, emit } from './base.js?v=20261221131500';

const CFG = 'sysMemoryCfg';
export const DEFAULT_MEM_CFG = { coreLimit: 12, halfLifeDays: 30, digestLen: 160, embedTopK: 6 };
export const getCfg = () => ({ ...DEFAULT_MEM_CFG, ...(kvGet(CFG, {}) || {}) });
export const setCfg = p => { const n = { ...getCfg(), ...(p || {}) }; kvSet(CFG, n); return n; };

/** 权重随时间衰减（对方半衰期口径）。 */
export function decayWeight(createdAt, halfLifeDays = 30) {
  const days = (now() - Number(createdAt || now())) / 86400000;
  return Math.pow(0.5, Math.max(0, days) / Math.max(1, halfLifeDays));
}

/** 核心记忆构建：从聊天里抽「关系/关键/剧情/生活/纪念日」候选并去重。 */
const RULES = [
  [/喜欢|爱|在意|心动|想你/, '关系', 3], [/约定|答应|答应过|下次|一定/, '关键', 3],
  [/生日|纪念日|第一次|周年/, '纪念日', 4], [/搬家|工作|考试|课|出差/, '生活', 2],
  [/其实|坦白|承认|隐瞒|发现/, '剧情', 3],
];
export async function buildCoreMemories(personaId, messages = []) {
  const cfg = getCfg();
  const existing = (await byIndex('coreMemories', 'personaId', personaId)) || [];
  const out = [];
  for (const m of messages.slice(-80)) {
    const t = cleanText(m.content || '');
    if (t.length < 6 || t.length > 120) continue;
    let cat = '', w = 1;
    for (const [re, c, add] of RULES) if (re.test(t)) { cat = c; w += add; break; }
    if (!cat) continue;
    if (existing.some(x => similarity(x.content, t) > 0.72) || out.some(x => similarity(x.content, t) > 0.72)) continue;
    out.push({ id: uid('core'), personaId, category: cat, content: t, weight: w,
      source: m.role === 'user' ? 'user' : 'ai', createdAt: Number(m.createdAt) || now(), updatedAt: now() });
  }
  // 真 Embedding：配了向量接口就把每条核心记忆的向量一并落库，供语义检索按余弦排序
  try {
    const V = window.pbVector;
    const vcfg = await V?.getVecConfig?.();
    if (V?.vecReady?.(vcfg)) {
      for (const r of out) { try { r.vec = (await V.embedOne?.(r.content)) || []; } catch (_) {} }
    }
  } catch (_) {}
  for (const r of out) await put('coreMemories', r);
  emit('sys-memory-core', { personaId, added: out.length });
  return out;
}

/** 抽取式摘要：不调 API 也能产出结构化的一句，按对方「摘要」口径挑关键句。 */
export function extractDigest(lines, maxLen = 160) {
  const scored = lines.map(t => {
    let w = 0;
    if (/喜欢|爱|想你|在意|心动|牵挂/.test(t)) w += 4;
    if (/约定|答应|下次|一定|记得|别忘/.test(t)) w += 4;
    if (/生日|纪念日|第一次|周年|搬家|考试|出差/.test(t)) w += 3;
    if (/其实|坦白|承认|隐瞒|发现|怕|紧张|心跳|舍不得/.test(t)) w += 3;
    if (/雨|深夜|晚|早上|通勤|一起|抱|牵/.test(t)) w += 2;
    return { t: cleanText(t), w };
  }).filter(x => x.t.length >= 4).sort((a, b) => b.w - a.w);
  const picked = [];
  let len = 0;
  for (const x of scored) {
    if (picked.some(p => similarity(p, x.t) > 0.7)) continue;
    const seg = x.t.length > 60 ? x.t.slice(0, 60) : x.t;
    if (len + seg.length > maxLen) break;
    picked.push(seg); len += seg.length;
    if (picked.length >= 3) break;
  }
  if (!picked.length) return cleanText(lines[lines.length - 1] || '').slice(0, maxLen);
  return picked.join('；').slice(0, maxLen);
}

/** 注入格式化（对方口径）：核心记忆 topN + 近期摘要 + 场景记忆 + 便签墙，按权重×衰减排序。 */
export async function formatInjection(personaId) {
  const cfg = getCfg();
  const rows = (await byIndex('coreMemories', 'personaId', personaId)) || [];
  const ranked = rows.map(r => ({ ...r, score: (r.weight || 1) * decayWeight(r.createdAt, cfg.halfLifeDays) }))
    .sort((a, b) => b.score - a.score).slice(0, cfg.coreLimit);
  const parts = [];
  if (ranked.length) parts.push('【核心记忆】\n' + ranked.map(r => `- [${r.category}] ${r.content}`).join('\n'));
  const digests = (await listDigests(personaId)) || [];
  const recent = digests.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 2);
  if (recent.length) parts.push('【近期摘要】\n' + recent.map(d => `- ${d.text}`).join('\n'));
  const scenes = (await listScenes(personaId)) || [];
  if (scenes.length) parts.push('【场景记忆】\n' + scenes.slice(-3).map(s => `- [${s.scene}] ${s.text}`).join('\n'));
  const stickies = (await listStickies(personaId)) || [];
  if (stickies.length) parts.push('【便签墙】\n' + stickies.slice(-3).map(s => `- ${s.text}`).join('\n'));
  return parts.join('\n\n');
}

/** 摘要：日/月/剧情三类，写进 memoryDigests。 */
export async function writeDigest(personaId, kind, messages = []) {
  const cfg = getCfg();
  const lines = messages.map(m => cleanText(m.content || '')).filter(Boolean);
  if (!lines.length) return null;
  // AI 摘要：一次轻量请求出「一句话摘要」，没配 API / 失败静默降级为截取拼接
  let text = '', source = 'local';
  try {
    const { completeChat, chatReady, getConfig } = await import('../api.js?v=20261221131500');
    const acfg = await getConfig();
    // 省 token：每轮都会写一条「轮次」摘要，以前每轮都额外打一次 API；现在轮次只走本地抽取，AI 摘要留给手动 / 日 / 月 / 剧情
    if (chatReady(acfg) && ['日', '月', '手动总结', '剧情'].includes(kind)) {
      const instruction = kind === '日' ? '写成一段第一人称的当日日记，80字以内，口语化，只输出正文。'
        : kind === '月' ? '提炼这个月值得记住的事，写成一段简短的月度总结，100字以内，只输出正文。'
        : '把下面这段对话压缩成一句不超过 ' + cfg.digestLen + ' 字的中文摘要，只输出摘要本身，不要解释、不要引号。';
      const ai = await completeChat([
        { role: 'user', content: messages.filter(m => cleanText(m.content || '')).slice(-12).map(m => (m.role === 'user' ? '她' : m.role === 'assistant' ? 'TA' : '') + (m.role === 'user' || m.role === 'assistant' ? '：' : '') + cleanText(m.content || '')).join('\n') },
      ], { temperature: kind === '轮次' ? 0.3 : 0.55, maxTokens: 200, system: instruction });
      const got = cleanText(ai).slice(0, cfg.digestLen);
      if (got) { text = got; source = 'ai'; }
    }
  } catch (_) {}
  // 对方「摘要」口径：没 API 时走抽取式（按关系/约定/情绪/场景挑关键句），不再把消息 join 截取
  if (!text) { text = extractDigest(lines, cfg.digestLen); source = 'extract'; }
  const rec = { id: uid('digest'), personaId, kind, text, source, count: lines.length, createdAt: now() };
  await put('memoryDigests', rec);
  emit('sys-memory-digest', rec);
  return rec;
}
export const listDigests = (personaId) => byIndex('memoryDigests', 'personaId', personaId);

/** 对方「Embedding 语义检索」的本地等价：字符二元组 TF-IDF + 余弦。
 *  不再用固定维数计数哈希（换说法就失效），IDF 由全库文档频率现算，权重与场景标签参与打分。 */
const gramsOf = s => {
  const t = cleanText(s).replace(/[\s，。！？、,.!?「」『』：:]/g, '');
  const o = new Map();
  for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); o.set(g, (o.get(g) || 0) + 1); }
  return o;
};
function tfidfVectors(docs) {
  const gs = docs.map(gramsOf);
  const df = new Map();
  gs.forEach(g => g.forEach((_, k) => df.set(k, (df.get(k) || 0) + 1)));
  const N = Math.max(1, docs.length);
  return gs.map(g => {
    const v = {};
    g.forEach((tf, k) => { v[k] = (1 + Math.log(tf)) * Math.log(1 + N / (1 + (df.get(k) || 0))); });
    return v;
  });
}
function cos(a, b) {
  let d = 0, na = 0, nb = 0;
  for (const k in a) { d += a[k] * (b[k] || 0); na += a[k] * a[k]; }
  for (const k in b) nb += b[k] * b[k];
  return d / ((Math.sqrt(na) * Math.sqrt(nb)) || 1);
}

/** Embedding 语义检索：优先走 vector-api，没配置时走 TF-IDF 语义（不再是字符相似度兜底）。 */
export async function semanticSearch(personaId, query, topK = null) {
  const cfg = getCfg(); const k = topK || cfg.embedTopK;
  const rows = (await byIndex('coreMemories', 'personaId', personaId)) || [];
  let scored = null, engine = 'tfidf';
  try {
    const V = window.pbVector;
    const vcfg = await V?.getVecConfig?.();
    if (V?.vecReady?.(vcfg)) {
      const q = await V.embedOne?.(query);
      if (q) { scored = rows.map(r => ({ ...r, score: V.cosineSim?.(q, r.vec || []) ?? 0 })); engine = 'embedding'; }
    }
  } catch (_) { scored = null; }
  if (!scored) {
    const vs = tfidfVectors([query, ...rows.map(r => r.content || '')]);
    const qv = vs[0];
    scored = rows.map((r, i) => ({ ...r,
      score: 0.8 * cos(qv, vs[i + 1]) + 0.2 * similarity(query, r.content) + 0.05 * (r.weight || 1) }));
  }
  return scored.map(r => ({ ...r, engine })).sort((a, b) => b.score - a.score).slice(0, k);
}

/** 场景记忆：按场景标签存一段带画面的回忆。 */
export async function addScene(personaId, scene, text, meta = {}) {
  const rec = { id: uid('scene'), personaId, scene, text: cleanText(text), meta, createdAt: now() };
  await put('sceneMemories', rec); emit('sys-memory-scene', rec); return rec;
}
export const listScenes = (personaId) => byIndex('sceneMemories', 'personaId', personaId);

/** 便签墙记忆：短句贴到墙上，可置顶/着色。 */
export async function addSticky(personaId, text, { color = 'default', pinned = false } = {}) {
  const rec = { id: uid('sticky'), personaId, text: cleanText(text).slice(0, 80), color, pinned, createdAt: now() };
  await put('stickyNotes', rec); emit('sys-memory-sticky', rec); return rec;
}
export const listStickies = (personaId) => byIndex('stickyNotes', 'personaId', personaId);

/** 一次性把旧 memories 表折进新体系（迁移用）。 */
export async function migrateLegacyMemories() {
  const old = (await all('memories')) || [];
  let n = 0;
  for (const m of old) {
    const personaId = m.personaId || m.roleId || '';
    if (!personaId || !m.content) continue;
    await put('coreMemories', { id: `core_${m.id}`, personaId, category: m.category || '生活',
      content: cleanText(m.content), weight: 2, source: m.source || 'legacy',
      createdAt: m.createdAt || now(), updatedAt: now() });
    n++;
  }
  return n;
}
