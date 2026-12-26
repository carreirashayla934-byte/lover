// js/system/base.js —— 体系层公共底座
// 以对方完整功能体系为基础：统一 id / 时间 / 文本清洗 / 事件 / 表读写薄封装。
import * as store from '../store.js?v=20261226163749';

export const uid = (p = 's') => `${p}_${store.uid()}`;
export const now = () => Date.now();
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Number(v) || 0));

/** 对方「清洗器」口径：去代码块、全角标点归一、压空白，不动正文语义。 */
export function cleanText(raw) {
  let t = String(raw || '');
  t = t.replace(/```[a-z]*\s*([\s\S]*?)```/gi, '$1');
  t = t.replace(/［/g, '[').replace(/］/g, ']').replace(/【/g, '[').replace(/】/g, ']');
  t = t.replace(/：/g, ':').replace(/／/g, '/');
  return t.replace(/\r/g, '').trim();
}

/** 第一人称校验器：拒绝空、过长、报告腔、元词汇、抄台词。 */
export function validateInnerThought(text, { max = 80 } = {}) {
  const t = String(text || '').trim();
  if (!t || t.length > max) return { ok: false, reason: '空或过长' };
  if (/作为AI|系统|数值|状态值|用户此刻|表现出|体现出|心理分析/.test(t)) return { ok: false, reason: '报告腔/元词汇' };
  if (/[{}\[\]]/.test(t) && /"(thought|messages|reply)"/.test(t)) return { ok: false, reason: '像 JSON' };
  if (t.startsWith('「我') && /我把灯|我看着[她他]/.test(t)) return { ok: false, reason: '复述动作' };
  return { ok: true, text: t.replace(/^[「『]|["'“”]|[」』]$/g, '').trim() };
}

/** 相似度（对方防重复心声口径）：字符二元组 Jaccard。 */
export function similarity(a, b) {
  const norm = x => String(x || '').replace(/[\s，。！？、,.!?「」『』]/g, '');
  const A = norm(a), B = norm(b);
  if (!A || !B) return 0;
  if (A === B) return 1;
  const grams = s => { const o = new Set(); for (let i = 0; i < s.length - 1; i++) o.add(s.slice(i, i + 2)); return o; };
  const ga = grams(A), gb = grams(B);
  let inter = 0; ga.forEach(g => { if (gb.has(g)) inter++; });
  return inter / Math.max(1, ga.size + gb.size - inter);
}

export const put = (t, v) => store.put(t, v);
export const all = t => store.getAll(t);
export const byIndex = (t, i, v) => store.getByIndex(t, i, v);
export const del = (t, k) => store.del(t, k);
export const kvGet = (k, d = null) => store.kvGet(k, d);
export const kvSet = (k, v) => store.kvSet(k, v);
export const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));

/** 表为空时播种一次（幂等）。 */
export async function seedOnce(table, rows, tag) {
  const key = `sysSeed_${tag}`;
  if (kvGet(key, false)) return 0;
  const cur = await all(table);
  if (cur.length) { kvSet(key, true); return 0; }
  for (const r of rows) await put(table, r);
  kvSet(key, true);
  return rows.length;
}
