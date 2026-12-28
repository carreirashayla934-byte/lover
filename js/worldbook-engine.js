// 世界书引擎：两级数据（世界书 → 条目）+ 关键词触发注入。
// 数据全部走 store.js。UI 在 apps/worldbook.js，注入在 buildWorldSegments()。
import * as store from './store.js?v=20261228124506';

const STORE = 'worldbooks';
const MIGRATED_KEY = 'wb:twoLevelMigrated';

// 旧版扁平条目 → 新版世界书：把每条旧条目包成一本世界书里的一个条目（一次性迁移）
export async function migrateIfNeeded() {
  if (store.kvGet(MIGRATED_KEY, false)) return;
  const all = await store.getAll(STORE);
  const legacy = all.filter(x => x && !Array.isArray(x.entries));
  if (legacy.length) {
    const now = Date.now();
    const entryFromLegacy = (e) => ({
      id: e.id || store.uid(),
      title: e.title || '未命名条目',
      keywords: Array.isArray(e.keywords) ? e.keywords : [],
      content: e.content || '',
      trigger: 'green', position: 'before', depth: 2, order: 0,
      probability: 100, recursive: false,
    });
    // 把旧条目按 keywords 汇总到一本「我的世界书」
    const book = {
      id: store.uid(), name: '我的世界书', enabled: true, personaIds: [],
      entries: legacy.map(entryFromLegacy),
      createdAt: now, updatedAt: now,
    };
    await store.put(STORE, book);
    for (const e of legacy) await store.del(STORE, e.id);
  }
  await store.kvSet(MIGRATED_KEY, true);
}

export async function getAllBooks() {
  await migrateIfNeeded();
  const all = await store.getAll(STORE);
  return all.filter(x => x && Array.isArray(x.entries))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export const newBook = (name = '未命名世界书') => ({
  id: store.uid(), name, enabled: true, personaIds: [], entries: [],
  createdAt: Date.now(), updatedAt: Date.now(),
});

export const newEntry = () => ({
  id: store.uid(), title: '', keywords: [], content: '',
  trigger: 'green', position: 'before', depth: 2, order: 0,
  probability: 100, recursive: false,
});

// 关键词切分：兼容中英文逗号、空格分隔
export function parseKeywords(str = '') {
  return String(str).split(/[,，、\s]+/).map(s => s.trim()).filter(Boolean);
}

/* 从世界书条目正文里自动识别注入参数 KEY。
   兼容从酒馆等地方复制来的条目，正文里常写着形如：
     [depth: 4] / depth=4 / 深度：4
     position: after / 位置：之后 / 位置:前
     probability: 80 / prob=80 / 优先率：80 / probability:0.8
     order: 2 / 顺序:2
     key: 爱,喜欢 / 关键词：猫
   识别到哪个字段就返回哪个字段，没识别到的不返回（调用方保留原值）。
   匹配要求 key 后紧跟 : / ： / =，值取到换行或中英文逗号/分号/右方括号为止。 */
export function parseInjectKeys(raw = '') {
  const text = String(raw || '');
  const out = {};

  function val(keys) {
    for (const k of keys) {
      const re = new RegExp('(?:^|[^A-Za-z])' + k + '\\s*[:：=]\\s*([^\\n,，;；\\]]{1,60})', 'i');
      const m = text.match(re);
      if (m) return m[1].trim();
    }
    return '';
  }

  // 深度 → 非负整数
  const dRaw = val(['depth', '深度']);
  if (dRaw) {
    const dm = dRaw.match(/\d+/);
    if (dm) out.depth = Math.max(0, Math.min(9999, parseInt(dm[0], 10)));
  }

  // 插入位置 → before / after
  const pRaw = val(['position', 'pos', '位置']);
  if (pRaw) {
    const s = pRaw.toLowerCase();
    if (/\bafter\b|之后|后面|后方|后\b|next|\b1\b/.test(s)) out.position = 'after';
    else if (/\bbefore\b|之前|前面|前方|前\b|prev|\b0\b/.test(s)) out.position = 'before';
  }

  // 优先率/概率 → 0~100；0.x 小数视为比例换算成百分比
  const prRaw = val(['probability', 'prob', '概率', '优先率']);
  if (prRaw) {
    const pm = prRaw.match(/\d+(?:\.\d+)?/);
    if (pm) {
      let n = parseFloat(pm[0]);
      if (n >= 0 && n <= 1 && pm[0].indexOf('.') >= 0) n = Math.round(n * 100);
      out.probability = Math.max(0, Math.min(100, Math.round(n)));
    }
  }

  // 顺序 → 整数
  const oRaw = val(['order', '顺序']);
  if (oRaw) {
    const om = oRaw.match(/-?\d+/);
    if (om) out.order = parseInt(om[0], 10);
  }

  // 关键词 → 数组（取到行尾，因为关键词本身就是逗号分隔的）
  let kRaw = '';
  for (const k of ['keywords', 'keyword', 'key', '关键词']) {
    const re = new RegExp('(?:^|[^A-Za-z])' + k + '\\s*[:：=]\\s*([^\\n\\]]{1,120})', 'i');
    const m = text.match(re);
    if (m) { kRaw = m[1].trim(); break; }
  }
  if (kRaw) {
    const kws = parseKeywords(kRaw.replace(/^[\[\(]|[\]\)\]]$/g, ''));
    if (kws.length) out.keywords = kws;
  }

  return out;
}

// 命中判定：任关键词出现在文本里（大小写不敏感）
function hits(entry, text) {
  const keys = (entry.keywords || []).map(k => String(k).toLowerCase()).filter(Boolean);
  if (!keys.length) return false;
  const t = String(text).toLowerCase();
  return keys.some(k => t.includes(k));
}

/**
 * 构造世界书注入分段。
 * @param {object} opts
 *   - text 用户最新消息
 *   - recentTexts 最近 N 条聊天记录文本数组
 *   - personaId 当前角色 id（用于按角色过滤绑定的世界书）
 * @returns {{before: string, after: string, debug?: object}}
 */
export async function buildWorldSegments({ text = '', recentTexts = [], personaId = '' } = {}) {
  const books = await getAllBooks();
  // 只取启用的书；personaIds 为空=对所有角色生效，非空则必须包含当前角色
  const active = books.filter(b => {
    if (b.enabled === false) return false;
    const bind = Array.isArray(b.personaIds) ? b.personaIds : [];
    if (!bind.length) return true;
    return !!personaId && bind.includes(personaId);
  });
  if (!active.length) return { before: '', after: '' };

  // 展开所有条目，带上所属书名
  const entries = [];
  active.forEach(b => (b.entries || []).forEach(e => { if (e && e.enabled !== false) entries.push({ ...e, _book: b.name }); }));
  if (!entries.length) return { before: '', after: '' };

  const scanText = [text, ...(recentTexts || [])].filter(Boolean).join('\n');
  const lower = String(scanText).toLowerCase();

  // 命中集合：蓝灯常驻；绿灯看关键词（最新消息 + 最近聊天 + 已注入正文的递归扫描）
  const selected = new Set();
  const queue = [];

  // 1) 蓝灯：无视关键词，直接候选
  entries.forEach((e, i) => { if (e.trigger === 'blue') queue.push(i); });
  // 2) 绿灯：初始命中
  entries.forEach((e, i) => { if (e.trigger !== 'blue' && hits(e, lower)) queue.push(i); });

  // 3) 递归扫描：处理队列，注入正文里的关键词可连带触发其它绿灯条目（防循环）
  let guard = 0;
  const visited = new Set();
  while (queue.length && guard++ < 200) {
    const i = queue.shift();
    if (visited.has(i)) continue;
    visited.add(i);
    const e = entries[i];
    // 概率判定（蓝灯固定 100%）
    const prob = e.trigger === 'blue' ? 100 : Math.max(0, Math.min(100, Number(e.probability ?? 100)));
    if (Math.random() * 100 > prob) continue;
    selected.add(i);
    // 递归：用该条目正文继续扫其它绿灯
    if (e.recursive && e.content) {
      const body = String(e.content).toLowerCase();
      entries.forEach((o, j) => {
        if (visited.has(j) || o.trigger === 'blue') return;
        if (hits(o, body)) queue.push(j);
      });
    }
  }

  if (!selected.size) return { before: '', after: '' };

  // 按 position 分组，组内按 depth 降序、order 升序
  const take = (position) => [...selected]
    .map(i => entries[i])
    .filter(e => (e.position || 'before') === position)
    .sort((a, b) => (Number(b.depth) || 0) - (Number(a.depth) || 0) || (Number(a.order) || 0) - (Number(b.order) || 0));

  const beforeList = take('before');
  const afterList = take('after');
  const fmt = (label, list) => list.length
    ? `【世界书 · ${label}】\n` + list.map(e => `〔${e.title || '未命名'}〕\n${e.content || ''}`).join('\n\n')
    : '';

  return {
    before: fmt('角色设定前', beforeList),
    after: fmt('角色设定后', afterList),
  };
}

// 向后兼容：旧的单一上下文调用（返回合并文本）
export async function buildWorldContext(text = '', personaId = '') {
  const seg = await buildWorldSegments({ text, personaId });
  return [seg.before, seg.after].filter(Boolean).join('\n\n');
}

// 2026-12-28 用户：新加的世界书全局都要生效 → 主动消息、TA过日子、焦虑连发、群聊也接上。
// 返回合并好的一段文本（before 在前、after 在后），没有命中返回 ''。
export async function worldTextFor(personaId = '', recentTexts = []) {
  try { const seg = await buildWorldSegments({ text: '', recentTexts, personaId }); return [seg.before, seg.after].filter(Boolean).join('\n\n'); }
  catch (_) { return ''; }
}
