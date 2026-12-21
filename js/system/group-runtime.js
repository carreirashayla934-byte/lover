// js/system/group-runtime.js —— 对方「群聊/线下引擎」
// 真群聊：对话流调度、导演提示、@成员、每角色独立状态链；不是只有试跑壳。
import { cleanText, put, all, byIndex, uid, now, emit, kvGet, kvSet } from './base.js?v=20261221143000';

export async function listGroups() { return (await all('groupChats')) || []; }
export async function getGroup(id) { return (await listGroups()).find(g => g.id === id) || null; }
export async function createGroup({ name = '新群', world = '', members = [] } = {}) {
  const g = { id: uid('grp'), name, world, members: members.map((m, i) =>
    typeof m === 'string' ? { id: `m${i}`, name: m, personaId: '' } : { ...m, id: m.id || `m${i}` }),
    cursor: 0, createdAt: now(), updatedAt: now() };
  await put('groupChats', g); emit('sys-group-created', g); return g;
}

export function parseMentions(text, members = []) {
  const t = cleanText(text), out = [];
  const re = /@([^\s@，。！？、,]{1,12})/g; let m;
  while ((m = re.exec(t))) {
    const hit = members.find(x => x.name === m[1] || x.name?.startsWith(m[1]) || m[1]?.startsWith(x.name));
    out.push(hit ? hit.name : m[1]);
  }
  return [...new Set(out)];
}

/** 对话流调度：@成员优先，其余按 cursor 轮转，不发言的不出。 */
export function scheduleTurn(group, { lastSpeaker = '', mentioned = [], maxSpeakers = 2 } = {}) {
  const names = (group.members || []).map(m => m.name);
  const queue = [...new Set([...mentioned.filter(n => names.includes(n))])];
  let c = group.cursor || 0;
  const rest = names.filter(n => n !== lastSpeaker);
  while (queue.length < maxSpeakers && rest.length) {
    const n = rest[c % rest.length]; c++;
    if (!queue.includes(n)) queue.push(n);
    if (c > names.length * 2) break;
  }
  return { speakers: queue.slice(0, maxSpeakers), cursor: c, silent: names.filter(n => !queue.includes(n)) };
}

/** 导演提示：规定谁发言、谁沉默、每角色各出一份状态值与内心。 */
export function buildDirectorPrompt(group, { speakers = [], silent = [], sessionId = '' } = {}) {
  return [
    '【群聊导演提示】',
    `本轮发言：${speakers.join('、') || '（无人）'}；不发言的：${silent.join('、') || '（无）'}。`,
    '只写发言角色的消息，每个发言角色各出一份状态数值与内心想法；不发言的角色一律不出内容。',
    '格式：[角色名]:消息 换行；[角色名·状态栏]…[/状态栏]；[角色名·内心]…[/内心]。',
    group.world ? `群设定：${group.world}` : '',
  ].filter(Boolean).join('\n');
}

/** 按 [角色名]: 切块；每角色状态链独立（不串台）。
 *  对方「解析容错层」口径：标签 `[]`／全角 `【】`／漏方括号的裸名、中英文冒号都认，
 *  排除 [20:33] 这类纯数字时间戳，避免把时间当成角色。 */
export function splitGroupReply(raw) {
  const t = cleanText(raw), out = {};
  const push = (name, msg) => {
    const n = String(name || '').trim(), s = String(msg || '').trim();
    if (!n || /^\d{1,3}$/.test(n) || !s) return;
    (out[n] ||= []).push(s.slice(0, 200));
  };
  for (const line of t.split(/\n+/)) {
    const L = line.trim(); if (!L) continue;
    // ① 带标签：[角色名]: / 【角色名】：/ [角色名·状态栏]…
    const tagged = /^[\[【]\s*([^\]】:：]{1,24})\s*[\]】]\s*[:：]?\s*(.+)$/.exec(L);
    if (tagged) { push(tagged[1].replace(/[·・].*$/, ''), tagged[2]); continue; }
    // ② 裸名：角色名：消息 / 角色名: 消息
    const bare = /^([^\s\[\]【】:：,，。!?！？]{1,16})\s*[:：]\s*(.+)$/.exec(L);
    if (bare) push(bare[1], bare[2]);
  }
  return out;
}

/** 跑一轮：落 groupTurns + directorHints，返回完整调度结果。 */
export async function runTurn(groupId, { userText = '', lastSpeaker = '', sessionId = '', ai = false } = {}) {
  const g = await getGroup(groupId); if (!g) return null;
  const mentioned = parseMentions(userText, g.members);
  const { speakers, cursor, silent } = scheduleTurn(g, { lastSpeaker, mentioned });
  const prompt = buildDirectorPrompt(g, { speakers, silent, sessionId });
  const turn = { id: uid('turn'), groupId, mentioned, speakers, silent, userText: cleanText(userText),
    prompt, createdAt: now(), ai: false, byRole: {} };
  // 真群聊引擎：导演提示作为 system 真发一次 API，按 [角色名]: 切块、每角色独立成链
  if (ai) {
    try {
      const { completeChat, chatReady, getConfig } = await import('../api.js?v=20261221143000');
      const cfg = await getConfig();
      if (chatReady(cfg)) {
        const raw = await completeChat([{ role: 'user', content: cleanText(userText) || '（继续）' }],
          { temperature: 0.85, maxTokens: 900, system: prompt });
        turn.reply = cleanText(raw); turn.byRole = splitGroupReply(raw); turn.ai = !!turn.reply;
      }
    } catch (_) { /* 没配 API 或失败：仍落本地调度轮次 */ }
  }
  await put('groupTurns', turn);
  await put('directorHints', { id: uid('hint'), groupId, turnId: turn.id, prompt, createdAt: now() });
  await put('groupChats', { ...g, cursor, updatedAt: now() });
  emit('sys-group-turn', turn);
  return turn;
}
export const listTurns = (groupId) => byIndex('groupTurns', 'groupId', groupId);

/** 把旧 kv 群组一次性折进新表（迁移用）。 */
export async function migrateLegacyGroups() {
  const old = kvGet('fhGroups', []) || []; let n = 0;
  for (const g of old) {
    if (!g?.id) continue;
    await put('groupChats', { ...g, cursor: 0, createdAt: g.createdAt || now(), updatedAt: now() }); n++;
  }
  return n;
}
