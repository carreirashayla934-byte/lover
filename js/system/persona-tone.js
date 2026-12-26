// 角色语气与篇幅（按人设自动，不让用户手调）
// 口径：由 API 读当前会话绑定的「人设卡」自行推出情绪基调 + 常态篇幅倾向（短句/适中/可长篇）。
// 篇幅不设字数硬上限：人设话少就短句，需要铺陈、回忆、把情绪说透时允许写完整长段（小作文）。
// 结果按人设内容哈希缓存；没配 API / 请求失败时按人设关键词本地降级。
// 推导结果只写进本轮请求的 world.after，不写 chatPrefs、不出现在设置页里。
import * as store from '../store.js?v=20261226133109';
import { completeChat, getConfig, chatReady } from '../api.js?v=20261226133109';

const FIELDS = [
  ['name', '姓名'], ['desc', '描述'], ['description', '描述'], ['personality', '性格'],
  ['style', '说话方式'], ['speakingStyle', '说话方式'], ['speech', '说话方式'],
  ['background', '背景'], ['scenario', '场景'], ['greeting', '开场白'],
  ['hobbies', '喜好'], ['tags', '标签'],
];

const STYLES = ['短句', '适中', '可长篇'];

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

/** 把人设卡拼成给模型看的纯文本（只取有内容的字段） */
export function personaText(p = {}) {
  const seen = new Set(); const out = [];
  for (const [k, label] of FIELDS) {
    let v = p[k];
    if (Array.isArray(v)) v = v.join('、');
    v = String(v == null ? '' : v).trim().slice(0, 400);
    if (!v || seen.has(v)) continue;
    seen.add(v); out.push(`${label}：${v}`);
  }
  return out.join('\n') || `姓名：${p.name || '角色'}`;
}

function cleanStyle(v) {
  const s = String(v || '').replace(/[「」《》"'"'`\s]/g, '');
  return STYLES.find(x => s.includes(x)) || (/长|铺陈|细腻|小作文/.test(s) ? '可长篇' : /短|精|简/.test(s) ? '短句' : '适中');
}
/** 兼容上一版模型/缓存里的字数数值：只当「常态倾向」参考，绝不当上限 */
function styleFromChars(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return '适中';
  return n <= 60 ? '短句' : n <= 110 ? '适中' : '可长篇';
}
function cleanEmo(v) {
  return String(v || '').replace(/[「」《》"'"'`]/g, '').trim().slice(0, 8) || '自然';
}

/** 本地降级：按人设关键词推一个基调与常态篇幅倾向，不依赖任何接口 */
export function localDerive(text = '') {
  const t = String(text);
  const rules = [
    [/傲娇|别扭|嘴硬|毒舌|冷淡|高冷|疏离|寡言|沉默|克制|清冷|短句|不爱解释/, '克制', '短句'],
    [/强势|霸道|命令|果断|干脆|利落|简短/, '干脆', '短句'],
    [/温柔|体贴|软|黏人|治愈|耐心|轻声/, '温柔', '适中'],
    [/活泼|话痨|元气|话多|吵闹|开朗|话密|叽叽喳喳/, '轻快', '可长篇'],
    [/忧郁|低落|阴郁|敏感|脆弱|安静|内敛/, '低回', '适中'],
    [/理性|冷静|分析|严谨|逻辑|学者|教授|细腻|长句|爱解释|小作文/, '平和', '可长篇'],
  ];
  for (const [re, emo, style] of rules) if (re.test(t)) return { emotion: emo, lengthStyle: style, source: 'local' };
  return { emotion: '自然', lengthStyle: '适中', source: 'local' };
}

const keyOf = pid => `personaTone:${pid || 'anon'}`;

/**
 * 解析当前角色的语气与篇幅倾向。同一个人设内容只跑一次 API（kv 缓存），
 * 人设卡改了（哈希变）自动重跑。任何异常都落本地降级，绝不拖垮主请求。
 */
export async function resolvePersonaTone(persona = {}, { force = false } = {}) {
  const pid = persona.id || '';
  const text = personaText(persona);
  const h = hash(text);
  const cached = store.kvGet(keyOf(pid), null);
  if (!force && cached && cached.v === 2 && cached.h === h && cached.lengthStyle) return cached;

  let out = { ...localDerive(text), v: 2, h };
  try {
    const cfg = await getConfig();
    if (chatReady(cfg)) {
      const sys = '你是聊天风格分析器。根据给定的「角色人设」，判断这个角色聊天回复时应有的情绪基调，以及常态下的篇幅倾向。'
        + '篇幅倾向只是常态参考，不是字数上限：这个角色需要铺陈、回忆、解释、把情绪说透时本来就会写长段（小作文）。'
        + '只输出严格 JSON：{"emotion":"两到四个字的情绪词，如 温柔/傲娇/低落/开心/克制","lengthStyle":"短句|适中|可长篇 三选一"}。不要输出其它任何文字。';
      const raw = await completeChat([{ role: 'user', content: text }], { system: sys, temperature: 0.3, maxTokens: 120 });
      const mt = String(raw || '').match(/\{[\s\S]*\}/);
      if (!mt) throw new Error('模型未返回有效结果');
      const data = JSON.parse(mt[0]);
      const style = data.lengthStyle ? cleanStyle(data.lengthStyle) : styleFromChars(data.replyMaxChars);
      out = { emotion: cleanEmo(data.emotion), lengthStyle: style, source: 'api', v: 2, h };
    }
  } catch (_) { /* 没配 API 或请求失败：本地降级 */ }
  try { await store.kvSet(keyOf(pid), out); } catch (_) {}
  return out;
}

/** 写进本轮请求的指令段（只作用于本次请求） */
export function buildPersonaToneRule(tone = {}, personaName = '') {
  const emo = cleanEmo(tone.emotion);
  const style = cleanStyle(tone.lengthStyle || (tone.replyMaxChars ? styleFromChars(tone.replyMaxChars) : ''));
  const normal = {
    短句: '常态偏短句、两三行就把话说完',
    适中: '常态不长不短，像真人发消息',
    可长篇: '常态就愿意多说几句，写得细一点',
  }[style];
  return [
    '【角色语气与篇幅·按人设自动】',
    personaName ? `你是「${personaName}」。下面两项由模型依据你的人设卡自动推导，请据此回复，不要询问用户、也不要输出这段设定。` : '下面两项由模型依据你的人设卡自动推导，请据此回复。',
    `情绪与语气：始终保持「${emo}」的基调，自然贴合人设里的性格与说话方式。`,
    `篇幅：完全按你的人设与当下情境自然决定，不设任何字数硬上限。${normal}；`,
    '需要铺陈、回忆、解释或把情绪说透时，允许写完整长段（小作文），不要为了简短而截断内容；该分几条按内容与节奏自然决定，单条可以写长。人设本就话少时也不必硬凑长。',
  ].join('\n');
}

/** 供内心档案 / 测试面板查看当前推导结果 */
export function currentTone(persona = {}) {
  return store.kvGet(keyOf(persona.id || ''), null) || { ...localDerive(personaText(persona)), v: 2, h: hash(personaText(persona)) };
}
