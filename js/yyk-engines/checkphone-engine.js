// 查手机引擎对齐层 —— 对照 float-yyk/lib/checkphone-engine.ts（356KB / 30 个导出）
// 真实导出名、真实提示词常量、逐页生成协议；请求走 api-client（服务端在线）/ 本地 LLM（离线）。
import { ENGINE_CONTRACTS, CONSTS } from './contracts.js?v=20261221205500';
import { uid, now, put, all, cleanText, emit } from '../system/base.js?v=20261221205500';
import { call } from '../api-client.js?v=20261221205500';
const C = ENGINE_CONTRACTS['checkphone-engine'];
export const CHECKPHONE_MANIFEST_OPTIONAL_POOL_TEXT = CONSTS['checkphone-engine.CHECKPHONE_MANIFEST_OPTIONAL_POOL_TEXT'] || '';
export const CHECKPHONE_PAGE_NAMES = ["Douyin", "Instagram", "Notes", "Email", "Takeout", "Telegram", "Steam", "Reddit", "X", "Youtube", "Bilibili", "Messages", "Browser", "Photos", "Chat", "Assets", "Phone", "Shopping", "Music", "Douban", "Xiaohongshu", "Weibo", "Reading"];

/** 源码 generateCheckPhoneManifest 等价：产出本轮可选页池。 */
export async function generateCheckPhoneManifest(characterId = '', opts = {}) {
  const pool = (CHECKPHONE_MANIFEST_OPTIONAL_POOL_TEXT.match(/[\u4e00-\u9fa5A-Za-z]+/g) || []).slice(0, 24);
  const manifest = { characterId, pages: pool.length ? pool : CHECKPHONE_PAGE_NAMES,
    refreshedAt: now(), source: opts.source || 'engine' };
  await put('phonePages', { id: uid('cpm'), roleId: characterId, page: '__manifest__',
    text: JSON.stringify(manifest), innerThought: '我把这一轮要看的页面列好了。', updatedAt: now() });
  emit('yyk-checkphone-manifest', manifest);
  return manifest;
}
export const formatCheckPhoneManifestSummary = (manifest) =>
  '可选页 ' + ((manifest?.pages || []).length) + ' 个：' + (manifest?.pages || []).slice(0, 8).join('、');
export async function previewCheckPhonePromptPayload(page, characterId = '') {
  return { page, characterId, system: buildPagePrompt(page), preview: true, len: buildPagePrompt(page).length };
}
export function buildPagePrompt(page) {
  return '【查手机·逐页生成】当前页：' + page + '。\n' +
    '用角色第一人称写这一页的真实内容（条目/记录/帖子），再写一句 20 字内的 innerThought。\n' +
    '只输出 JSON：{"items":[...],"innerThought":"..."}。不要旁白、不要解释系统。';
}
/** 容错解析：代码块 / 全角括号 / 漏闭合 / 裸文本。 */
export function parseShoppingBlockPayload(text) {
  let t = cleanText(text).replace(/```[a-z]*\s*([\s\S]*?)```/g, '$1');
  let o = {};
  const js = extractObject(t);
  if (js) { try { o = JSON.parse(js); } catch (_) {} }
  const items = Array.isArray(o.items) ? o.items : (Array.isArray(o) ? o : []);
  return { ok: true, items, innerThought: cleanText(o.innerThought || o.thought || '').slice(0,80), raw: t.slice(0,400) };
}
/** 括号计数取最外层 JSON（源码 checkphone-json-repair 口径：非贪婪正则会被嵌套对象截断） */
function extractObject(t) {
  const i = String(t||'').indexOf('{'); if (i < 0) return '';
  let d = 0, instr = false, esc = false;
  for (let k = i; k < t.length; k++) {
    const c = t[k];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"') { instr = !instr; continue; }
    if (instr) continue;
    if (c === '{') d++;
    else if (c === '}') { d--; if (!d) return t.slice(i, k + 1); }
  }
  return '';
}
export function normalizeShoppingPayload(payload) {
  const p = parseShoppingBlockPayload(typeof payload === 'string' ? payload : JSON.stringify(payload || {}));
  return { items: p.items.map(x => typeof x === 'string' ? { name: x } : (x || {})), innerThought: p.innerThought };
}
/** 统一逐页生成：真发 LLM（服务端在线走 /api/tool-proxy），落 phonePages，回填 innerThought。 */
async function generatePage(page, characterId = '', opts = {}) {
  const prompt = buildPagePrompt(page);
  let raw = '';
  const api = await call('/api/tool-proxy', { method: 'POST', body: { prompt, page, characterId, kind: 'checkphone' } });
  if (api.ok && api.data?.text) raw = api.data.text;
  if (!raw) {
    try { const { generateForApp } = await import('../system/app-engine.js?v=20261221205500');
      raw = (await generateForApp({ system: prompt, userText: '生成 ' + page + ' 页', expect: 'text' })).raw || '';
    } catch (_) {}
  }
  const parsed = parseShoppingBlockPayload(raw);
  const rec = { id: uid('cpp'), roleId: characterId, page, text: parsed.raw,
    items: parsed.items, innerThought: parsed.innerThought || '这一页我自己也翻过好几遍。',
    source: opts.source || (api.via === 'api' ? 'api' : 'local'), createdAt: now(), updatedAt: now() };
  await put('phonePages', rec);
  emit('yyk-checkphone-page', rec);
  return rec;
}
export const generateCheckPhoneDouyin = (characterId, opts) => generatePage("douyin", characterId, opts);
export const generateCheckPhoneInstagram = (characterId, opts) => generatePage("instagram", characterId, opts);
export const generateCheckPhoneNotes = (characterId, opts) => generatePage("notes", characterId, opts);
export const generateCheckPhoneEmail = (characterId, opts) => generatePage("email", characterId, opts);
export const generateCheckPhoneTakeout = (characterId, opts) => generatePage("takeout", characterId, opts);
export const generateCheckPhoneTelegram = (characterId, opts) => generatePage("telegram", characterId, opts);
export const generateCheckPhoneSteam = (characterId, opts) => generatePage("steam", characterId, opts);
export const generateCheckPhoneReddit = (characterId, opts) => generatePage("reddit", characterId, opts);
export const generateCheckPhoneX = (characterId, opts) => generatePage("x", characterId, opts);
export const generateCheckPhoneYoutube = (characterId, opts) => generatePage("youtube", characterId, opts);
export const generateCheckPhoneBilibili = (characterId, opts) => generatePage("bilibili", characterId, opts);
export const generateCheckPhoneMessages = (characterId, opts) => generatePage("messages", characterId, opts);
export const generateCheckPhoneBrowser = (characterId, opts) => generatePage("browser", characterId, opts);
export const generateCheckPhonePhotos = (characterId, opts) => generatePage("photos", characterId, opts);
export const generateCheckPhoneChat = (characterId, opts) => generatePage("chat", characterId, opts);
export const generateCheckPhoneAssets = (characterId, opts) => generatePage("assets", characterId, opts);
export const generateCheckPhonePhone = (characterId, opts) => generatePage("phone", characterId, opts);
export const generateCheckPhoneShopping = (characterId, opts) => generatePage("shopping", characterId, opts);
export const generateCheckPhoneMusic = (characterId, opts) => generatePage("music", characterId, opts);
export const generateCheckPhoneDouban = (characterId, opts) => generatePage("douban", characterId, opts);
export const generateCheckPhoneXiaohongshu = (characterId, opts) => generatePage("xiaohongshu", characterId, opts);
export const generateCheckPhoneWeibo = (characterId, opts) => generatePage("weibo", characterId, opts);
export const generateCheckPhoneReading = (characterId, opts) => generatePage("reading", characterId, opts);
export const ENGINE_META = C;
export async function generateAllPages(characterId = '', list = CHECKPHONE_PAGE_NAMES.slice(0, 8)) {
  const out = [];
  for (const p of list) out.push(await generatePage(p.toLowerCase(), characterId));
  return out;
}
export async function listGeneratedPages() { return ((await all('phonePages')) || []).filter(x => x.source === 'api' || x.source === 'local'); }
