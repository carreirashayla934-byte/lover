// 朋友圈引擎（对照 float-yyk/lib/moments-engine.ts + moments-comment-threading + moments-compose）
// 定时发帖 / 立即触发 / 用户发帖响应 / 用户评论驱动 / 容错解析 / 提示词预览。
import { uid, now, kvGet, kvSet, put, all, del, cleanText, emit } from './base.js?v=20261220134000';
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

// ===== 多 AI：Chats 里每个角色各自发回声、互相点赞评论，谁被回复谁接话 =====
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const gap = () => { const o = kvGet('echoReactDelay', null); return o != null ? Number(o) : 1500 + Math.random() * 3500; };
const shuffle = (a) => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
async function roster() { try { const { listRoster } = await import('./app-engine.js?v=20261220134000'); return await listRoster(); } catch (_) { return []; } }
function userName() { const n = kvGet('namecard', null); return (n && n.name) || '我'; }
const isUser = (author, roleId) => !roleId && (!author || author === '我' || author === userName());

async function askAs(roleId, system, userText) {
  try { const { generateForApp } = await import('./app-engine.js?v=20261220134000');
    return cleanText((await generateForApp({ roleId, system, userText, expect: 'text' })).raw || '').replace(/^["「“]|["」”]$/g, '').slice(0, 120);
  } catch (_) { return ''; }
}
async function thread(postId) {
  return ((await all('momentsComments')) || []).filter(x => x.postId === postId).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}
function threadText(post, cms) {
  const who = isUser(post.author, post.roleId) ? `${userName()}（她）` : post.author;
  return `动态（${who} 发的）：${post.text || post.content || '（一张图片）'}` + (cms.length ? `\n评论区：\n${cms.map(c => `${c.author}：${c.text}`).join('\n')}` : '');
}
async function addLike(postId, name) {
  const cur = await getPost(postId); if (!cur) return;
  if ((cur.likedBy || []).includes(name)) return;
  await put('moments', { ...cur, likes: (cur.likes || 0) + 1, likedBy: [...(cur.likedBy || []), name] });
  emit('yyk-moment-comment', { postId, likeOnly: true, author: name, roleId: '' });
}
async function roleComment(p, post, { replyTo = null, mode = 'comment' } = {}) {
  const cms = await thread(post.id);
  const target = replyTo ? `回复 ${replyTo.author} 的那条「${replyTo.text}」` : '在下面评论一句';
  const sys = `【回声评论】这是一条朋友圈和它的评论区，你是其中一个看到它的人。用你自己的口吻${target}（30 字内），只输出评论本身，不要带名字前缀。`;
  const text = await askAs(p.id, sys, threadText(post, cms));
  if (!text) return null;
  const parent = replyTo || null;
  const cm = { id: uid('mc'), postId: post.id, author: p.name || '角色', roleId: p.id, text, parentId: parent?.id || '', createdAt: now(), source: 'engine' };
  await put('momentsComments', cm);
  emit(mode === 'reply' ? 'yyk-moment-reply' : 'yyk-moment-comment', { ...cm, toUser: !!(parent ? isUser(parent.author, parent.roleId) : isUser(post.author, post.roleId)) });
  return cm;
}
/** 其他角色看到一条动态后的反应：点赞 / 评论；作者被评论了可能回一句。后台慢慢发生。 */
export async function reactToPost(post, { forceOne = false } = {}) {
  const ppl = shuffle((await roster()).filter(p => p.id !== post.roleId));
  let commented = 0;
  for (const p of ppl) {
    await sleep(gap());
    if (forceOne || Math.random() < .75) await addLike(post.id, p.name || '角色');
    const want = (forceOne && commented === 0) || (commented < 3 && Math.random() < .5);
    if (!want) continue;
    const cm = await roleComment(p, post);
    if (!cm) return { skipped: 'no-api' };
    commented++;
    // 角色的帖子被别的角色评论：作者可能回一句
    if (post.roleId && Math.random() < .5) {
      const author = (await roster()).find(x => x.id === post.roleId);
      if (author) { await sleep(gap()); await roleComment(author, post, { replyTo: cm, mode: 'reply' }); }
    }
  }
  return { ok: true, commented };
}
/** 某个角色发一条回声（不指定就挑最久没发的那个）。 */
export async function triggerImmediatePost(characterIds) {
  const c = getCfg(); if (!c.enabled || inSleep()) return { skipped: 'sleep/off' };
  const ppl = await roster();
  if (!ppl.length) return { skipped: 'no-persona' };
  const ids = characterIds ? (Array.isArray(characterIds) ? characterIds : [characterIds]) : [];
  let p = ppl.find(x => ids.includes(x.id));
  if (!p) {
    const posts = (await all('moments')) || [];
    const last = (id) => Math.max(0, ...posts.filter(m => m.roleId === id).map(m => m.createdAt || 0));
    const sorted = shuffle(ppl).sort((x, y) => last(x.id) - last(y.id));
    p = sorted[0];
  }
  const recent = ((await all('moments')) || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 4)
    .map(m => `${m.author}：${m.text || m.content || ''}`).join('\n');
  const raw = await askAs(p.id, '【朋友圈发帖】发一条你自己的朋友圈短动态（40 字内），写你此刻在做什么或在想什么，不要和最近别人发的重复；再写一句 20 字内只有自己知道的心声。只输出 JSON：{"text":"...","thought":"..."}',
    recent ? `最近大家发的：\n${recent}` : '发一条');
  if (!raw) return { skipped: 'no-api' };
  const parsed = parseMomentPostResponse(raw);
  const rec = { id: uid('mo'), author: p.name || '角色', roleId: p.id, content: parsed.text, text: parsed.text,
    image: '', likes: 0, liked: 0, likedBy: [], createdAt: now(), source: 'engine', innerThought: parsed.thought, comments: [] };
  await put('moments', rec);
  emit('yyk-moment-post', rec);
  reactToPost(rec).catch(() => {});
  return rec;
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
/** 她发回声：Chats 里的角色陆续来点赞、评论（至少有一个人评论）。 */
export async function onUserPost(post) {
  if (!post?.id) return { ok: false };
  if (!(await roster()).length) return { skipped: 'no-persona' };
  return reactToPost(post, { forceOne: true });
}
/** 她在评论区说话：她回复的那个人接话；没指定就是帖子作者 / 最近评论的角色；偶尔别人插一句。 */
export async function onUserComment(postId) {
  if (!postId) return { ok: false };
  const ppl = await roster(); if (!ppl.length) return { skipped: 'no-persona' };
  const post = await getPost(postId); if (!post) return { ok: false };
  const cms = await thread(postId);
  const mine = cms.filter(c => isUser(c.author, c.roleId)).slice(-1)[0];
  const parent = mine?.parentId ? cms.find(c => c.id === mine.parentId) : null;
  const byId = (id) => ppl.find(p => p.id === id);
  const lastRole = [...cms].reverse().find(c => c.roleId && byId(c.roleId));
  const replier = (parent?.roleId && byId(parent.roleId)) || (post.roleId && byId(post.roleId)) || (lastRole && byId(lastRole.roleId)) || ppl[0];
  await sleep(gap());
  const cm = await roleComment(replier, post, { replyTo: mine || null, mode: 'reply' });
  if (!cm) return { skipped: 'no-api' };
  const others = shuffle(ppl.filter(p => p.id !== replier.id));
  if (others[0] && Math.random() < .3) { await sleep(gap()); await roleComment(others[0], post); }
  return { ok: true, comment: cm };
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
