// js/system/plugin-system.js —— 对方「聊天插件系统」口径合一
// 对照 chat-plugin-types / storage / hooks / loader / runtime / docs：
// apiVersion 1 · 插件=一段 ES Module 源码 · 方案 B 同环境执行 · hook 总线 transform(瀑布)/event(只读)
// 铁律：任何插件异常不得打断宿主；异步 transform 带超时；错误归因计数；连续失败自动禁用。
import { uid, now, kvGet, kvSet, put, all, del, emit, cleanText } from './base.js?v=20261222235500';

export const CHAT_PLUGIN_API_VERSION = 1;
export const PLUGINS_CHANGED_EVENT = 'chat-plugins-changed';
export const PLUGIN_ERROR_EVENT = 'chat-plugin-error';
export const PLUGIN_TOAST_EVENT = 'chat-plugin-toast';
export const PLUGIN_SLOTS_CHANGED_EVENT = 'chat-plugin-slots-changed';

export const TRANSFORM_POINTS = [
  'userBeforeSend', 'promptSystem', 'llmRequest', 'llmResponse', 'messageBeforePersist',
];
export const EVENT_POINTS = ['messageSent', 'messageReceived', 'chatOpened', 'chatClosed', 'prefsChanged'];
export const SLOT_NAMES = ['composer.extra', 'message.action', 'settings.row', 'panel.tab'];

export const CHAT_PLUGIN_EXAMPLE_MOOD = `export default {
  manifest: { id: 'mood-tag', name: '心情标记', version: '1.0.0', apiVersion: 1,
    description: '在消息落库前补一个心情标记', settings: [{ key: 'prefix', label: '前缀', type: 'text', default: '·' }] },
  hooks: {
    messageBeforePersist: (payload, ctx) => ({ ...payload, extra: { ...(payload.extra||{}), mood: ctx.getVar('mood') || '' } }),
  },
  on: { messageReceived: (p, ctx) => ctx.toast('收到：' + String(p.content||'').slice(0, 12)) },
};`;

export const CHAT_PLUGIN_FULL_DOC = [
  '// 聊天插件开发文档（apiVersion 1）',
  '// 插件 = 一段 ES Module 源码，export default 一个对象：',
  '// { manifest, hooks?, on?, settings?, slots?, start?, stop? }',
  '// manifest 必填：id / name / version / apiVersion(1) / description? / settings?[]',
  '// hooks 是 transform（瀑布式，上一插件输出进下一插件），可选返回新 payload：',
  '//   userBeforeSend({text,chatId}) → {text}',
  '//   promptSystem({system}) → {system}',
  '//   llmRequest({messages,system}) → {messages,system}',
  '//   llmResponse({text}) → {text}',
  '//   messageBeforePersist({id,content,role,extra}) → 同上对象',
  '// on 是 event（只读广播，返回值忽略）：messageSent / messageReceived / chatOpened / chatClosed / prefsChanged',
  '// ctx：getVar/setVar(共享变量)、getPluginData/setPluginData(私有桶)、setPromptFragment(持久提示词片段)、',
  '//     toast(文本)、settings(该插件用户设置)、log(文本)、safeMode(布尔)',
  '// 铁律：任何插件抛错/超时(1.5s)都不打断聊天；连续 3 次失败自动禁用并在错误日志里归因。',
  '// 安全模式：开启后只允许 event 与 event 只读，不执行 transform、不注册 slot。',
  '// 安装即明示：插件与宿主同环境执行（无沙盒），只装你信任的代码。',
  '', CHAT_PLUGIN_EXAMPLE_MOOD,
].join('\n');

const KEY = 'ai_phone_chat_plugins_v1';
const VAR_KEY = 'ai_phone_chat_plugin_vars_v1';
const DATA_KEY = 'ai_phone_chat_plugin_data_v1';
const FRAG_KEY = 'ai_phone_chat_plugin_fragments_v1';
const SAFE_KEY = 'ai_phone_chat_plugin_safe_mode';

export function loadChatPlugins() { return kvGet(KEY, []) || []; }
export function saveChatPlugins(list) { kvSet(KEY, list); emit(PLUGINS_CHANGED_EVENT, { list }); return list; }
export function getInstalledChatPlugin(id) { return loadChatPlugins().find(p => p.id === id) || null; }
export function isChatPluginSafeMode() { return !!kvGet(SAFE_KEY, false); }
export function setChatPluginSafeMode(on) { kvSet(SAFE_KEY, !!on); emit(PLUGINS_CHANGED_EVENT, {}); }

export function validateChatPluginManifest(m) {
  if (!m || typeof m !== 'object') return { ok: false, reason: '缺少 manifest' };
  if (m.apiVersion !== CHAT_PLUGIN_API_VERSION) return { ok: false, reason: 'apiVersion 必须为 ' + CHAT_PLUGIN_API_VERSION };
  for (const k of ['id', 'name', 'version']) if (!m[k] || typeof m[k] !== 'string') return { ok: false, reason: 'manifest.' + k + ' 缺失' };
  if (!/^[a-zA-Z0-9_-]{2,40}$/.test(m.id)) return { ok: false, reason: 'id 只能是字母数字下划线短横线' };
  return { ok: true };
}

export async function persistChatPlugin(code, manifest) {
  const v = validateChatPluginManifest(manifest);
  if (!v.ok) throw new Error(v.reason);
  const list = loadChatPlugins();
  const rec = { id: manifest.id, name: manifest.name, version: manifest.version, description: manifest.description || '',
    code, manifest, enabled: true, failures: 0, createdAt: now(), updatedAt: now() };
  const i = list.findIndex(p => p.id === rec.id);
  if (i >= 0) list[i] = { ...list[i], ...rec }; else list.push(rec);
  saveChatPlugins(list);
  await put('chatPlugins', rec);
  await loadChatPluginModule(rec.id);
  return rec;
}
export async function uninstallChatPlugin(id) {
  const list = loadChatPlugins().filter(p => p.id !== id); saveChatPlugins(list);
  try { await del('chatPlugins', id); } catch (_) {}
  modules.delete(id);
  const f = kvGet(FRAG_KEY, {}) || {}; delete f[id]; kvSet(FRAG_KEY, f);
  emit(PLUGIN_SLOTS_CHANGED_EVENT, {});
}
export function setChatPluginEnabled(id, on) {
  const list = loadChatPlugins(); const p = list.find(x => x.id === id); if (!p) return;
  p.enabled = !!on; p.failures = 0; p.updatedAt = now(); saveChatPlugins(list);
  if (!on) modules.delete(id);
}
export function updateChatPluginSettings(id, settings) {
  const list = loadChatPlugins(); const p = list.find(x => x.id === id); if (!p) return;
  p.settings = { ...(p.settings || {}), ...settings }; p.updatedAt = now(); saveChatPlugins(list);
}

// ---- 共享变量 / 持久提示词片段 / 私有数据桶 ----
export const getChatPluginVar = (k) => (kvGet(VAR_KEY, {}) || {})[k];
export function setChatPluginVar(k, v) { const o = kvGet(VAR_KEY, {}) || {}; o[k] = v; kvSet(VAR_KEY, o); }
export function unsetChatPluginVar(k) { const o = kvGet(VAR_KEY, {}) || {}; delete o[k]; kvSet(VAR_KEY, o); }
export function setChatPluginPromptFragment(id, text) { const f = kvGet(FRAG_KEY, {}) || {}; f[id] = String(text || ''); kvSet(FRAG_KEY, f); }
export function buildChatPluginPromptFragments() {
  const f = kvGet(FRAG_KEY, {}) || {}, enabled = new Set(loadChatPlugins().filter(p => p.enabled).map(p => p.id));
  return Object.entries(f).filter(([id, t]) => enabled.has(id) && String(t).trim()).map(([, t]) => String(t).trim()).join('\n');
}
export const readChatPluginData = (id, k, d = null) => ((kvGet(DATA_KEY, {}) || {})[id] || {})[k] ?? d;
export function writeChatPluginData(id, k, v) {
  const o = kvGet(DATA_KEY, {}) || {}; (o[id] ||= {})[k] = v; kvSet(DATA_KEY, o);
}

export async function loadChatPluginErrors() { return (await all('pluginLogs') || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); }
export async function clearChatPluginErrors() { for (const e of (await all('pluginLogs') || [])) await del('pluginLogs', e.id); }
export async function recordChatPluginLog(pluginId, message, phase = 'hook') {
  const e = { id: uid('plog'), pluginId, message: String(message || '').slice(0, 300), phase, createdAt: now() };
  try { await put('pluginLogs', e); } catch (_) {}
  emit(PLUGIN_ERROR_EVENT, e);
}

// ---- 加载器：Blob URL 动态 import（方案 B，同环境执行）----
const modules = new Map();
export async function loadChatPluginModule(id) {
  const p = getInstalledChatPlugin(id); if (!p || !p.enabled) return null;
  if (modules.has(id)) return modules.get(id);
  try {
    const url = URL.createObjectURL(new Blob([p.code], { type: 'text/javascript' }));
    const mod = await import(url);
    URL.revokeObjectURL(url);
    const obj = mod.default || mod;
    const v = validateChatPluginManifest(obj.manifest);
    if (!v.ok) throw new Error(v.reason);
    modules.set(id, obj); return obj;
  } catch (e) {
    await recordChatPluginLog(id, '加载失败：' + (e?.message || e), 'load');
    bumpFailure(id); return null;
  }
}
export async function installChatPluginFromCode(code) {
  // 先用 Blob import 读出 manifest 再落库，避免装进来一份不合规源码
  const url = URL.createObjectURL(new Blob([String(code || '')], { type: 'text/javascript' }));
  try {
    const mod = await import(url);
    const obj = mod.default || mod;
    const rec = await persistChatPlugin(String(code || ''), obj.manifest);
    emit(PLUGIN_SLOTS_CHANGED_EVENT, {});
    return rec;
  } finally { URL.revokeObjectURL(url); }
}

function bumpFailure(id) {
  const list = loadChatPlugins(); const p = list.find(x => x.id === id); if (!p) return;
  p.failures = (p.failures || 0) + 1;
  if (p.failures >= 3) { p.enabled = false; emit(PLUGIN_TOAST_EVENT, { text: '插件「' + p.name + '」连续失败已自动禁用' }); modules.delete(id); }
  saveChatPlugins(list);
}
function clearFailure(id) {
  const list = loadChatPlugins(); const p = list.find(x => x.id === id); if (!p || !p.failures) return;
  p.failures = 0; saveChatPlugins(list);
}

function buildCtx(id) {
  const p = getInstalledChatPlugin(id);
  return {
    pluginId: id, settings: p?.settings || {}, safeMode: isChatPluginSafeMode(),
    getVar: getChatPluginVar, setVar: setChatPluginVar, unsetVar: unsetChatPluginVar,
    setPromptFragment: (t) => setChatPluginPromptFragment(id, t),
    getPluginData: (k, d) => readChatPluginData(id, k, d),
    setPluginData: (k, v) => writeChatPluginData(id, k, v),
    toast: (t) => emit(PLUGIN_TOAST_EVENT, { text: String(t || '') }),
    log: (t) => recordChatPluginLog(id, t, 'log'),
  };
}
function withTimeout(p, ms = 1500) {
  return Promise.race([Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej(new Error('transform 超时')), ms))]);
}

/** transform 瀑布：每个插件独立 try/catch + 超时，异常只归因不影响宿主。 */
export async function runChatPluginTransform(point, payload) {
  if (!TRANSFORM_POINTS.includes(point) || isChatPluginSafeMode()) return payload;
  let out = payload;
  for (const p of loadChatPlugins().filter(x => x.enabled)) {
    const mod = await loadChatPluginModule(p.id); if (!mod) continue;
    const fn = mod.hooks?.[point]; if (typeof fn !== 'function') continue;
    try {
      const r = await withTimeout(fn(out, buildCtx(p.id)));
      if (r && typeof r === 'object') out = { ...out, ...r };
      clearFailure(p.id);
    } catch (e) { await recordChatPluginLog(p.id, point + '：' + (e?.message || e), point); bumpFailure(p.id); }
  }
  return out;
}
export function runChatPluginTransformSync(point, payload) {
  if (isChatPluginSafeMode()) return payload;
  let out = payload;
  for (const p of loadChatPlugins().filter(x => x.enabled)) {
    const mod = modules.get(p.id); const fn = mod?.hooks?.[point];
    if (typeof fn !== 'function') continue;
    try { const r = fn(out, buildCtx(p.id)); if (r && typeof r === 'object') out = { ...out, ...r }; }
    catch (e) { recordChatPluginLog(p.id, point + '：' + (e?.message || e), point); bumpFailure(p.id); }
  }
  return out;
}
/** event 只读广播：返回值一律忽略。 */
export function emitChatPluginEvent(point, payload) {
  if (!EVENT_POINTS.includes(point)) return;
  for (const p of loadChatPlugins().filter(x => x.enabled)) {
    const mod = modules.get(p.id); const fn = mod?.on?.[point];
    if (typeof fn !== 'function') continue;
    try { fn(payload, buildCtx(p.id)); } catch (e) { recordChatPluginLog(p.id, point + '：' + (e?.message || e), point); bumpFailure(p.id); }
  }
}
export function getChatPluginSlots() {
  if (isChatPluginSafeMode()) return [];
  const out = [];
  for (const p of loadChatPlugins().filter(x => x.enabled)) {
    const mod = modules.get(p.id);
    for (const s of (mod?.slots || [])) if (SLOT_NAMES.includes(s.name)) out.push({ pluginId: p.id, ...s });
  }
  return out;
}
export function getChatPluginHookBus() {
  return { runTransform: runChatPluginTransform, runTransformSync: runChatPluginTransformSync,
    emitEvent: emitChatPluginEvent, slots: getChatPluginSlots, fragments: buildChatPluginPromptFragments };
}
export async function bootChatPlugins() {
  for (const p of loadChatPlugins().filter(x => x.enabled)) await loadChatPluginModule(p.id);
  emit(PLUGIN_SLOTS_CHANGED_EVENT, {});
}
