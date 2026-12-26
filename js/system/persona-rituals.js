// 人设习惯（2026-12-26）：早晚来电、纪念日、说话声音，全部由 AI 读 TA 的人设来定，每个角色一份。
// 没配 API 就没有计划 = 什么都不做（规则：后台引擎不写占位内容）。人设改了会自动重新生成。
// kv personaRituals: { [roleId]: { sig, at, plan, failAt } }
// kv ritualDone:     { 'roleId:slot': 'YYYY-MM-DD' }   slot = morning | night | anni
import * as store from '../store.js?v=20261226164338';
import { completeChat, getConfig, chatReady } from '../api.js?v=20261226164338';

const PLAN_KEY = 'personaRituals';
const DONE_KEY = 'ritualDone';
const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const mins = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim()); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const clamp = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d; };

async function personaText(persona) {
  if (!persona) return '';
  let t = '';
  try { const { buildPersonaBlock } = await import('../apps/persona.js?v=20261226164338'); t = buildPersonaBlock(persona) || ''; } catch (_) {}
  if (!t) t = [persona.description, persona.personality, persona.persona, persona.prompt, JSON.stringify(persona.fields || {})].filter(Boolean).join('\n');
  return String(t).slice(0, 3000);
}
function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h >>> 0); }

const allPlans = () => store.kvGet(PLAN_KEY, {}) || {};
export function cachedPlan(roleId) { return allPlans()[roleId]?.plan || null; }

/** 校验 + 收敛 AI 给的计划，越界的值拉回合理范围 */
export function normalizePlan(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const slot = (o, lo, hi, def) => {
    o = o && typeof o === 'object' ? o : {};
    let m = mins(o.time); if (m == null) m = def;
    // 晚安电话允许过零点：00:00–01:00 记成 24:00–25:00
    if (hi > 1440 && m < 120) m += 1440;
    m = Math.max(lo, Math.min(hi, m));
    const mm = m % 1440;
    return { call: !!o.call, time: `${pad(Math.floor(mm / 60))}:${pad(mm % 60)}`, why: String(o.why || '').slice(0, 40), weekdayOnly: !!o.weekdayOnly };
  };
  const a = raw.anniversary && typeof raw.anniversary === 'object' ? raw.anniversary : {};
  const care = ['high', 'mid', 'low'].includes(a.care) ? a.care : 'mid';
  const v = raw.voice && typeof raw.voice === 'object' ? raw.voice : {};
  return {
    morning: slot(raw.morning, 5 * 60 + 30, 10 * 60, 7 * 60 + 20),
    night: slot(raw.night, 21 * 60, 25 * 60, 22 * 60 + 40),
    anniversary: { care, monthly: care === 'high' && !!a.monthly, style: String(a.style || '').slice(0, 60) },
    voice: { gender: ['male', 'female'].includes(v.gender) ? v.gender : 'neutral', pitch: clamp(v.pitch, 0.5, 1.8, 1), rate: clamp(v.rate, 0.7, 1.4, 1), tone: String(v.tone || '').slice(0, 30) },
  };
}

const PROMPT = `下面是一个角色的人设。请站在这个角色的性格上，判断 TA 在恋爱关系里的几个小习惯，只输出 JSON，不要解释：
{
  "morning": {"call": true/false, "time": "HH:MM", "why": "TA 打来的理由，TA 的口吻，15 字内", "weekdayOnly": true/false},
  "night":   {"call": true/false, "time": "HH:MM", "why": "同上"},
  "anniversary": {"care": "high|mid|low", "monthly": true/false, "style": "TA 记纪念日的方式，20 字内，如 嘴上不说但会准备礼物"},
  "voice": {"gender": "male|female|neutral", "pitch": 0.5-1.8, "rate": 0.7-1.4, "tone": "声音特点，10 字内"}
}
规则：
- morning 是早上打电话叫用户起床，time 在 05:30–10:00（用户手机时间）；不会这么做的性格就 call=false。
- night 是睡前打电话说晚安，time 在 21:00–01:00；不会这么做的性格就 call=false。
- 黏人、直球、照顾型更可能打；高冷、嘴硬、社恐更可能不打，或者打了也找借口。不要两个都默认 true，按性格来。
- anniversary.care：TA 有多在意纪念日；monthly 表示每月那天也会提（只有很在意的才 true）。
- voice：按 TA 的性别、年龄、性格给朗读参数；低沉就 pitch 低，活泼就 rate 高。`;

const inflight = {};
/** 取（必要时生成）这个角色的习惯计划；没 API / 失败返回 null。失败后 6 小时内不重试。 */
export async function ritualPlan(roleId, persona, { force = false } = {}) {
  if (!roleId || !persona) return null;
  const text = await personaText(persona);
  if (!text) return null;
  const sig = hash(text);
  const cur = allPlans()[roleId];
  if (!force && cur?.plan && cur.sig === sig) return cur.plan;
  if (!force && cur?.failAt && cur.sig === sig && Date.now() - cur.failAt < 6 * 3600000) return cur.plan || null;
  if (inflight[roleId]) return inflight[roleId];
  inflight[roleId] = (async () => {
    try {
      const cfg = await getConfig();
      if (!chatReady(cfg)) return cur?.plan || null;
      const raw = await completeChat([{ role: 'user', content: PROMPT }], { system: `角色「${persona.name || 'TA'}」的人设：\n${text}`, temperature: 0.5, maxTokens: 400 });
      const m = String(raw || '').match(/\{[\s\S]*\}/);
      const plan = m ? normalizePlan(JSON.parse(m[0])) : null;
      const all = allPlans();
      all[roleId] = plan ? { sig, at: Date.now(), plan } : { ...(all[roleId] || {}), sig, failAt: Date.now() };
      await store.kvSet(PLAN_KEY, all);
      return plan || cur?.plan || null;
    } catch (_) {
      const all = allPlans(); all[roleId] = { ...(all[roleId] || {}), sig, failAt: Date.now() }; await store.kvSet(PLAN_KEY, all).catch(() => {});
      return cur?.plan || null;
    } finally { delete inflight[roleId]; }
  })();
  return inflight[roleId];
}

const doneMap = () => store.kvGet(DONE_KEY, {}) || {};
export function isDone(roleId, slot, day) { return doneMap()[roleId + ':' + slot] === day; }
export async function markDone(roleId, slot, day) { const d = doneMap(); d[roleId + ':' + slot] = day; await store.kvSet(DONE_KEY, d); }

/**
 * 现在该不该打早安/晚安电话。窗口：计划时间起 40 分钟内。
 * 晚安电话若计划在 00:xx，归到前一天（同一个「夜晚」只打一次）。
 * 早上：用户今天 5 点后已经发过消息（醒了）就不叫了。
 */
export function dueCall(plan, now = new Date(), lastUserAt = 0) {
  if (!plan) return null;
  const nowM = now.getHours() * 60 + now.getMinutes();
  for (const slot of ['morning', 'night']) {
    const s = plan[slot]; if (!s?.call) continue;
    let t = mins(s.time); if (t == null) continue;
    let cur = nowM, day = new Date(now);
    if (slot === 'night') {
      if (t < 180) t += 1440;              // 00:30 → 24:30
      if (nowM < 180) { cur += 1440; day = new Date(now.getTime() - DAY); }
    }
    if (cur < t || cur > t + 40) continue;
    if (slot === 'morning') {
      const wd = now.getDay();
      if (s.weekdayOnly && (wd === 0 || wd === 6)) continue;
      const five = new Date(now); five.setHours(5, 0, 0, 0);
      if (lastUserAt && lastUserAt >= five.getTime()) continue;
    }
    return { slot, day: ymd(day), reason: s.why || (slot === 'morning' ? '叫你起床' : '想跟你说晚安') };
  }
  return null;
}

/** 今天有没有纪念日：在一起的日子（整百天 / 周年 / 很在意的每月那天）+ 日历里记的纪念日（按月日每年都算） */
// ---------- 节日 / 特别时光（2026-12-26） ----------
const SOLAR_FEST = { '01-01': '元旦', '02-14': '情人节', '03-14': '白色情人节', '05-20': '520', '05-21': '521', '10-31': '万圣节前夜', '12-24': '平安夜', '12-25': '圣诞节', '12-31': '跨年夜' };
const LUNAR_FEST = { '1-1': '春节', '1-15': '元宵节', '5-5': '端午节', '7-7': '七夕', '8-15': '中秋节' };
function lunarMD(d) {
  try {
    const parts = new Intl.DateTimeFormat('zh-u-ca-chinese', { month: 'numeric', day: 'numeric' }).formatToParts(d);
    const mo = parts.find(p => p.type === 'month')?.value || '', da = parts.find(p => p.type === 'day')?.value || '';
    if (/闰|bis/.test(mo)) return '';
    return `${parseInt(mo, 10)}-${parseInt(da, 10)}`;
  } catch (_) { return ''; }
}
// 农历节公历日期表（按紫金山天文台规则；Intl 的 chinese 日历在朔日贴近午夜时会差一天，例如 2027、2030 春节）
const LUNAR_TABLE = {
  2026: { '02-16': '除夕', '02-17': '春节', '03-03': '元宵节', '06-19': '端午节', '08-19': '七夕', '09-25': '中秋节' },
  2027: { '02-05': '除夕', '02-06': '春节', '02-20': '元宵节', '06-09': '端午节', '08-08': '七夕', '09-15': '中秋节' },
  2028: { '01-25': '除夕', '01-26': '春节', '02-09': '元宵节', '05-28': '端午节', '08-26': '七夕', '10-03': '中秋节' },
  2029: { '02-12': '除夕', '02-13': '春节', '02-27': '元宵节', '06-16': '端午节', '08-16': '七夕', '09-22': '中秋节' },
  2030: { '02-02': '除夕', '02-03': '春节', '02-17': '元宵节', '06-05': '端午节', '08-05': '七夕', '09-12': '中秋节' },
};
/** 今天是什么节：公历固定节 + 农历节（含除夕）+ TA 人设里写的生日 */
export function festivalsToday(now = new Date(), persona = null) {
  const out = [];
  const md = ymd(now).slice(5);
  if (SOLAR_FEST[md]) out.push(SOLAR_FEST[md]);
  const tbl = LUNAR_TABLE[now.getFullYear()];
  if (tbl) { if (tbl[md]) out.push(tbl[md]); }
  else {
    const lmd = lunarMD(now);
    if (LUNAR_FEST[lmd]) out.push(LUNAR_FEST[lmd]);
    if (lunarMD(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)) === '1-1') out.push('除夕');
  }
  const b = String(persona?.birthday || persona?.fields?.birthday || '').match(/(\d{1,2})\s*[月\/.-]\s*(\d{1,2})/);
  if (b && Number(b[1]) === now.getMonth() + 1 && Number(b[2]) === now.getDate()) out.push('你自己的生日');
  return out;
}

export async function anniversaryToday(roleId, plan, now = new Date()) {
  const out = [];
  try {
    const ps0 = (await store.getAll('personas').catch(() => [])) || [];
    for (const f of festivalsToday(now, ps0.find(p => p.id === roleId))) out.push(f);
  } catch (_) {}
  const today = ymd(now), md = today.slice(5);
  try {
    const dw = store.kvGet('deskWidgets', {}) || {};
    const ps = (await store.getAll('personas').catch(() => [])) || [];
    const owner = dw.roleId || (ps.find(p => p.active) || ps[0] || {}).id;
    if (dw.since && owner === roleId) {
      const [y, m, d] = dw.since.split('-').map(Number);
      const start = new Date(y, m - 1, d).getTime();
      const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const day = Math.round((t0 - start) / DAY) + 1;
      if (day > 1) {
        const years = now.getFullYear() - y;
        if (years >= 1 && now.getMonth() === m - 1 && now.getDate() === d) out.push(`在一起 ${years} 周年`);
        else if (day % 100 === 0) out.push(`在一起第 ${day} 天`);
        else if (plan?.anniversary?.monthly && now.getDate() === d) {
          const months = (now.getFullYear() - y) * 12 + now.getMonth() - (m - 1);
          if (months >= 1) out.push(`在一起 ${months} 个月`);
        }
      }
    }
  } catch (_) {}
  try {
    for (const e of (store.kvGet('calendarEvents', []) || [])) {
      if (!e?.date || !e.text) continue;
      if (e.date === today || (e.date.slice(5) === md && e.date < today)) out.push(e.text);
    }
  } catch (_) {}
  return out;
}

/** 语音朗读参数：按计划里的性别挑系统声音，再给 pitch / rate */
export function voiceFor(roleId) {
  const v = cachedPlan(roleId)?.voice;
  if (!v) return null;
  let voice = null;
  try {
    const zh = (speechSynthesis.getVoices() || []).filter(x => /^zh/i.test(x.lang));
    const MALE = /li-?mu|yu-?shu|kangkang|yunxi|yunyang|yunjian|male|男/i;
    const FEMALE = /ting-?ting|mei-?jia|sin-?ji|xiaoxiao|xiaoyi|huihui|yaoyao|female|女/i;
    if (v.gender === 'male') voice = zh.find(x => MALE.test(x.name)) || null;
    if (v.gender === 'female') voice = zh.find(x => FEMALE.test(x.name)) || null;
    if (!voice) voice = zh.find(x => /zh[-_]CN/i.test(x.lang)) || zh[0] || null;
  } catch (_) {}
  let pitch = v.pitch;
  // 男声却只有女声可用：把音调再压低一点
  if (v.gender === 'male' && (!voice || !/li-?mu|yu-?shu|kangkang|yunxi|yunyang|yunjian|male|男/i.test(voice.name))) pitch = Math.min(pitch, 0.75);
  return { voice, pitch, rate: v.rate };
}
export function applyVoice(u, roleId) {
  const v = roleId ? voiceFor(roleId) : null;
  if (!v) return false;
  if (v.voice) { u.voice = v.voice; u.lang = v.voice.lang; }
  u.pitch = v.pitch; u.rate = v.rate;
  return true;
}
