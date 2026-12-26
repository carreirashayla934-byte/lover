// 数据层：所有 IndexedDB / localStorage 读写的唯一出入口。
// 铁律：App 里禁止直接操作原生 storage API，一律走这里。

const DB_NAME = 'mini-phone';
const DB_VER = 14;

// 对象仓库定义。新增数据仓库只改这里。
export const SCHEMA = {
  chats:    { keyPath: 'id', indexes: { updatedAt: 'updatedAt' } },
  messages: { keyPath: 'id', indexes: { chatId: 'chatId', createdAt: 'createdAt' } },
  notes:    { keyPath: 'id', indexes: { updatedAt: 'updatedAt' } },
  // 记忆条目：personaId 归属角色；category 关系/关键/剧情/生活/纪念日；source auto/manual/collect
  memories: { keyPath: 'id', indexes: { updatedAt: 'updatedAt', personaId: 'personaId', category: 'category' } },
  // 中期归档：每日归档 / 每月总结
  memlogs:  { keyPath: 'id', indexes: { personaId: 'personaId', createdAt: 'createdAt' } },
  // 向量记忆索引：id 与记忆条目 id 一致；vec 为浮点数组
  memvec:   { keyPath: 'id', indexes: { personaId: 'personaId' } },
  reminders:{ keyPath: 'id', indexes: { dueAt: 'dueAt', updatedAt: 'updatedAt' } },
  moments:  { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  personas: { keyPath: 'id', indexes: { updatedAt: 'updatedAt' } },
  worldbooks:{ keyPath: 'id', indexes: { updatedAt: 'updatedAt' } },
  // 用户面具：{ id, name, avatar(emoji 或 dataURL), description, createdAt }
  masks:    { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  // 正则组：一个组含多条规则（酒馆风格）{ id, name, desc, createdAt }
  regexGroups: { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  // 正则规则：AI 回复后本地 JS 清洗 { id, groupId, name, pattern, flags, replacement, enabled, scope }
  regexes:  { keyPath: 'id', indexes: { createdAt: 'createdAt', groupId: 'groupId' } },
  media:    { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  kv:       { keyPath: 'key' },
  // 双语翻译缓存：{ key:'zh>ja:原文', value:'译文', createdAt }
  translations: { keyPath: 'key', indexes: { createdAt: 'createdAt' } },
  // 角色状态面板：{ roleId, affection, anxiety, desire, possession, ... }
  characterStates: { keyPath: 'roleId' },

  // ===== 体系层 v9：以对方完整功能体系为基础重建的数据结构 =====
  // 状态链：任意自定义名数值，按角色 + 会话维护（对应 mergeStateValues / currentStateByCharacter）
  stateChains:   { keyPath: 'id', indexes: { roleId: 'roleId', sessionId: 'sessionId', updatedAt: 'updatedAt' } },
  // 「查手机」逐页数据：购物车/收藏/订单/外卖/帖子/音乐/通话/小红书，每页强制 innerThought 字段
  phonePages:    { keyPath: 'id', indexes: { roleId: 'roleId', page: 'page', updatedAt: 'updatedAt' } },
  // 记忆体系：核心记忆 / 场景记忆 / 便签墙 / 摘要
  coreMemories:  { keyPath: 'id', indexes: { personaId: 'personaId', weight: 'weight', updatedAt: 'updatedAt' } },
  sceneMemories: { keyPath: 'id', indexes: { personaId: 'personaId', scene: 'scene', createdAt: 'createdAt' } },
  stickyNotes:   { keyPath: 'id', indexes: { personaId: 'personaId', createdAt: 'createdAt' } },
  memoryDigests: { keyPath: 'id', indexes: { personaId: 'personaId', kind: 'kind', createdAt: 'createdAt' } },
  // 真群聊：会话 / 轮次调度 / 导演提示
  groupChats:    { keyPath: 'id', indexes: { updatedAt: 'updatedAt' } },
  groupTurns:    { keyPath: 'id', indexes: { groupId: 'groupId', createdAt: 'createdAt' } },
  // 群聊室消息（仿单聊气泡流）：每条带 speaker 角色名，自己发的 role=user
  groupMessages: { keyPath: 'id', indexes: { groupId: 'groupId', createdAt: 'createdAt' } },
  directorHints: { keyPath: 'id', indexes: { groupId: 'groupId', createdAt: 'createdAt' } },
  // 通话屏复用同一套状态值与内心独白
  callSessions:  { keyPath: 'id', indexes: { roleId: 'roleId', createdAt: 'createdAt' } },
  // 云端个人推送档案
  pushProfiles:  { keyPath: 'id', indexes: { roleId: 'roleId', updatedAt: 'updatedAt' } },

  // ===== 体系层 v11：按 float-yyk 源码补齐的本地表 =====
  // chat-plugin-storage：安装表 / 共享变量 / 提示词片段 / 私有数据 / 错误日志
  chatPlugins:   { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  pluginLogs:    { keyPath: 'id', indexes: { createdAt: 'createdAt', pluginId: 'pluginId' } },
  // chat-bubble-color-store：取色历史
  bubbleColorHistory: { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  // chat-drawing：共同画板快照 / 笔触轮次 / 评论
  drawingBoards:{ keyPath: 'id', indexes: { createdAt: 'createdAt', updatedAt: 'updatedAt' } },
  // chat-retry-versions：重试版本序列
  retryVersions:{ keyPath: 'id', indexes: { messageId: 'messageId', createdAt: 'createdAt' } },
  // chat-forward-types / chat-screenshot：转发卡片与长图
  forwardedChats:{ keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  // calendar-storage：周计划条目
  calendarItems:{ keyPath: 'id', indexes: { weekStart: 'weekStart', date: 'date', createdAt: 'createdAt' } },
  // widget-storage：小组件实例 / DIY 模板
  widgetInstances:{ keyPath: 'id', indexes: { page: 'page', createdAt: 'createdAt' } },
  // black-market：剧场 / 钱包 / 场景会话 / 投影
  blackMarketTheaters: { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  blackMarketScenes:   { keyPath: 'id', indexes: { theaterId: 'theaterId', createdAt: 'createdAt' } },
  // game-hall：内置游戏 / 状态 / 评论
  gameHallGames:  { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  gameHallComments:{ keyPath: 'id', indexes: { gameId: 'gameId', createdAt: 'createdAt' } },

  // ===== 体系层 v12：按 float-yyk 源码补齐的功能表 =====
  momentsComments:  { keyPath: 'id', indexes: { postId: 'postId', createdAt: 'createdAt' } },
  friendRequests:   { keyPath: 'id', indexes: { characterId: 'characterId', createdAt: 'createdAt' } },
  walletTransactions:{ keyPath: 'id', indexes: { kind: 'kind', createdAt: 'createdAt' } },
  mascotEvents:     { keyPath: 'id', indexes: { kind: 'kind', createdAt: 'createdAt' } },
  listeningRooms:   { keyPath: 'id', indexes: { sessionId: 'sessionId', createdAt: 'createdAt' } },
  shortcutCommands: { keyPath: 'id', indexes: { status: 'status', createdAt: 'createdAt' } },
  themePackages:    { keyPath: 'id', indexes: { createdAt: 'createdAt' } },
  diaryEntries:     { keyPath: 'id', indexes: { characterId: 'characterId', createdAt: 'createdAt' } },
  customApps:       { keyPath: 'id', indexes: { tag: 'tag', createdAt: 'createdAt' } },
  appMarketItems:   { keyPath: 'id', indexes: { appId: 'appId', createdAt: 'createdAt' } },
  yykAppItems:      { keyPath: 'id', indexes: { appId: 'appId', createdAt: 'createdAt' } },
  yykEngineCalls:  { keyPath: 'id', indexes: { engine: 'engine', createdAt: 'createdAt' } },
  // v14（2026-12-26）：TA 自己过日子的小事
  lifeEvents:      { keyPath: 'id', indexes: { roleId: 'roleId', at: 'at' } },
};

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      for (const [name, cfg] of Object.entries(SCHEMA)) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: cfg.keyPath });
          for (const [idx, key] of Object.entries(cfg.indexes || {})) {
            store.createIndex(idx, key, { unique: false });
          }
          // v5：regexes 新增 groupId 索引后，把旧规则归到一个默认组
          if (name === 'regexGroups' && e.oldVersion < 5) {
            const gid = (crypto.randomUUID ? crypto.randomUUID() : `g-${Date.now()}`);
            store.add({ id: gid, name: '默认组', desc: '', createdAt: Date.now() });
            if (db.objectStoreNames.contains('regexes')) {
              const rs = e.target.transaction.objectStore('regexes');
              rs.openCursor().onsuccess = (ev) => {
                const c = ev.target.result;
                if (c) { const v = c.value; if (!v.groupId) c.update({ ...v, groupId: gid }); c.continue(); }
              };
            }
          }
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('数据库升级被其他标签页阻塞'));
  });
  return dbPromise;
}

function tx(storeNames, mode, fn) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(storeNames, mode);
    const stores = storeNames.length === 1 ? t.objectStore(storeNames[0]) : storeNames.map(n => t.objectStore(n));
    let out;
    try { out = fn(stores, t); } catch (err) { reject(err); return; }
    t.oncomplete = () => {
      // 关键：out 是 IDBRequest 时永远取它的 .result（哪怕 undefined）。
      // get() 未命中时 result 就是 undefined，必须原样返回；
      // 旧写法 `out.result !== undefined ? out.result : out` 会把整个 request 对象
      // 当数据返回（序列化成 {}），导致 getState 等 `if (x)` 判空失效——
      // 新角色没有状态记录时误判为"已有状态"，不再播种种子，面板显示全 0。
      const isReq = (typeof IDBRequest !== 'undefined' && out instanceof IDBRequest)
        || (out && typeof out === 'object' && 'readyState' in out && 'transaction' in out && 'result' in out);
      resolve(isReq ? out.result : out);
    };
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('事务中止'));
  }));
}

// ---------- 通用 CRUD ----------
export const getAll = (store) => tx([store], 'readonly', s => s.getAll());
export const get = (store, key) => tx([store], 'readonly', s => s.get(key));
export const put = (store, value) => tx([store], 'readwrite', s => s.put(value));
export const del = (store, key) => tx([store], 'readwrite', s => s.delete(key));
export const clear = (store) => tx([store], 'readwrite', s => s.clear());

// 按索引取
export function getByIndex(store, index, value) {
  return tx([store], 'readonly', s => s.index(index).getAll(value));
}

// 批量写入（一次事务）
export function putMany(store, values) {
  return tx([store], 'readwrite', s => { values.forEach(v => s.put(v)); });
}

// ---------- 轻量键值：IndexedDB + localStorage 双写 ----------
const LS_PREFIX = 'mp:';

export function kvGet(key, fallback = null) {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (raw !== null) return JSON.parse(raw);
  } catch (_) {}
  return fallback;
}

export function kvSet(key, value) {
  try { localStorage.setItem(LS_PREFIX + key, JSON.stringify(value)); } catch (_) {}
  return put('kv', { key, value });
}

export async function kvAll() {
  const rows = await getAll('kv');
  const out = {};
  rows.forEach(r => { out[r.key] = r.value; });
  // localStorage 兜底（DB 尚未同步时）
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) {
        const key = k.slice(LS_PREFIX.length);
        if (!(key in out)) out[key] = JSON.parse(localStorage.getItem(k));
      }
    }
  } catch (_) {}
  return out;
}

// ---------- 媒体（Blob）----------
export async function saveMedia(blob, name = '', type = blob.type || 'application/octet-stream') {
  const id = uid();
  await put('media', { id, blob, name, type, createdAt: Date.now() });
  return id;
}
export const getMedia = (id) => get('media', id);

// ---------- 工具 ----------
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

// 首次使用自动生成默认面具（只建一次，由 kv 标记控制；删除后不重建）
export async function ensureDefaultMask() {
  if (kvGet('defaultMaskSeeded', false)) return;
  const masks = await getAll('masks');
  if (!masks.length) {
    const id = uid();
    await put('masks', {
      id, name: '我', avatar: '',
      age: '', netName: '', bg: '', description: '', createdAt: Date.now(),
    });
    if (!kvGet('activeMaskId', '')) await kvSet('activeMaskId', id);
  }
  await kvSet('defaultMaskSeeded', true);
}

// ---------- 备份：导出 / 导入 / 统计 ----------
// 所有「纯数据」仓库（不含 media / kv），导出导入统计共用
function __safeBus(t, d) { try { window.dispatchEvent(new CustomEvent(t, { detail: d })); } catch (_) {} }
export const DATA_STORES = ['chats','messages','notes','memories','memlogs','memvec','reminders','moments','personas','worldbooks','masks','regexes','regexGroups','characterStates',
  'stateChains','phonePages','coreMemories','sceneMemories','stickyNotes','memoryDigests','groupChats','groupTurns','groupMessages','directorHints','callSessions','pushProfiles',
  'chatPlugins','pluginLogs','bubbleColorHistory','drawingBoards','retryVersions','forwardedChats','calendarItems','widgetInstances',
  'blackMarketTheaters','blackMarketScenes','gameHallGames','gameHallComments',
  'momentsComments','friendRequests','walletTransactions','mascotEvents','listeningRooms',
  'shortcutCommands','themePackages','diaryEntries','customApps','appMarketItems','yykAppItems','yykEngineCalls','lifeEvents'];


// ---------- 备份「不含多媒体」（2026-12-26）----------
// 记录里内嵌的大块 data: 图片 / 音频（聊天图片、相册、壁纸、铃声…）换成占位符，头像（字段名含 avatar，400KB 内）保留。
// 导入时遇到占位符：本机已有同一条记录就沿用本机的那份，没有才留空 —— 不会把本机已有的图片冲掉。
export const MEDIA_OMIT = '[[媒体已省略]]';
const BIG = 30 * 1024, AVATAR_MAX = 400 * 1024;
function stripDeep(v, key = '') {
  if (typeof v === 'string') {
    if (v.startsWith('data:') && v.length > BIG && !(/avatar/i.test(key) && v.length <= AVATAR_MAX)) return MEDIA_OMIT;
    return v;
  }
  if (Array.isArray(v)) return v.map(x => stripDeep(x, key));
  if (v && typeof v === 'object' && !(v instanceof Blob)) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = stripDeep(x, k); return o; }
  return v;
}
function hasOmit(v) { return typeof v === 'string' ? v === MEDIA_OMIT : Array.isArray(v) ? v.some(hasOmit) : (v && typeof v === 'object') ? Object.values(v).some(hasOmit) : false; }
function fillOmit(v, old) {
  if (v === MEDIA_OMIT) return typeof old === 'string' ? old : '';
  if (Array.isArray(v)) return v.map((x, i) => fillOmit(x, Array.isArray(old) ? old[i] : undefined));
  if (v && typeof v === 'object' && !(v instanceof Blob)) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = fillOmit(x, old && typeof old === 'object' ? old[k] : undefined); return o; }
  return v;
}
export function stripMediaData(data) { const out = {}; for (const [k, v] of Object.entries(data)) out[k] = k === 'media' ? [] : stripDeep(v, k); out.mediaOmitted = true; return out; }

export async function exportData() {
  const entries = await Promise.all(DATA_STORES.map(async s => [s, await getAll(s)]));
  const data = Object.fromEntries(entries);
  data.kv = await kvAll();
  const mediaRows = await getAll('media');
  const media = [];
  for (const m of mediaRows) {
    const dataUrl = await blobToDataUrl(m.blob);
    media.push({ id: m.id, name: m.name, type: m.type, createdAt: m.createdAt, dataUrl });
  }
  data.media = media;
  return {
    format: 'mini-phone-backup',
    version: 2,
    exportedAt: Date.now(),
    data,
  };
}

export async function importData(payload, { merge = true, stores = null, includeKv = true, includeMedia = true } = {}) {
  if (!payload || payload.format !== 'mini-phone-backup') throw new Error('不是有效的小手机备份文件');
  const d = payload.data || {};
  // 兼容不含 characterStates 的老备份：导入后直接「重新开始新生成」，
  // 由角色状态模块按备份里的人设/会话播种干净起点，不再保留旧 0 值或空表。
  const only = Array.isArray(stores) ? stores : DATA_STORES;
  const legacyNoState = !Array.isArray(d.characterStates);
  if (legacyNoState) d.characterStates = [];
  if (!merge) {
    await Promise.all([...only, 'media', 'kv'].map(s => clear(s)));
  }
  const pick = (arr) => Array.isArray(arr) ? arr : [];
  if (d.mediaOmitted) {
    // 不含多媒体的备份：占位符沿用本机已有的那份
    for (const s of only) {
      const rows = pick(d[s]); if (!rows.some(hasOmit)) continue;
      let old = []; try { old = await getAll(s); } catch (_) {}
      const byId = new Map(old.map(r => [r?.id ?? r?.key, r]));
      d[s] = rows.map(r => hasOmit(r) ? fillOmit(r, byId.get(r?.id ?? r?.key)) : r);
    }
    if (d.kv) for (const [k, v] of Object.entries(d.kv)) if (hasOmit(v)) d.kv[k] = fillOmit(v, kvGet(k, null));
  }
  await Promise.all(only.map(s => putMany(s, pick(d[s]))));
  if (includeKv) for (const [k, v] of Object.entries(d.kv || {})) await kvSet(k, v);
  if (includeMedia) for (const m of pick(d.media)) {
    if (!m.dataUrl && !m.blob) continue;
    const blob = m.blob || await dataUrlToBlob(m.dataUrl);
    await put('media', { id: m.id, blob, name: m.name, type: m.type, createdAt: m.createdAt });
  }
  if (legacyNoState) {
    // 由 character-state.js 启动时注册的函数执行（静态 import 会成环，故用全局注册表），
    // 单文件打包时不会形成循环依赖；状态模块不可用时不影响导入主流程。
    try {
      await window.__pbReseedStates?.(d);
      __safeBus('pb:data-imported', { reseeded: true });
    } catch (_) { /* 静默降级：导入主流程照常完成 */ }
  }
}

export async function stats() {
  const entries = await Promise.all(DATA_STORES.map(async s => [s, (await getAll(s)).length]));
  const media = (await getAll('media')).length;
  return Object.fromEntries([...entries, ['media', media]]);
}

// ---------- 空间占用统计 ----------
// 估算每个仓库的字节数（结构化克隆后近似 JSON 体积），供数据管理页展示。
export function estimateBytes(value) {
  try {
    if (value instanceof Blob) return value.size;
    if (typeof value === 'string') return value.length * 2;
    return new Blob([JSON.stringify(value)]).size;
  } catch (_) { return 0; }
}

// 返回 { [store]: { bytes, count } } 以及 total。可选只统计部分仓库。
export async function usageByStore(storeNames = null) {
  const names = storeNames || [...DATA_STORES, 'media', 'kv'];
  const out = {};
  let total = 0;
  for (const name of names) {
    let rows;
    try { rows = await getAll(name); } catch (_) { rows = []; }
    let bytes = 0;
    for (const r of rows) bytes += estimateBytes(name === 'media' ? r.blob : r.value !== undefined ? r.value : r);
    out[name] = { bytes, count: rows.length };
    total += bytes;
  }
  return { stores: out, total };
}

// 整合导出：所有数据 + kv 写进 data.json，媒体原样放进 media/（不转 base64），打成 zip
export async function exportZip({ includeMedia = true } = {}) {
  const { makeZip } = await import('./system/zip.js?v=20261226164338');
  const entries = await Promise.all(DATA_STORES.map(async s => [s, await getAll(s)]));
  const data = Object.fromEntries(entries);
  data.kv = await kvAll();
  const files = [], media = [];
  if (includeMedia) for (const m of await getAll('media')) {
    if (!m.blob) continue;
    const path = `media/${m.id}`;
    files.push({ name: path, data: new Uint8Array(await m.blob.arrayBuffer()) });
    media.push({ id: m.id, name: m.name, type: m.type || m.blob.type || '', createdAt: m.createdAt, path });
  }
  data.media = media;
  const payload = { format: 'mini-phone-backup', version: 3, packed: 'zip', exportedAt: Date.now(), data: includeMedia ? data : stripMediaData(data) };
  return makeZip([{ name: 'data.json', data: JSON.stringify(payload) }, ...files]);
}
/** 读 .zip 或 .json 备份文件，返回可交给 importData 的对象（zip 里的媒体还原成 dataUrl 以外的 blob） */
export async function readBackupFile(file) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (head[0] === 0x50 && head[1] === 0x4b) {
    const { readZip } = await import('./system/zip.js?v=20261226164338');
    const z = await readZip(file);
    const j = z.get('data.json'); if (!j) throw new Error('zip 里没有 data.json');
    const payload = JSON.parse(new TextDecoder().decode(j));
    for (const m of (payload.data?.media || [])) { const b = m.path && z.get(m.path); if (b) m.blob = new Blob([b], { type: m.type || '' }); }
    return payload;
  }
  return JSON.parse(await file.text());
}

// 按模块导出：stores 为要导出的仓库名数组，includeMedia 决定是否含媒体 Blob。
// 返回与 exportData 相同格式的备份对象。
export async function exportModules(stores, { includeMedia = true } = {}) {
  const picked = stores.filter(s => s !== 'media' && s !== 'kv' && DATA_STORES.includes(s));
  const entries = await Promise.all(picked.map(async s => [s, await getAll(s)]));
  const data = Object.fromEntries(entries);
  data.kv = await kvAll();
  if (includeMedia) {
    const mediaRows = await getAll('media');
    const media = [];
    for (const m of mediaRows) {
      const dataUrl = await blobToDataUrl(m.blob);
      media.push({ id: m.id, name: m.name, type: m.type, createdAt: m.createdAt, dataUrl });
    }
    data.media = media;
  }
  return { format: 'mini-phone-backup', version: 2, exportedAt: Date.now(), data: includeMedia ? data : stripMediaData(data) };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
function dataUrlToBlob(dataUrl) {
  return fetch(dataUrl).then(r => r.blob());
}
