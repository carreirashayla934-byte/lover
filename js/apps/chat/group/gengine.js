// 群聊引擎：拼上下文 → 一次请求 → 解析 JSON 动作 → 落库。
// 只有在线（跟随作息）的成员会被安排发言；没配 API 就什么都不写（不放占位内容）。
import * as store from '../../../store.js?v=20261228175308';
import { completeChat, getConfig, chatReady } from '../../../api.js?v=20261228175308';
import {
  ME, personasAll, memberOf, roleOf, ROLE_LABEL, resolveMask, presenceOf, groupMessages, addMsg, putMsg,
  splitLucky, rpState, RP_TTL, stickersFor, saveGroup, loadGroup, money, walletCredit,
} from './gdata.js?v=20261228175308';

import { personaTz, personaTzSync, charDate, buildGroupTimeBlock, stamp, gapText } from '../reply-lean.js?v=20261228175308';

const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
const fmtClock = (t) => new Date(t).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

/** 公开消息 → 一行文字（给模型看的聊天记录） */
let ME_NAME = '我';   // 用户在群里的名字（面具 / 名片），buildContext 每轮设好；记录里不写「我」，免得模型分不清「我」是谁
function lineOf(m) {
  const who = m.speakerId === ME ? ME_NAME : (m.speaker || '?');
  const x = m.extra || {};
  switch (m.type) {
    case 'sticker': return `${who}：[表情 ${x.d || ''}${m.content || ''}]`;
    case 'voice': return `${who}：[语音 ${x.sec || 3}秒] ${m.content}`;
    case 'image': return `${who}：[图片] ${x.desc || m.content || ''}`;
    case 'location': return `${who}：[位置] ${m.content}`;
    case 'transfer': return `${who}：[转账 #${m.id.slice(0, 6)} ${money(x.amount)} 给 ${x.toName || '?'}${x.note ? '，备注：' + x.note : ''}｜状态：${x.status === 'accepted' ? '已收' : x.status === 'returned' ? '已退回' : '待收'}]`;
    case 'redpacket': {
      const st = rpState(m);
      const kind = x.kind === 'exclusive' ? `专属红包（只有${x.toName}能领）` : x.kind === 'password' ? `口令红包（口令：${x.password}，要先在群里发口令再领）` : x.kind === 'voice' ? `语音红包（要先发一条语音说出「${x.password}」再领）` : '拼手气红包';
      const gr = (x.grabs || []).map(g => `${g.name}${money(g.amount)}`).join('、');
      return `${who}：[${kind} #${m.id.slice(0, 6)} 共${money(x.total)}/${x.count}个，留言「${x.greeting || '恭喜发财'}」｜已领：${gr || '无'}｜${st === 'open' ? '还能领' : st === 'empty' ? '已领完' : '已过期'}]`;
    }
    case 'vote': return `${who}：[投票 #${m.id.slice(0, 6)}「${x.title}」选项：${(x.options || []).map((o, i) => `${i + 1}.${o.text}(${(o.voters || []).length}票)`).join(' ')}]`;
    case 'relay': return `${who}：[接龙 #${m.id.slice(0, 6)}「${x.title}」${(x.entries || []).map((e, i) => `${i + 1}.${e.name} ${e.text}`).join(' ')}]`;
    case 'ooc': return `（OOC 修正，来自用户：${m.content}）`;
    case 'notice': return `（${m.content}）`;
    default: return `${who}：${m.content || ''}`;
  }
}

async function worldbookText(ids = []) {
  let books = [];
  try { books = (await store.getAll('worldbooks')) || []; } catch (_) {}
  const parts = [];
  // 2026-12-28：没绑定角色的「全局通用」书也算进群聊，再加群设置里单独勾的
  for (const b of books.filter(b => b.enabled !== false && (ids.includes(b.id) || !(Array.isArray(b.personaIds) && b.personaIds.length)))) {
    for (const e of (b.entries || [])) if (e && e.enabled !== false && e.content) parts.push(`- ${e.title || e.name || e.comment || ''}${e.title || e.name || e.comment ? '：' : ''}${e.content}`);
  }
  return clip(parts.join('\n'), 4000);
}

async function memoryOf(pid, query = '') {
  try {
    const M = await import('../../../system/memory-system.js?v=20261228175308');
    return clip(await M.formatInjection(pid, String(query || '').slice(0, 200), { maxChars: 500 }), 500);
  } catch (_) { return ''; }
}

/** 当前谁在线：follow=false 时全部算在线；禁言的不发言 */
export function presenceMap(g, personas, at = new Date()) {
  const out = {};
  for (const id of g.memberIds) {
    const p = personas.find(x => x.id === id);
    // 按 TA 自己那边的时间算作息（角色在国外时，北京白天 TA 可能正睡觉）
    out[id] = g.settings.followState ? presenceOf(p, charDate(personaTzSync(id).tz, at.getTime())) : { state: 'online', label: '在线' };
  }
  return out;
}

/**
 * 拼出整轮上下文（2026-12-26 精简版，和单聊 reply-lean 同一套思路）：
 * ① system 只放「不常变」的东西（群设定、成员人设、规则、输出格式）→ 连续几轮前缀一字不差，API 前缀缓存命中，输入按缓存价算；
 * ② 每轮会变的（时间、谁在线、记忆、私聊、OOC、剧情走向）放最后一条 user 里；
 * ③ 聊天记录写成带名字 + 时间的剧本体，用户写自己的名字不写「我」；窗口起点按 10 条一档对齐；
 * ④ 记忆只给这一轮能说话的人取，按最近的话题检索，不给离线的人白花 token。
 */
export async function buildContext(g, { mode = 'reply', hint = '' } = {}) {
  const personas = await personasAll();
  const S = g.settings;
  for (const id of g.memberIds) await personaTz(id).catch(() => {});   // 先把时区缓存刷好，presence 按各自时间算
  const pres = presenceMap(g, personas);
  const all = await groupMessages(g.id);
  const pub = all.filter(m => !['dm-note', 'opinion'].includes(m.type));
  const mask = g.includeMe ? await resolveMask(g) : null;
  let nc = {}; try { nc = store.kvGet('namecard', {}) || {}; } catch (_) {}
  ME_NAME = String((mask?.name && mask.name !== '我' ? mask.name : '') || nc.name || '我').slice(0, 12);
  const speakable = g.memberIds.filter(id => pres[id]?.state !== 'offline' && !g.mutedIds.includes(id));
  const busyIds = g.memberIds.filter(id => pres[id]?.state === 'busy');
  const names = (ids) => ids.map(id => memberOf(g, personas, id).name).join('、') || '（无）';

  // ---- system：稳定部分 ----
  const memberBlocks = [];
  for (const id of g.memberIds) {
    const m = memberOf(g, personas, id); const p = m.persona || {};
    const tag = [ROLE_LABEL[roleOf(g, id)], g.titles[id] ? `头衔「${g.titles[id]}」` : ''].filter(Boolean).join('·');
    const lines = [`### ${m.name}${tag ? '（' + tag + '）' : ''}`];
    if (p.description) lines.push('简介：' + clip(p.description, 300));
    if (p.personality) lines.push('性格：' + clip(p.personality, 200));
    if (p.speaking) lines.push('说话方式：' + clip(p.speaking, 200));
    if (p.backstory) lines.push('经历：' + clip(p.backstory, 300));
    if (p.core || p.coreSetting) lines.push('核心设定：' + clip(p.core || p.coreSetting, 400));
    memberBlocks.push(lines.join('\n'));
  }
  const summaries = (g.summaries || []).slice(-3).map(s => '- ' + s.text);
  const wb = await worldbookText(S.worldbookIds);
  const stickers = stickersFor(S.stickerGroup).slice(0, 30).map(s => `${s.e}(${s.d || ''})`).join(' ');
  const sys = [
    `你在扮演一个群聊里的多个角色。群名「${g.name}」${g.type ? '，群类型：' + g.type : ''}。`,
    g.intro ? '【群介绍】' + g.intro : '',
    g.relations ? '【群关系网】' + g.relations : '',
    wb ? '【世界书】\n' + wb : '',
    summaries.length ? '【前情总结】\n' + summaries.join('\n') : '',
    '【群成员】\n' + memberBlocks.join('\n\n'),
    g.includeMe
      ? `【用户】用户也在群里，名字是「${ME_NAME}」${mask?.description || mask?.bg ? '，' + clip(mask.description || mask.bg, 200) : ''}。记录里「${ME_NAME}：」开头的才是用户说的；用户的话只由用户自己说，你绝不替用户发言。`
      : '【模式】这是只有角色的群，用户在旁边围观，不在群里。角色们不知道有人在看。',
    `【谁是谁】记录里每行开头的名字就是说这句话的人，别把甲说的话安到乙头上，也别让一个角色重复自己或别人刚说过的话。`,
    `【像真人群聊】
- 不是每个人都要说话，也不是轮流发言。有人刷屏、有人潜水、有人只回个表情，看人设。
- 一句话一条消息，短。可以连发几条。不要每条都 @ 人，不要复述别人的话，不要总结，不要客套，不要说「大家好」。
- 角色之间可以接话、抬杠、吐槽、岔开话题、私下站队，按群关系网和各自性格来。
- 别把用户捧在中心：用户说话不一定人人都回，熟的人才会接。
- 红包/转账/投票/接龙按人设决定参不参与：有人秒抢，有人不屑还嘲讽，有人只看不领；不一定都领完。
${S.offline ? '- 【线下模式】大家此刻在同一个地方面对面，不是在手机上聊。text 每条先用（）写这个角色的动作、神态或身边的细节，再接台词，例如「（把奶茶推过去）喝吗」；也可以只有动作。每轮至少一半的 text 带（）描写，不替用户说话或做动作，不写心理分析；就算前面记录都是纯文字也照这条来。' : '- 只写角色在群里会发的内容，不写旁白、动作描写、心理活动。'}`,
    S.allowDM ? '【私聊】某个角色如果有不想当着群说的话，可以用 dm 动作私信用户（只有用户看得到），群里照常装作没事。少用，一轮最多一次。' : '',
    `【输出】只输出一个 JSON，不要代码块，不要解释：
{"messages":[ 动作… ]}
每个动作都有 "from"（发言角色的名字），按发生顺序排列，数量按最后给的要求：
{"from":"名字","type":"text","text":"一句话"}
{"from":"名字","type":"sticker","e":"表情"}   可用表情：${stickers || '🥹 😌 🥰'}
{"from":"名字","type":"voice","text":"语音里说的话","sec":5}
{"from":"名字","type":"image","desc":"照片内容的描述"}
{"from":"名字","type":"location","place":"地点"}
{"from":"名字","type":"transfer","to":"收款人名字${g.includeMe ? '或 ' + ME_NAME : ''}","amount":5.2,"note":"备注"}
{"from":"名字","type":"redpacket","kind":"lucky|exclusive|password|voice","total":20,"count":3,"to":"专属红包的收款人","password":"口令红包的口令 / 语音红包要大家说的那句话","greeting":"留言"}
{"from":"名字","type":"grab","id":"红包编号"}        领红包（口令红包要先发一条 text 说出口令；语音红包要先发一条 voice 说出那句话，可以按人设说得别扭、拖长音）
{"from":"名字","type":"accept","id":"转账编号"}      收下转给自己的转账；{"from":"名字","type":"return","id":"转账编号"} 退回
{"from":"名字","type":"vote","id":"投票编号","option":1}
{"from":"名字","type":"poll","title":"投票标题","options":["A","B"]}
{"from":"名字","type":"relay","id":"接龙编号","text":"接龙内容"}
${S.allowDM && g.includeMe ? '{"from":"名字","type":"dm","text":"私信用户的话"}' : ''}`,
  ].filter(Boolean).join('\n\n');

  // ---- 聊天记录：对齐窗口 + 剧本体 ----
  const ctxN = Math.max(1, Math.min(200, Number(S.historyN) || 40)), chunk = 10;
  const start = pub.length <= ctxN ? 0 : Math.floor((pub.length - ctxN) / chunk) * chunk;
  const list = pub.slice(start);
  let k = list.length;   // 末尾：最后一条角色发言之后的新内容（用户的话、系统提示）= 这一轮要接的
  while (k > 0 && list[k - 1].role !== 'assistant') k--;
  const line = (m) => (m.createdAt && !['ooc', 'notice'].includes(m.type) ? `[${stamp(m.createdAt)}] ` : '') + lineOf(m);
  const withGaps = (arr, prev) => arr.map((m, i) => {
    const p = i ? arr[i - 1] : prev; const gp = p?.createdAt && m.createdAt ? gapText(m.createdAt - p.createdAt) : '';
    return (gp ? `—— 过了${gp} ——\n` : '') + line(m);
  }).join('\n');
  const before = list.slice(0, k), fresh = list.slice(k);
  const messages = [];
  if (before.length) {
    messages.push({ role: 'user', content: '【之前的群聊记录】\n' + withGaps(before) });
    messages.push({ role: 'assistant', content: '（记住了，谁说的哪句我分得清。）' });
  }

  // ---- 最后一条 user：每轮变的东西 ----
  const dyn = [];
  if (S.timeAware) {
    const mem = g.memberIds.map(id => ({ name: memberOf(g, personas, id).name, ...personaTzSync(id) }));
    dyn.push(buildGroupTimeBlock(g.includeMe ? ME_NAME : '群里', mem));
  }
  dyn.push(`【这一轮谁能说话】在线：${names(speakable)}。${busyIds.length ? `忙碌（最多冒一两句）：${names(busyIds)}。` : ''}不在线/被禁言的这一轮完全不出现：${names(g.memberIds.filter(id => !speakable.includes(id)))}。`);
  if (S.memSync.inject) {
    const q = [...pub].reverse().find(m => m.speakerId === ME)?.content || pub.slice(-1)[0]?.content || '';
    const mems = [];
    for (const id of speakable) { const t = await memoryOf(id, q); if (t) mems.push(`### ${memberOf(g, personas, id).name} 记得的\n${t}`); }
    if (mems.length) dyn.push('【记忆】\n' + mems.join('\n\n'));
  }
  const secrets = all.filter(m => m.type === 'dm-note').slice(-6).map(m => `- ${m.speaker} 私下跟${ME_NAME}说过：${clip(m.extra?.text || '', 80)}`);
  if (secrets.length) dyn.push('【只有当事人知道的私聊】群里其他人不知道，谁都不许在群里提起：\n' + secrets.join('\n'));
  const ooc = all.filter(m => m.type === 'ooc').slice(-3).map(m => '- ' + m.content);
  if (ooc.length) dyn.push('【用户的 OOC 修正，必须照做，回到人设】\n' + ooc.join('\n'));
  if (hint) dyn.push('【用户希望这一轮的剧情走向】' + hint + '（自然地往这个方向推，别生硬）');
  const lastB = before[before.length - 1];
  const freshText = fresh.length ? withGaps(fresh, lastB) : '';
  const tail = mode === 'push'
    ? '继续推进群里的剧情：让在线的角色自然地聊下去，可以开新话题。输出 4-10 个动作。'
    : mode === 'nudge'
      // 用户空着输入框点发送 = 想让大家说话：至少有人开口
      ? (fresh.length ? '用户想听大家说话了：按人设接着上面的新消息回应，至少一个人开口。输出 1-8 个动作。' : '用户想听大家说话了：让在线的角色自然地接着聊，至少一个人开口。输出 1-8 个动作。')
      // 发完自动接话（2026-12-28 用户）：像真人群，按人设决定回不回，不是每条都有人接
      : (fresh.length ? '按每个人的人设、和用户的关系、此刻在干嘛，判断这条谁会回：熟的、黏人的可能秒回，高冷的、忙的、跟用户不熟的可能装没看见；可以只有一两个人回，也可以这会儿没人回（那就输出 {"messages":[]}）。别每次都有人回，也别每次都没人回。输出 0-8 个动作。' : '让在线的角色自然地接着聊。输出 1-8 个动作。');
  messages.push({ role: 'user', content: [dyn.join('\n\n'), fresh.length ? '【刚刚的新消息】\n' + freshText : (before.length ? '' : '（群里还没人说话）'), tail].filter(Boolean).join('\n\n') });
  const user = messages.map(m => m.content).join('\n\n');
  return { system: sys, user, messages, personas, pres, speakable };
}

export function estimateTokens(text) {
  const s = String(text || '');
  const cjk = (s.match(/[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/g) || []).length;
  return Math.round(cjk * 1.1 + (s.length - cjk) / 3.6);
}

function parseActions(raw) {
  let s = String(raw || '').replace(/```(?:json)?/gi, '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { const j = JSON.parse(s.slice(a, b + 1)); if (Array.isArray(j.messages)) return j.messages; } catch (_) {}
  }
  const a2 = s.indexOf('['), b2 = s.lastIndexOf(']');
  if (a2 >= 0 && b2 > a2) { try { const j = JSON.parse(s.slice(a2, b2 + 1)); if (Array.isArray(j)) return j; } catch (_) {} }
  // 容错：名字：内容 逐行
  return s.split(/\n+/).map(l => /^\s*[\[【]?([^\]】:：\s]{1,16})[\]】]?\s*[:：]\s*(.+)$/.exec(l)).filter(Boolean)
    .map(m => ({ from: m[1], type: 'text', text: m[2] }));
}

const shortId = (m) => m.id.slice(0, 6);
const findById = (all, id) => all.find(m => shortId(m) === String(id || '').replace(/^#/, '').slice(0, 6));

/** 把角色私信落到 TA 的单聊里（没有会话就建一个） */
async function deliverDM(pid, persona, text) {
  let chats = [];
  try { chats = (await store.getAll('chats')) || []; } catch (_) {}
  let chat = chats.find(c => c.personaId === pid);
  const now = Date.now();
  if (!chat) {
    const order = chats.reduce((mx, c) => Math.max(mx, Number(c.order) || 0), 0) + 1;
    chat = { id: store.uid(), title: persona?.name || '新联系人', preview: '', avatar: persona?.avatar || '', personaId: pid,
      createdAt: now, updatedAt: now, pinned: 0, unread: 0, order };
  }
  await store.put('messages', { id: store.uid(), chatId: chat.id, role: 'assistant', content: text, createdAt: now });
  await store.put('chats', { ...chat, preview: text, updatedAt: now });
  try { window.dispatchEvent(new CustomEvent('ai-proactive', { detail: { type: 'msg', chatId: chat.id } })); } catch (_) {}
  try { window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: chat.id } })); } catch (_) {}
}

/**
 * 跑一轮。返回新写入的消息（按顺序），UI 逐条播放。
 * onStep(rec) 每落一条回调一次（可选）。
 */
export async function runTurn(gid, { mode = 'reply', hint = '', signal } = {}) {
  const cfg = await getConfig();
  if (!chatReady(cfg)) return { ok: false, error: '还没配置 API，去设置里填好再来' };
  let g = await loadGroup(gid); if (!g) return { ok: false, error: '群不存在' };
  const ctx = await buildContext(g, { mode, hint });
  if (!ctx.speakable.length) return { ok: false, error: '现在群里没有在线的人', quiet: true };
  let raw = '';
  try {
    raw = await completeChat(ctx.messages, { temperature: 0.95, maxTokens: 1400, system: ctx.system });
  } catch (e) { return { ok: false, error: '请求失败：' + (e?.message || e) }; }
  if (signal?.aborted) return { ok: false, error: 'aborted' };
  const acts = parseActions(raw);
  const personas = ctx.personas;
  const byName = (n) => {
    const s = String(n || '').trim();
    const id = g.memberIds.find(id => memberOf(g, personas, id).name === s)
      || g.memberIds.find(id => { const nm = memberOf(g, personas, id).name; return nm && (s.includes(nm) || nm.includes(s)); });
    return id || '';
  };
  const out = [];
  const all = await groupMessages(gid);
  const allowed = new Set(ctx.speakable);
  for (const a of acts.slice(0, 14)) {
    const pid = byName(a.from);
    if (!pid || !allowed.has(pid)) continue;
    const name = memberOf(g, personas, pid).name;
    const base = { role: 'assistant', speakerId: pid, speaker: name };
    const t = String(a.type || 'text');
    let rec = null;
    if (t === 'text' && a.text) rec = await addMsg(gid, { ...base, content: clip(a.text, 400) });
    else if (t === 'sticker' && a.e) rec = await addMsg(gid, { ...base, type: 'sticker', content: String(a.e).slice(0, 8), extra: { d: stickersFor('').find(s => s.e === a.e)?.d || '' } });
    else if (t === 'voice' && a.text) rec = await addMsg(gid, { ...base, type: 'voice', content: clip(a.text, 200), extra: { sec: Math.max(1, Math.min(60, Number(a.sec) || Math.ceil(String(a.text).length / 4))) } });
    else if (t === 'image') rec = await addMsg(gid, { ...base, type: 'image', content: '', extra: { desc: clip(a.desc || a.text || '一张照片', 200) } });
    else if (t === 'location') rec = await addMsg(gid, { ...base, type: 'location', content: clip(a.place || a.text || '某处', 60) });
    else if (t === 'transfer') {
      const amt = Math.round((Number(a.amount) || 0) * 100) / 100; if (amt <= 0) continue;
      const toMe = g.includeMe && (/^(我|用户|you)$/i.test(String(a.to || '').trim()) || String(a.to || '').trim() === ME_NAME);
      const toId = toMe ? ME : byName(a.to); if (!toId || toId === pid) continue;
      rec = await addMsg(gid, { ...base, type: 'transfer', content: '', extra: { amount: amt, to: toId, toName: toMe ? '我' : memberOf(g, personas, toId).name, note: clip(a.note || '', 40), status: 'pending' } });
    }
    else if (t === 'redpacket') {
      const total = Math.round((Number(a.total) || 0) * 100) / 100; if (total <= 0) continue;
      const kind = ['lucky', 'exclusive', 'password', 'voice'].includes(a.kind) ? a.kind : 'lucky';
      let count = kind === 'exclusive' ? 1 : Math.max(1, Math.min(20, Number(a.count) || 3));
      const toMe = kind === 'exclusive' && (/^(我|用户)$/.test(String(a.to || '').trim()) || String(a.to || '').trim() === ME_NAME);
      const toId = kind === 'exclusive' ? (toMe && g.includeMe ? ME : byName(a.to)) : '';
      if (kind === 'exclusive' && !toId) continue;
      rec = await addMsg(gid, { ...base, type: 'redpacket', content: '', extra: { kind, total, count, to: toId, toName: toId ? (toId === ME ? '我' : memberOf(g, personas, toId).name) : '',
        password: (kind === 'password' || kind === 'voice') ? clip(a.password || '恭喜发财', 20) : '', greeting: clip(a.greeting || '恭喜发财', 30),
        amounts: kind === 'exclusive' ? [total] : splitLucky(total, count), grabs: [], expiresAt: Date.now() + RP_TTL } });
    }
    else if (t === 'grab') {
      const m = findById([...all, ...out], a.id); if (!m || m.type !== 'redpacket') continue;
      const r = grabPacket(m, pid, name); if (!r.ok) continue;
      out.push(m); // 红包卡片的「已领 n/x」跟着刷新
      // 语音红包：这一轮还没发语音说那句话的，替 TA 补一条语音条（气泡上看得到 TA 说了）
      if (m.extra?.kind === 'voice' && !out.some(o => o.speakerId === pid && o.type === 'voice')) {
        const vr = await addMsg(gid, { ...base, type: 'voice', content: m.extra.password, extra: { sec: Math.max(1, Math.ceil(String(m.extra.password).length / 4)) } });
        out.push(vr);
      }

      await putMsg(m);
      if (m.speakerId === ME) { /* 我的红包被领走：钱早已付出 */ }
      rec = await addMsg(gid, { role: 'system', type: 'notice', speakerId: pid, speaker: name, content: `${name} 领取了 ${m.speaker || '我'} 的红包`, extra: { rp: m.id, amount: r.amount } });
    }
    else if (t === 'accept' || t === 'return') {
      const m = findById([...all, ...out], a.id); if (!m || m.type !== 'transfer' || m.extra?.to !== pid || m.extra?.status !== 'pending') continue;
      m.extra.status = t === 'accept' ? 'accepted' : 'returned'; await putMsg(m);
      if (t === 'return' && m.speakerId === ME) await walletCredit(m.extra.amount, `${name} 退回转账`, g.name);
      rec = await addMsg(gid, { role: 'system', type: 'notice', speakerId: pid, speaker: name, content: `${name} ${t === 'accept' ? '已收款' : '退回了转账'} ${money(m.extra.amount)}`, extra: { tf: m.id } });
    }
    else if (t === 'vote') {
      const m = findById([...all, ...out], a.id); if (!m || m.type !== 'vote') continue;
      const i = Math.max(0, (Number(a.option) || 1) - 1); const opts = m.extra.options || [];
      if (!opts[i] || opts.some(o => (o.voters || []).includes(pid))) continue;
      opts[i].voters = [...(opts[i].voters || []), pid]; await putMsg(m); out.push(m); continue;
    }
    else if (t === 'poll' && a.title && Array.isArray(a.options) && a.options.length >= 2) {
      rec = await addMsg(gid, { ...base, type: 'vote', content: '', extra: { title: clip(a.title, 40), options: a.options.slice(0, 8).map(o => ({ text: clip(o, 30), voters: [] })) } });
    }
    else if (t === 'relay') {
      const m = findById([...all, ...out], a.id); if (!m || m.type !== 'relay' || !a.text) continue;
      m.extra.entries = [...(m.extra.entries || []), { who: pid, name, text: clip(a.text, 60) }]; await putMsg(m); out.push(m); continue;
    }
    else if (t === 'dm' && a.text && g.settings.allowDM && g.includeMe) {
      const p = personas.find(x => x.id === pid);
      await deliverDM(pid, p, clip(a.text, 400));
      rec = await addMsg(gid, { role: 'system', type: 'dm-note', speakerId: pid, speaker: name, content: `${name} 私信了你`, extra: { text: clip(a.text, 400) } });
    }
    if (rec) out.push(rec);
  }
  g = await loadGroup(gid);
  if (out.length) {
    const lastPub = [...out].reverse().find(m => m.role === 'assistant');
    g.unread = (g.unread || 0) + out.filter(m => m.role === 'assistant').length;
    g.lastPreview = lastPub ? lastPub : g.lastPreview;
    await saveGroup(g, { touch: true });
  }
  maybeAutoSummary(gid).catch(() => {});
  return { ok: true, messages: out, raw };
}

/** 领红包：改写 m.extra，返回金额 */
export function grabPacket(m, who, name) {
  const x = m.extra || {};
  if (rpState(m) !== 'open') return { ok: false, error: rpState(m) === 'expired' ? '红包已过期' : '红包已被领完' };
  if ((x.grabs || []).some(g => g.who === who)) return { ok: false, error: '已经领过了' };
  if (x.kind === 'exclusive' && x.to !== who) return { ok: false, error: '这是给别人的专属红包' };
  if (m.speakerId === who && x.kind === 'exclusive') return { ok: false, error: '不能领自己的专属红包' };
  const amount = (x.amounts || [])[(x.grabs || []).length] || 0;
  x.grabs = [...(x.grabs || []), { who, name, amount, at: Date.now() }];
  m.extra = x;
  return { ok: true, amount };
}

// ---------- 总结 ----------
export const DEFAULT_SUMMARY_PROMPT = '把下面这段群聊压缩成一段 150 字以内的前情总结：谁和谁发生了什么、关系有什么变化、留下了什么悬念。只写事实，不评价，只输出总结正文。';
export async function summarize(gid, { manual = false } = {}) {
  const cfg = await getConfig();
  if (!chatReady(cfg)) return { ok: false, error: '还没配置 API' };
  const g = await loadGroup(gid); if (!g) return { ok: false };
  const all = (await groupMessages(gid)).filter(m => !['dm-note', 'opinion'].includes(m.type));
  const since = g.settings.summary.lastCount || 0;
  const slice = manual ? all.slice(-Math.max(20, Math.min(200, all.length))) : all.slice(since);
  if (slice.length < 4) return { ok: false, error: '新消息太少，先多聊几句' };
  let text = '';
  try {
    text = await completeChat([{ role: 'user', content: slice.map(lineOf).join('\n') }],
      { temperature: 0.4, maxTokens: 400, system: (g.settings.summary.prompt || DEFAULT_SUMMARY_PROMPT) });
  } catch (e) { return { ok: false, error: '总结失败' }; }
  text = String(text || '').replace(/```/g, '').trim();
  if (!text) return { ok: false, error: '总结失败' };
  const rec = { id: store.uid(), text, createdAt: Date.now(), count: slice.length, manual };
  g.summaries = [...g.summaries, rec].slice(-30);
  g.settings.summary = { ...g.settings.summary, lastAt: Date.now(), lastCount: all.length };
  await saveGroup(g);
  // 同步到角色：每个成员各记一条场景记忆，私聊里 TA 也记得群里的事
  if (g.settings.memSync.syncToRole) {
    try {
      const M = await import('../../../system/memory-system.js?v=20261228175308');
      for (const pid of g.memberIds) await M.addScene(pid, '群聊·' + g.name, text, { groupId: g.id });
    } catch (_) {}
  }
  return { ok: true, summary: rec };
}
let summarizing = false;
export async function maybeAutoSummary(gid) {
  if (summarizing) return;
  const g = await loadGroup(gid); if (!g || !g.settings.summary.auto) return;
  const S = g.settings.summary;
  const all = await groupMessages(gid);
  const due = S.mode === 'day'
    ? (Date.now() - (S.lastAt || g.createdAt || 0) >= (Number(S.days) || 1) * 86400000 && all.length - (S.lastCount || 0) >= 4)
    : (all.length - (S.lastCount || 0) >= (Number(S.every) || 60));
  if (!due) return;
  summarizing = true;
  try { await summarize(gid); } finally { summarizing = false; }
}

// ---------- 翻译 ----------
export async function translateMsg(m, lang) {
  if (!m || !['text', 'voice'].includes(m.type) || !m.content) return '';
  try {
    const T = await import('../../../translation.js?v=20261228175308');
    const from = T.detectLanguage(m.content);
    if (from === lang) return '';
    return await T.translateText(m.content, from, lang, { timeout: 8000 });
  } catch (_) { return ''; }
}
