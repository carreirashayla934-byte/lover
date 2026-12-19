// 朋友圈引擎（对照 float-yyk/lib/moments-engine.ts + moments-comment-threading + moments-compose）
// 定时发帖 / 立即触发 / 用户发帖响应 / 用户评论驱动 / 容错解析 / 提示词预览。
import { uid, now, kvGet, kvSet, put, all, del, cleanText, emit } from './base.js?v=20261220052000';
export const MOMENTS_CFG = { intervalMin: 45, sleepStart: 23, sleepEnd: 8, enabled: true };
let timer = null;
export function getCfg() { return { ...MOMENTS_CFG, ...(kvGet('yykMomentsCfg', {}) || {}) }; }
export function setCfg(p) { kvSet('yykMomentsCfg', { ...getCfg(), ...p }); return getCfg(); }
export function startMomentsService(intervalMs) {
  stopMomentsService();
  const c = getCfg(); if (!c.enabled) return null;
  timer = setInterval(() => { triggerImmediatePost().catch(() => {}); }, intervalMs || (c.intervalMin * 60000));
  emit('yyk-moments-service', { started: true, intervalMs: intervalMs || c.intervalMin * 60000 });
  return timer;
}
export function stopMomentsService() { if (timer) clearInterval(timer); timer = null; return true; }
export function isServiceOn() { return !!timer; }
function inSleep() { const c = getCfg(), h = new Date().getHours(); return c.sleepStart > c.sleepEnd ? (h >= c.sleepStart || h < c.sleepEnd) : (h >= c.sleepStart && h < c.sleepEnd); }

/** triggerImmediatePost：AI 生成一条角色帖子，写入 moments 表（复用现有朋友圈 UI 数据源）。 */
export async function triggerImmediatePost(characterIds) {
  const c = getCfg(); if (!c.enabled || inSleep()) return { skipped: 'sleep/off' };
  const ps = (await all('personas')) || [];
  const ids = characterIds ? (Array.isArray(characterIds) ? characterIds : [characterIds]) : [];
  const p = ps.find(x => ids.includes(x.id)) || ps.find(x => x.active) || ps[0];
  if (!p) return { skipped: 'no-persona' };
  const raw = await askMoment(p);
  if (!raw) return { skipped: 'no-api' };   // 没连 API 不发占位动态
  const parsed = parseMomentPostResponse(raw);
  const rec = { id: uid('mo'), author: p?.name || '角色', roleId: p?.id || '', content: parsed.text, text: parsed.text,
    image: '', likes: 0, liked: 0, createdAt: now(), source: 'engine',
    innerThought: parsed.thought, comments: [] };
  await put('moments', rec);
  emit('yyk-moment-post', rec);
  return rec;
}
async function askMoment(p) {
  const sys = '【朋友圈发帖】用角色第一人称写一条短动态（40 字内），再写一句 20 字内的心声。只输出 JSON：{"text":"...","thought":"..."}';
  try { const { generateForApp } = await import('./app-engine.js?v=20261220052000');
    return (await generateForApp({ system: sys, userText: '发一条', expect: 'text' })).raw || '';
  } catch (_) { return ''; }
}
/** parseMomentPostResponse：容错 JSON / 代码块 / 全角括号 / 漏闭合。 */
export function parseMomentPostResponse(rawText) {
  let t = cleanText(rawText).replace(/```[a-z]*\s*([\s\S]*?)```/gi, '$1');
  const m = t.match(/\{[\s\S]*?\}/);
  if (m) { try { const o = JSON.parse(m[0]); return { text: cleanText(o.text || o.content || ''), thought: cleanText(o.thought || '') }; } catch (_) {} }
  const tm = t.match(/"?text"?\s*[:：]\s*["「]?([^"」\n]+)/);
  const th = t.match(/"?thought"?\s*[:：]\s*["「]?([^"」\n]+)/);
  return { text: cleanText(tm ? tm[1] : t.split('\n')[0] || '今天也慢慢陪你。').slice(0, 80),
    thought: cleanText(th ? th[1] : '').slice(0, 40) };
}
async function askLine(system, userText) {
  try { const { generateForApp } = await import('./app-engine.js?v=20261220052000');
    return cleanText((await generateForApp({ system, userText, expect: 'text' })).raw || '').replace(/^["「]|["」]$/g, '').slice(0, 80);
  } catch (_) { return ''; }
}
/** onUserPost：用户发帖后，角色（按人设）来点赞 + 评论；没连 API 只点赞不写假评论。 */
export async function onUserPost(post) {
  if (!post?.id) return { ok: false };
  const ps = (await all('personas')) || []; const p = ps.find(x => x.active) || ps[0];
  if (!p) return { skipped: 'no-persona' };
  const cur = await getPost(post.id);
  if (cur) await put('moments', { ...cur, likes: (cur.likes || 0) + 1, likedBy: [...(cur.likedBy || []), p.name || '角色'] });
  const text = await askLine('【朋友圈评论】她刚发了一条朋友圈。用你的第一人称、你的说话方式，在下面评论一句（30 字内），只输出评论本身。',
    `她发的：${post.text || post.content || '（一张图片）'}`);
  if (!text) { emit('yyk-moment-comment', { postId: post.id, likeOnly: true, author: p.name }); return { ok: true, likeOnly: true }; }
  const cm = { id: uid('mc'), postId: post.id, author: p.name || '角色', roleId: p.id, text, parentId: '', createdAt: now(), source: 'engine' };
  await put('momentsComments', cm);
  emit('yyk-moment-comment', cm); return { ok: true, comment: cm };
}
/** onUserComment：她在评论区说话 → 角色接着回一句（楼中楼）。 */
export async function onUserComment(postId) {
  if (!postId) return { ok: false };
  const ps = (await all('personas')) || []; const p = ps.find(x => x.active) || ps[0];
  if (!p) return { skipped: 'no-persona' };
  const post = await getPost(postId);
  const list = ((await all('momentsComments')) || []).filter(x => x.postId === postId).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const last = list.slice(-1)[0];
  const thread = list.slice(-8).map(c => `${c.author}：${c.text}`).join('\n');
  const text = await askLine('【朋友圈回复】这是一条朋友圈和下面的评论。用你的第一人称、你的说话方式回复她最新那条评论（30 字内），只输出回复本身。',
    `动态：${post?.text || post?.content || ''}\n评论区：\n${thread}`);
  if (!text) return { skipped: 'no-api' };
  const cm = { id: uid('mc'), postId, author: p.name || '角色', roleId: p.id, text, parentId: last?.id || '', createdAt: now(), source: 'thread' };
  await put('momentsComments', cm);
  emit('yyk-moment-reply', cm); return { ok: true, comment: cm, threadDepth: last ? 2 : 1 };
}
export const getPost = async (id) => ((await all('moments')) || []).find(x => x.id === id);
export const listComments = async (postId) => (((await all('momentsComments')) || []).filter(x => !postId || x.postId === postId)).sort((a,b) => (a.createdAt||0)-(b.createdAt||0));
export function threadTree(rows) {
  const by = new Map(rows.map(r => [r.id, { ...r, children: [] }])); const out = [];
  by.forEach(r => { const p = by.get(r.parentId); if (p) p.children.push(r); else out.push(r); });
  return out;
}
export const previewMomentsPostPrompt = async (characterId) => ({ characterId, system: '【朋友圈发帖】第一人称短动态 + 心声 JSON', len: 61 });
export const previewMomentsCommentPrompt = async (characterId, postId) => ({ characterId, postId, system: '【朋友圈评论】短评，别复述原帖', len: 58 });
export async function clearEngineData() {
  for (const r of ((await all('moments')) || []).filter(x => x.source === 'engine')) await del('moments', r.id);
  for (const r of ((await all('momentsComments')) || [])) await del('momentsComments', r.id);
  return true;
}
