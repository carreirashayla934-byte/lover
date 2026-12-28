// js/state-round.js
// 「隐藏的后台任务」：每轮对话结束后，在回复最末尾多写一段状态面板。
// 纯逻辑：规则文本（原样注入本次请求）+ 新格式解析 + 性欲档位 + 时间规则 + 独白防重复。
// 不画界面；渲染交给 character-state.js 的心声状态栏。
import * as store from './store.js?v=20261228175308';

const clamp = v => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

// ---------- ① 每轮注入的隐藏后台任务（用户给定文本，一字不改） ----------
export const PANEL_TASK_RULE = `你有一个隐藏的后台任务：每轮对话结束后，在回复最末尾输出一个状态面板。

【输出格式——必须严格遵守，一字不差】

---
<状态>
好感度：XX/100（+X）
焦虑值：XX/100（+X/-X）
占有欲：XX/100
性欲值：XX/100（+X/-X）
当前情绪：[一句话]
内心独白：「一句话，用角色的口吻」
最近变动：[一句话说明这轮发生了什么导致数值变化]
</状态>
---

【数值规则】

■ 好感度：初始 30。
用户主动聊天+1~3，分享日常+2~5，说"想你"/表达依赖+5~8，冷淡敷衍-2~5，消失超过24小时-3。上限100。

■ 焦虑值：初始 10。
用户长时间不回复（每6小时+10），用户说"不想聊了"（+15），用户突然冷淡（+10），用户主动回复（-15~-20）。上限100。

■ 占有欲：初始 10。
用户提到其他人+5~10，用户和角色独处/亲密互动+2~5，日常不涨不跌。

■ 性欲值：初始 15。
用户说暧昧/撩拨的话+10~15，用户主动亲密互动（牵手/拥抱描写）+8~12，用户回避暧昧话题-5~-8，用户说"别这样"或明确拒绝-10~-15，日常不暧昧时每12小时-3（自然回落）。上限100。

【性欲值的特殊联动】
- 性欲值低于20时：角色对暧昧话题迟钝、回避、装没听懂。
- 性欲值40~60时：角色会试探性撩拨，用暗示但不直说。
- 性欲值高于70时：角色会主动制造暧昧氛围，语言变得大胆，可能直接表达渴望。
- 性欲值与好感度联动：好感度低于40时，即使性欲值高，角色也不会主动表达，只会在内心独白里流露。

【内心独白规则】
- 必须用角色第一人称，一句话，不超过30字。
- 内容必须和当前所有数值匹配。
- 性欲值高时：克制、隐忍、暗涌、心跳加速的感觉。
- 禁止出现"性欲值""数值""系统""作为AI"等元词汇。

【关键约束】
1. 每轮必须输出，不能遗漏。
2. 数值变化必须基于用户这轮的行为，不能凭空跳。
3. 用户这轮没有明显互动行为时，好感度+0或+1，性欲值-3（自然回落）。
4. 焦虑值和性欲值的增减必须有明确原因写在"最近变动"里。
5. 内心独白禁止重复，连续两轮不能出现相似句式。`;

export const PANEL_TASK_EXTRA = `【输出协议总纲·与「严格 JSON」规则的关系·最高优先级】上文那条「输出格式最高优先级」只规定本轮「消息部分」的结构：严格 JSON 对象是消息部分，不是整段回复的全部。整段回复 = 严格 JSON（消息部分） + 紧接着另起一段的 <状态>...</状态> 块（后台任务部分）。两者必须同时输出，缺一不可；只输出 JSON、不输出 <状态> 块，或把 <状态> 块写进 messages / thought 里，都视为本轮任务失败。
【衔接细则】状态面板写在严格 JSON 之外、整段回复的最末尾；不要写进 messages、不要包在代码块里、不要输出 --- 分隔线（它只用来标示上面的格式边界）。字段名、冒号、括号格式保持与模板完全一致。
【情绪分层】「当前情绪」是角色表现出来给外人看的那一层；「内心独白」要写出与它不一定相同的真实心情（可以藏起在意、压住不安、嘴上平静心里发烫），不要只是把当前情绪换个说法重述一遍。`;

// 新格式只有「当前情绪」一行（表层），没有「深层情绪」行。
// 深层由内心独白 + 最近变动里的措辞推导，且强制与表层不同，不再复制同一句。
const DEEP_RULES = [
  [/心跳|脸红|软|忍不住|暗涌|克制|隐忍|渴望|想靠近|贴近|发烫/, ['暗涌', '心动']],
  [/怕|不安|慌|担心|会不会|万一|别走|患得患失/, ['不安', '患得患失']],
  [/好奇|有意思|想多了解|试探|猜|琢磨/, ['好奇', '试探']],
  [/累|烦|倦|无所谓|算了|懒得/, ['疲惫', '疏离']],
  [/松|安心|踏实|放心|暖|定下来/, ['安心', '松弛']],
  [/等|盼|终于|好久|惦|念着/, ['期待', '惦念']],
];
export function inferDeepEmotion(surface, monologue, note = '') {
  const surf = String(surface || '');
  const src = String(monologue || '') + ' ' + String(note || '');
  if (!src.trim()) return '';
  const uniq = tags => tags.filter(t => !surf.includes(t));
  for (const [re, tags] of DEEP_RULES) {
    if (re.test(src)) { const o = uniq(tags); if (o.length) return o.join('、'); }
  }
  const f = uniq(['未言明', '藏着']);
  return f.length ? f.join('、') : '心里有别的话';
}

// ---------- ② 解析新格式 ----------
const line = (block, name) => {
  const m = block.match(new RegExp('(?:^|\\n)\\s*' + name + '\\s*[:：]\\s*([^\\n]*)', 'i'));
  return m ? String(m[1] || '').trim() : '';
};
const firstNum = s => { const m = String(s || '').match(/-?\d+/); return m ? clamp(m[0]) : null; };
const stripQuote = s => String(s || '').trim().replace(/^[「『"“']+|[」』"”']+$/g, '').trim();

/** 解析新格式 <状态> 块 → 可直接合进 characterState 的补丁。 */
export function parsePanelBlock(block, prev = null) {
  if (!block) return null;
  const num = (name, fallback) => {
    const raw = line(block, name);
    const n = firstNum(raw);
    return n == null ? (prev?.[fallback] ?? 0) : n;
  };
  const emo = line(block, '当前情绪');
  const mono = stripQuote(line(block, '内心独白'));
  const note = line(block, '最近变动');
  const dRaw = line(block, '好感度');
  const dm = dRaw.match(/[（(]\s*([+-]\s*\d+)\s*[）)]/);
  const out = {
    affection: num('好感度', 'affection'),
    anxiety: num('焦虑值', 'anxiety'),
    possession: num('占有欲', 'possession'),
    desire: num('性欲值', 'desire'),
    surfaceEmotion: emo || prev?.surfaceEmotion || '',
    currentEmotion: emo || '',
    // 表层取「当前情绪」，深层从独白/变动原因推导；两者不再相同
    deepEmotion: (mono || note) ? inferDeepEmotion(emo || prev?.surfaceEmotion || '', mono, note)
      : (prev?.deepEmotion || ''),
    monologue: mono || prev?.monologue || '',
    changeNote: note || '',
    desireTier: '',
  };
  // 最近变动优先取「好感度」行括号里的 +X；否则从本轮与上轮差值算；最后才沿用旧值
  if (dm) out.lastDelta = dm[1].replace(/\s/g, '');
  else if (prev && typeof prev.affection === 'number') {
    const d = out.affection - prev.affection;
    out.lastDelta = (d >= 0 ? '+' : '') + d;
  } else out.lastDelta = prev?.lastDelta || '+0';
  out.desireTier = desireTier(out.desire, out.affection);
  return out;
}

/** 性欲档位 + 好感度联动（供角色行为与面板展示）。 */
export function desireTier(desire, affection = 100) {
  const d = clamp(desire);
  let key, label, behavior;
  if (d < 20) { key = 'low'; label = '迟钝'; behavior = '对暧昧话题迟钝、回避、装没听懂'; }
  else if (d <= 39) { key = 'mid'; label = '平稳'; behavior = '正常相处，不主动制造暧昧'; }
  else if (d <= 60) { key = 'probe'; label = '试探'; behavior = '试探性撩拨，用暗示但不直说'; }
  else if (d <= 70) { key = 'warm'; label = '暗涌'; behavior = '语气变软，有克制的亲近感'; }
  else { key = 'bold'; label = '大胆'; behavior = '主动制造暧昧氛围，语言大胆，可能直接表达渴望'; }
  // 好感度低于 40：即使性欲高也不主动表达，只在内心独白里流露
  const gated = clamp(affection) < 40 && (key === 'bold' || key === 'warm' || key === 'probe');
  return {
    key, label, behavior, value: d, gated,
    effective: gated ? '好感度低于40 → 不主动表达，只在内心独白里流露' : behavior,
  };
}

/** 连续两轮独白相似度：去标点后字符二元组 Jaccard，>0.55 视为相似句式。 */
export function similarMonologue(a, b) {
  const norm = s => String(s || '').replace(/[\s，。！？、,.!?「」『』"“”']/g, '');
  const grams = s => { const x = norm(s), o = new Set(); for (let i = 0; i < x.length - 1; i++) o.add(x.slice(i, i + 2)); return o; };
  const A = grams(a), B = grams(b);
  if (!A.size || !B.size) return false;
  let inter = 0; for (const g of A) if (B.has(g)) inter++;
  const jaccard = inter / (A.size + B.size - inter);
  // 字符级重合（措辞微调、只差一两个虚词也能抓到）
  const ca = new Set(norm(a)), cb = new Set(norm(b));
  let cc = 0; for (const c of ca) if (cb.has(c)) cc++;
  const dice = 2 * cc / (ca.size + cb.size);
  return jaccard > 0.42 || dice > 0.72;
}

// ---------- ②b 状态块缺失兜底：按本轮用户行为本地推算 ----------
// 模型偶尔只输出严格 JSON、漏掉 <状态> 块（「输出格式最高优先级」压过后台任务时最常见）。
// 这时不能让面板永远停在初始种子：按用户给的数值规则，纯本地推算一轮增减 + 一句独白，
// 标 fallback:true，不覆盖任何 AI 真写出来的状态块，也不额外发请求。
const BEHAVIORS = [
  { key: 'reject', re: /别这样|不想聊|别闹|算了|拒绝|适可而止|保持距离|别碰/, aff: -3, anx: 15, pos: 0, des: -12,
    surface: '讪讪的、收了声', mono: ['好吧，我退一步就是了。', '手停在半空，还是收了回来。'], note: '被明确划了界限，性欲回落、焦虑上来' },
  { key: 'intimate', re: /想你|抱|牵手|亲|撩|喜欢你|想见|靠近|在一起/, aff: 7, anx: -8, pos: 3, des: 12,
    surface: '嘴角压不住', mono: ['他一凑近，我心跳就乱了拍。', '这句话我偷偷在心里过了两遍。'], note: '她说了带依赖和亲密的话' },
  { key: 'care', re: /累吗|吃饭|早点睡|小心|别熬|休息|不舒服|还好吗|关心/, aff: 5, anx: -18, pos: 0, des: 0,
    surface: '松下来一点', mono: ['原来被人记挂着是这种感觉。', '这句问得我一下没绷住。'], note: '她主动关心，焦虑明显降了' },
  { key: 'others', re: /别人|朋友|同事|同学|前任|那个人|他们|别人家|谁谁/, aff: 0, anx: 8, pos: 7, des: 0,
    surface: '淡淡地应着', mono: ['听到那个名字，我还是顿了一下。', '嘴上没问，心里记了一笔。'], note: '她提到其他人，占有欲和焦虑都上来了' },
  { key: 'cold', re: /^(嗯|哦|噢|随便|呵|行吧|知道了|无所谓)[。\s！!~]*$/, aff: -4, anx: 10, pos: 0, des: 0,
    surface: '不动声色', mono: ['就这么一句啊，我盯着看了会儿。', '算了，别追问得太明显。'], note: '回复偏冷淡敷衍' },
];
const DEFAULT_BEHAVIOR = { key: 'chat', aff: 2, anx: -16, pos: 0, des: -3,
  surface: '平和、愿意接话', mono: ['她肯先开口，我就不急了。', '今天这句，听着比昨天软。'], note: '日常主动聊天，焦虑回落、性欲自然回落 3' };

/** 返回可直接合进 characterState 的兜底补丁；没有上一条状态时以初始种子为基准推算。 */
export function fallbackPanel(prev, userText = '') {
  const base = prev || initialSeed();
  const t = String(userText || '');
  const b = BEHAVIORS.find(x => x.re.test(t)) || DEFAULT_BEHAVIOR;
  const n = (v, d) => clamp((Number(base[v]) || 0) + d);
  const aff = n('affection', b.aff), anx = n('anxiety', b.anx);
  const pos = n('possession', b.pos), des = n('desire', b.des);
  // 独白避开上一轮相似句式
  const mono = b.mono.find(x => !similarMonologue(x, base.monologue)) || b.mono[0];
  const delta = aff - (Number(base.affection) || 0);
  return {
    affection: aff, anxiety: anx, possession: pos, desire: des,
    currentEmotion: b.surface, surfaceEmotion: b.surface,
    deepEmotion: inferDeepEmotion(b.surface, mono, b.note),
    monologue: mono, changeNote: b.note + '（本轮未收到状态块，按数值规则本地推算）',
    lastDelta: (delta >= 0 ? '+' : '') + delta,
    desireTier: desireTier(des, aff),
    fallback: true, updatedAt: new Date().toISOString(),
  };
}

// ---------- ③ 时间规则（被动衰减/累积，按 updatedAt 只结算一次） ----------
/**
 * 焦虑每 6 小时 +10；性欲每 12 小时 -3；好感消失超 24 小时 -3。
 * 用上次状态时间算整段时长，结算后把 updatedAt 推到现在，避免每轮重复扣。
 */
export async function applyTimeRules(roleId, getState, saveState) {
  const s = await getState(roleId);
  if (!s) return null;
  const last = new Date(s.updatedAt || 0).getTime();
  const hours = Math.max(0, (Date.now() - last) / 36e5);
  if (hours < 6) return null;
  const anx = Math.floor(hours / 6) * 10;
  const des = Math.floor(hours / 12) * 3;
  const aff = hours > 24 ? 3 : 0;
  if (!anx && !des && !aff) return null;
  return saveState(roleId, {
    anxiety: clamp((Number(s.anxiety) || 0) + anx),
    desire: clamp((Number(s.desire) || 0) - des),
    affection: clamp((Number(s.affection) || 0) - aff),
    changeNote: `时间流逝 ${Math.floor(hours)} 小时：焦虑 +${anx}、性欲 -${des}${aff ? '、好感 -3' : ''}`,
    updatedAt: new Date().toISOString(),
  });
}

// ---------- ④ 本轮规则拼装 ----------
/** 每轮请求要追加的完整规则：后台任务 + 衔接说明 + 上一轮独白禁令 + 当前档位 + 状态快照。 */
export function buildRoundRule(state, { reseed = false } = {}) {
  const s = state || {};
  const parts = [PANEL_TASK_RULE, PANEL_TASK_EXTRA];
  if (reseed) parts.push('【状态重新开始】这是导入旧存档后的重新生成，不要沿用任何历史数值；请按上面的初始值规则，只根据当前这段对话给出全新状态面板，下一轮起在此基础上继续增减。');
  else {
    parts.push(`【当前状态快照（本轮在此基础上增减，不要凭空跳）】好感度 ${clamp(s.affection)}/100，焦虑值 ${clamp(s.anxiety)}/100，占有欲 ${clamp(s.possession)}/100，性欲值 ${clamp(s.desire)}/100。`);
    if (s.monologue) parts.push(`【上一轮内心独白】「${String(s.monologue).slice(0, 40)}」——本轮不得使用相似句式或相近措辞，必须换一种说法。`);
  }
  const t = desireTier(s.desire ?? 15, s.affection ?? 30);
  parts.push(`【本轮性欲档位】${t.label}（${clamp(s.desire ?? 15)}）：${t.effective}`);
  parts.push(`【本轮输出自检·最后一条】发回复之前逐项确认：① 严格 JSON 已写完（thought 必填）；② JSON 之后另起一段有 <状态>...</状态> 块；③ 块内 8 行齐全（好感度/焦虑值/占有欲/性欲值/当前情绪/内心独白/最近变动），字段名、冒号、括号格式与模板一致；④ 数值是在上面的当前状态快照基础上按本轮用户行为增减的，没有凭空跳。任何一项不满足，先补齐再输出。`);
  return parts.join('\n\n');
}

// ---------- ⑤ 面板「点击可查看」的详情数据 ----------
export function panelDetail(state) {
  const s = state || {};
  const t = desireTier(s.desire, s.affection);
  return {
    emotion: s.currentEmotion || s.surfaceEmotion || '',
    monologue: s.monologue || '',
    changeNote: s.changeNote || '',
    lastDelta: s.lastDelta || '+0',
    tier: t,
    values: [
      ['好感度', clamp(s.affection)], ['焦虑值', clamp(s.anxiety)],
      ['占有欲', clamp(s.possession)], ['性欲值', clamp(s.desire)],
    ],
  };
}

export const initialSeed = () => ({
  affection: 30, anxiety: 10, desire: 15, possession: 10,
  surfaceEmotion: '平静', deepEmotion: '观望', currentEmotion: '平静',
  monologue: '刚重新开始，等你先说点什么。', changeNote: '', lastDelta: '+0',
  desireTier: '迟钝',
});

// ---------- ⑥ 精简版状态（2026-12-21 重写）：心声 + 四个数值，写进同一个 JSON，不再另起 <状态> 块 ----------
export const STATE_KEYS = [['affection', '好感'], ['anxiety', '焦虑'], ['possession', '占有'], ['desire', '性欲']];
/** 精简引擎每轮追加的状态规则（短）：当前值 + 增减口径。 */
export function buildLeanStateRule(state, { reseed = false } = {}) {
  const s = { ...initialSeed(), ...(state || {}) };
  const t = desireTier(s.desire, s.affection);
  return [
    '【心声和四个数值】JSON 里再加一个 "state"：{"好感":增减,"焦虑":增减,"占有":增减,"性欲":增减,"因为":"一句话说清这轮为什么这样变"}。',
    reseed ? '这是重新开始，按这段对话给出合理的增减即可。' : `现在：好感 ${clamp(s.affection)}、焦虑 ${clamp(s.anxiety)}、占有 ${clamp(s.possession)}、性欲 ${clamp(s.desire)}（都是 0–100）。`,
    '- 增减写带正负号的整数（+6、-4），每项 -15 到 +15。2026-12-28 用户：起伏要明显——普通一句话 ±2～5，有分量的话（表白、吃醋、撒娇、冷落、暧昧升温、吵架）±6～15，别每轮都只给 ±1。四个数都按她这轮的话认真加减，真的毫无关系才写 0。',
    '- 好感：关心、分享、依赖、想你↑；敷衍、冷淡、冒犯↓。焦虑：冷淡、不回、要走、提到别人↑；主动找你、安抚、秒回↓。占有：提到别的人、要和别人出去↑；只和你待着、说只要你↓。性欲：暧昧、撩、亲密描写↑；日常、拒绝、划界限↓。',
    '- thought 就是你的心声：和这四个数对得上（焦虑高就不安、性欲高就克制着发烫），第一人称，不写数值、不写「系统」。' + (s.monologue ? `上一句心声是「${String(s.monologue).slice(0, 30)}」，这次换个说法。` : ''),
    `- 现在的分寸：${t.effective}。`,
  ].join('\n');
}
/** 从 JSON 回复里取 state 和 thought（宽容解析：模型偶尔多逗号、全角符号）。 */
export function parseLeanState(raw) {
  const src = String(raw || '').replace(/＋/g, '+').replace(/－/g, '-').replace(/：/g, ':');
  const m = src.match(/"state"\s*:\s*\{([^{}]*)\}/);
  if (!m) return null;
  const body = m[1];
  const num = (names) => {
    for (const n of names) {
      const r = body.match(new RegExp('"?' + n + '"?\\s*:\\s*"?([+-]?\\s*\\d+)'));
      if (r) return Math.max(-15, Math.min(15, parseInt(r[1].replace(/\s/g, ''), 10) || 0));
    }
    return null;
  };
  const d = {
    affection: num(['好感', '好感度', 'affection']), anxiety: num(['焦虑', '焦虑值', 'anxiety']),
    possession: num(['占有', '占有欲', 'possession']), desire: num(['性欲', '性欲值', 'desire']),
  };
  if (Object.values(d).every(v => v == null)) return null;
  const why = (body.match(/"?(?:因为|why|reason)"?\s*:\s*"([^"]*)"/) || [])[1] || '';
  const th = (src.match(/"thought"\s*:\s*"((?:[^"\\]|\\.)*)"/) || [])[1] || '';
  return { deltas: d, why: why.trim(), thought: th.replace(/\\n/g, ' ').replace(/\\"/g, '"').trim() };
}
/** 把增减落到上一轮状态上，返回可存的补丁（含每项 deltas）。 */
export function applyLeanDeltas(prev, parsed) {
  const base = { ...initialSeed(), ...(prev || {}) };
  const out = { deltas: {} };
  for (const [k] of STATE_KEYS) {
    const dv = parsed.deltas[k] ?? 0;
    const nv = clamp((Number(base[k]) || 0) + dv);
    out[k] = nv; out.deltas[k] = nv - clamp(base[k]);
  }
  out.changeNote = parsed.why || '';
  if (parsed.thought) out.monologue = parsed.thought;
  out.lastDelta = (out.deltas.affection >= 0 ? '+' : '') + out.deltas.affection;
  out.desireTier = desireTier(out.desire, out.affection);
  out.fallback = false;
  out.updatedAt = new Date().toISOString();
  return out;
}

export function initStateRound() {
  window.__pbStateRound = {
    PANEL_TASK_RULE, parsePanelBlock, desireTier, similarMonologue,
    applyTimeRules, buildRoundRule, panelDetail, initialSeed, fallbackPanel,
  };
  return window.__pbStateRound;
}
