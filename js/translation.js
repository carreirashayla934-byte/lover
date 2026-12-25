// 双语翻译：纯 JS + 复用设置页的大模型 API（本地运行，不连酒馆）。
// 模式A：用户中文 → 目标语言 → 以目标语言发送（气泡显示外语、灰字显示原文）
// 模式B：角色外语 → 后台译中文 → 存 message.translation → 气泡下灰字补上，可点击切换
// 防失控：5 秒超时 / 失败一律不阻塞；缓存走 IndexedDB translations 仓库。
import { kvGet, kvSet, get as dbGet, put as dbPut } from './store.js?v=20261225184500';
import { getConfig, chatReady } from './api.js?v=20261225184500';

// ---------- 配置 ----------
export const LANG_OPTIONS = [
  { code: 'ja', label: '日语', zh: '日语' },
  { code: 'ko', label: '韩语', zh: '韩语' },
  { code: 'en', label: '英语', zh: '英语' },
  { code: 'fr', label: '法语', zh: '法语' },
  { code: 'es', label: '西班牙语', zh: '西班牙语' },
];
export const langZh = (code) => (LANG_OPTIONS.find(x => x.code === code) || LANG_OPTIONS[0]).zh;
export const langLabel = (code) => (LANG_OPTIONS.find(x => x.code === code) || LANG_OPTIONS[0]).label;

const DEFAULTS = {
  transEnabled: false,   // 总开关
  transModeA: false,     // 用户中文 → 角色语言
  transModeB: false,     // 角色外语 → 中文
  transTargetLang: 'ja', // 全局目标语言
  transShowOriginal: true, // 用户气泡下灰字显示原始中文
};
export function getTransConfig() {
  const c = {};
  for (const [k, d] of Object.entries(DEFAULTS)) c[k] = kvGet(k, d);
  c.personaLangs = kvGet('transPersonaLangs', {}) || {};
  return c;
}
export const setTransConfig = (patch) => Promise.all(Object.entries(patch).map(([k, v]) => kvSet(k, v)));
// 每个角色可独立设置目标语言；没单独设就用全局
export function targetLangFor(personaId, cfg = getTransConfig()) {
  return cfg.personaLangs?.[personaId] || cfg.transTargetLang || 'ja';
}
export const modeAOn = (cfg = getTransConfig()) => !!(cfg.transEnabled && cfg.transModeA);
export const modeBOn = (cfg = getTransConfig()) => !!(cfg.transEnabled && cfg.transModeB);

// ---------- 语言检测 ----------
const RE_HIRA = /[\u3040-\u309f]/;          // 平假名
const RE_KATA = /[\u30a0-\u30ff\u31f0-\u31ff]/; // 片假名
const RE_HANGUL = /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/; // 谚文
const RE_HAN = /[\u4e00-\u9fff\u3400-\u4dbf]/;   // 汉字
const RE_LATIN = /[A-Za-zÀ-ÿ]/;
// 法/西常见词与变音符号（用于「拉丁字母且非英文常见词」的启发式）
const FR_HINT = /[éèêëàâçùûôîïœæ]|\b(je|tu|il|elle|nous|vous|ils|est|suis|es|pas|que|qui|avec|pour|dans|mais|très|bien|c'est|j'ai|merci|bonjour)\b/i;
const ES_HINT = /[ñ¿¡áíóúü]|\b(hola|gracias|pero|porque|con|para|que|muy|bien|está|estoy|eres|eres|mañana|adiós|vale|sí)\b/i;
const EN_COMMON = /\b(the|is|are|you|i|me|my|we|it|to|and|but|not|do|have|has|what|how|why|yes|no|ok|hello|hi|good|thanks|morning|night|today|really|so|just|can|will|don't|i'm|it's)\b/i;

/**
 * 简单判断语言：假名→日语、谚文→韩语、拉丁启发式→法/西/英、无法判断→'unknown'。
 * 纯中文（或短到没特征）返回 'zh'，模式A 才处理；模式B 只对非 zh/unknown 的外语翻译。
 */
export function detectLanguage(text) {
  const t = String(text || '').trim();
  if (!t) return 'unknown';
  if (RE_HIRA.test(t) || RE_KATA.test(t)) return 'ja';
  if (RE_HANGUL.test(t)) return 'ko';
  if (RE_LATIN.test(t)) {
    if (FR_HINT.test(t)) return 'fr';
    if (ES_HINT.test(t)) return 'es';
    if (EN_COMMON.test(t)) return 'en';
    // 拉丁字母但无英文常见词：按需求「可能是法语/西班牙语」，仍标 en 让模型自己识别，
    // 但不返回 unknown（否则模式B 直接跳过，就翻不了了）
    return 'en';
  }
  if (RE_HAN.test(t)) return 'zh';
  return 'unknown';
}
export const isForeign = (t) => { const l = detectLanguage(t); return l !== 'zh' && l !== 'unknown'; };

// 短词兜底词典（1-3 字常翻不准）。目前只有日语词条，其它语言跳过。
const SHORT_DICT = {
  ja: { '在吗': 'いる？', '好': 'いいよ', '嗯': 'うん', '哈哈': '笑える', '谢谢': 'ありがとう' },
};
export function shortDictLookup(text, to) {
  const t = String(text || '').trim();
  if (t.length > 3) return '';
  return SHORT_DICT[to]?.[t] || '';
}

// ---------- 缓存（IndexedDB translations 仓库）----------
const cacheKey = (text, from, to) => `${from}>${to}:${String(text).trim()}`;
async function cacheGet(key) {
  try { const row = await dbGet('translations', key); return row?.value || ''; } catch (_) { return ''; }
}
async function cacheSet(key, value) {
  try { await dbPut('translations', { key, value, createdAt: Date.now() }); } catch (_) {}
}

// ---------- API：复用设置页的 baseUrl / apiKey / model ----------
function endpoint(baseUrl) {
  const b = String(baseUrl || '').replace(/\/+$/, '');
  return /\/chat\/completions$/.test(b) ? b : `${b.replace(/\/v1$/, '')}/v1/chat/completions`;
}
function translatePrompt(text, from, to) {
  if (to === 'zh') {
    return `请将以下${langZh(from === 'unknown' ? 'en' : from)}翻译为中文，保持自然口语化。只输出翻译结果。原文：${text}`;
  }
  return `请将以下中文翻译为${langZh(to)}，保持语气自然，像日常聊天一样。只输出翻译结果，不要解释。原文：${text}`;
}
/**
 * 单次翻译 API 调用（prompt 与需求一致）。返回译文或 null。
 * 自带 5 秒超时；失败/超时都由调用方兜底，不抛错。
 */
export async function callTranslateAPI(text, from, to, { timeout = 5000, onLate = null } = {}) {
  const cfg = await getConfig();
  if (!chatReady(cfg)) return null;
  const work = (async () => {
    const res = await fetch(endpoint(cfg.baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'user', content: translatePrompt(text, from, to) }],
        temperature: 0.3,
        stream: false,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const out = String(data?.choices?.[0]?.message?.content || '').trim();
    // 清掉模型偶尔裹的 markdown / 代码块
    return out.replace(/^\s*```[\s\S]*?\n/, '').replace(/\s*```\s*$/, '').trim() || null;
  })();
  let timer;
  const timed = await Promise.race([
    work.catch(() => null),
    new Promise(r => { timer = setTimeout(() => r('__TIMEOUT__'), timeout); }),
  ]);
  clearTimeout(timer);
  if (timed === '__TIMEOUT__') {
    // 超时：不中断请求，让它在后台把译文补进缓存，下次相同文本直接命中。
    work.then(out => { if (out && out !== String(text).trim()) onLate?.(out); }).catch(() => {});
    return null;
  }
  return timed;
}

/**
 * 完整翻译出口：短词词典 → 缓存 → API → 写缓存。
 * 返回 '' 表示「翻不出」，调用方直接用原文、不阻塞。
 */
export async function translateText(text, from, to, opts = {}) {
  const t = String(text || '').trim();
  if (!t) return '';
  const dict = (from === 'zh' || from === 'unknown') ? shortDictLookup(t, to) : '';
  if (dict) return dict;
  const key = cacheKey(t, from, to);
  const cached = await cacheGet(key);
  if (cached) return cached;
  const out = await callTranslateAPI(t, from, to, { ...opts, onLate: (late) => cacheSet(key, late) });
  if (out && out !== t) { await cacheSet(key, out); return out; }
  return '';
}

/** 模式A：中文 → 目标语言。失败/超时返回原文，绝不阻塞发送。 */
export async function translateUserInput(text, to) {
  if (!isChineseEnough(text)) return String(text);
  const out = await translateText(text, 'zh', to);
  return out || String(text);
}
// 用户输入是否按「中文」处理：有汉字且不含假名/谚文/成片拉丁
function isChineseEnough(text) {
  const t = String(text || '').trim();
  if (!RE_HAN.test(t)) return false;
  if (RE_HIRA.test(t) || RE_KATA.test(t) || RE_HANGUL.test(t)) return false;
  const latin = (t.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  return latin <= Math.max(2, t.length * 0.2);
}

/** 模式B：外语 → 中文。无法判断语言 / 中文直接返回 ''。 */
export async function translateRoleReply(text) {
  const from = detectLanguage(text);
  if (from === 'zh' || from === 'unknown') return '';
  return translateText(text, from, 'zh');
}

// 供设置页/测试读取缓存命中统计
export async function translationCacheSize() {
  try { const { getAll } = await import('./store.js?v=20261225184500'); return (await getAll('translations')).length; }
  catch (_) { return 0; }
}
