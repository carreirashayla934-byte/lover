// js/group-engine.js
// 群聊 / @成员 / 对话流调度 / 导演提示：模仿对方群聊引擎的纯逻辑层。
// 沿用已有 fhGroups 数据（feature-panels.js 的「群聊 / @成员」面板），不重画界面。
import * as store from './store.js?v=20261222180000';

const A = () => window.__pbInner;
const KV_TURNS = 'groupTurnState';

export function listGroups() { return store.kvGet('fhGroups', []) || []; }
export function getGroup(id) { return listGroups().find(g => g.id === id) || null; }
export function createGroup({ name, world = '', members = [] }) {
  const all = listGroups();
  const g = { id: store.uid(), name: String(name || '').trim(), world, members, createdAt: Date.now() };
  all.unshift(g); store.kvSet('fhGroups', all); return g;
}
export function deleteGroup(id) { store.kvSet('fhGroups', listGroups().filter(g => g.id !== id)); }

/** @成员 解析：支持全角 ＠、中文逗号分隔、去重、保留顺序。 */
export function parseMentions(text) {
  const src = String(text || '').replace(/＠/g, '@');
  const out = [];
  const re = /@([^\s@,，、:：]+)/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const n = m[1].trim();
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

/** 对话流调度：被 @ 的优先，其次按成员轮转，最后按上次发言者顺延；返回本轮应发言的角色名数组。 */
export function scheduleTurn(group, { lastSpeaker = '', mentioned = [], maxSpeakers = 2 } = {}) {
  const members = (group?.members || []).filter(Boolean);
  if (!members.length) return [];
  const all = store.kvGet(KV_TURNS, {}) || {};
  const st = all[group.id] || { cursor: 0, history: [] };
  const picks = [];
  for (const n of mentioned) if (members.includes(n) && !picks.includes(n)) picks.push(n);
  if (!picks.length) {
    const start = Math.max(0, members.indexOf(lastSpeaker) + 1) || st.cursor || 0;
    for (let i = 0; i < members.length && picks.length < maxSpeakers; i++) {
      const n = members[(start + i) % members.length];
      if (n !== lastSpeaker && !picks.includes(n)) picks.push(n);
    }
  }
  if (!picks.length) picks.push(members[st.cursor % members.length]);
  st.cursor = (members.indexOf(picks[picks.length - 1]) + 1 + members.length) % members.length;
  st.history = [...(st.history || []), ...picks].slice(-20);
  all[group.id] = st; store.kvSet(KV_TURNS, all);
  return picks;
}

/** 导演提示：谁该发言、不发言的不出、每角色各出一份状态值与内心。 */
export function buildDirectorPrompt(group, { speakers = [], lastSpeaker = '', sessionId = '' } = {}) {
  const cfg = A()?.getRegionConfig?.(sessionId);
  const section = A()?.resolveRegionSection ? A().resolveRegionSection(cfg || { mode: 'native' }, 'group') : '';
  return [
    `【群聊导演】当前群「${group?.name || '未命名群'}」，成员：${(group?.members || []).join('、') || '（空）'}。`,
    group?.world ? `【群世界观】${group.world}` : '',
    `【本轮发言】只让 ${speakers.join('、') || '（无人）'} 发言；不发言的角色不要输出任何状态值、内心或消息。`,
    lastSpeaker ? `【上一位发言】${lastSpeaker}，不要立刻重复同一个人。` : '',
    '【输出格式】每个发言角色各写一个 [角色名]: 块，块内先状态值与 [内心]...[/内心]，再写消息正文；块之间用空行分隔。',
    section,
  ].filter(Boolean).join('\n');
}

/** 按 [角色名]: 块切分一次群聊回复，每块各自解析，角色状态链独立。 */
export function splitGroupReply(raw, { roleIdPrefix = '' } = {}) {
  const src = String(raw || '');
  const re = /(?:^|\n)\s*\[?([^\s\[\]:：\n]{1,20})\]?\s*[:：]\s*/g;
  const marks = []; let m;
  while ((m = re.exec(src)) !== null) marks.push({ name: m[1].trim(), start: m.index, bodyStart: re.lastIndex });
  if (!marks.length) return [{ name: '', raw: src, parsed: A()?.parseInnerResponse?.(src, []) || { cleanText: src } }];
  return marks.map((mk, i) => {
    const body = src.slice(mk.bodyStart, i + 1 < marks.length ? marks[i + 1].start : src.length).trim();
    const rid = roleIdPrefix ? `${roleIdPrefix}:${mk.name}` : mk.name;
    const prev = A()?.getStateChain?.(rid) || [];
    const parsed = A()?.parseInnerResponse?.(body, prev) || { cleanText: body, stateValues: prev, innerMonologue: '', statusPanel: '' };
    if (parsed.stateValues?.length) A()?.saveStateChain?.(rid, parsed.stateValues);
    if (parsed.innerMonologue) A()?.recordAppThought?.('memory', rid, parsed.innerMonologue, { kind: 'group', group: mk.name });
    return { name: mk.name, raw: body, parsed };
  });
}

/** 供面板「试跑一轮」用：算出导演提示 + 本轮发言名单，不发请求。 */
export function previewTurn(groupId, { lastSpeaker = '', userText = '', sessionId = '' } = {}) {
  const g = getGroup(groupId);
  if (!g) return null;
  const mentioned = parseMentions(userText);
  const speakers = scheduleTurn(g, { lastSpeaker, mentioned });
  return { group: g, mentioned, speakers, prompt: buildDirectorPrompt(g, { speakers, lastSpeaker, sessionId }) };
}

export function initGroupEngine() {
  window.pbGroup = { listGroups, getGroup, createGroup, deleteGroup, parseMentions, scheduleTurn, buildDirectorPrompt, splitGroupReply, previewTurn };
  return window.pbGroup;
}
