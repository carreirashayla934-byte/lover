// js/system/calendar-system.js —— 对方 calendar-engine / storage / utils 口径
// 周计划：AI 生成一周日程（标记块 → 解析 → 归一），保留手动编辑；时间轴视图默认 8:00–24:00。
import { uid, now, put, all, del, byIndex, cleanText, emit } from './base.js?v=20261220050500';
export const CALENDAR_HOUR_START = 8, CALENDAR_HOUR_END = 24;
export const CALENDAR_COLOR_KEYS = ['blue','green','orange','pink','purple','gray'];
export const CALENDAR_DAYS_PER_PAGE_OPTIONS = [3, 5, 7];
export const normalizeTime = (t) => /^\d{1,2}:\d{2}$/.test(String(t || '')) ? String(t).padStart(5, '0') : '';
export function timeToMinutes(t) { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); }
export function isCalendarTimeRangeAllowed(start, end) {
  const a = timeToMinutes(start), b = timeToMinutes(end);
  return a >= CALENDAR_HOUR_START * 60 && b <= CALENDAR_HOUR_END * 60 && b > a;
}
export function startOfWeek(d = new Date()) {
  const x = new Date(d); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); x.setHours(0,0,0,0); return x;
}
export const getWeekStartIso = (d = new Date()) => startOfWeek(d).toISOString().slice(0, 10);
export function getWeekDates(weekStart) {
  const s = new Date(weekStart + 'T00:00:00');
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(s); d.setDate(d.getDate() + i); return d.toISOString().slice(0, 10); });
}
export const getWeekdayLabel = (i) => ['周一','周二','周三','周四','周五','周六','周日'][i] || '';
export function normalizeGeneratedScheduleItems(raw) {
  const t = cleanText(raw).replace(/^```[a-z]*\s*|\s*```$/gi, '');
  let arr = [];
  try { const o = JSON.parse(t); arr = Array.isArray(o) ? o : (o.items || []); }
  catch (_) { for (const line of t.split(/\n+/)) { const m = /(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s*[-~]\s*(\d{1,2}:\d{2})\s+(.+)/.exec(line); if (m) arr.push({ date: m[1], start: normalizeTime(m[2]), end: normalizeTime(m[3]), title: m[4] }); } }
  return arr.filter(x => x && x.title).slice(0, 40).map(x => ({
    id: uid('cal'), weekStart: getWeekStartIso(new Date(x.date || Date.now())), date: x.date || getWeekStartIso(),
    start: normalizeTime(x.start), end: normalizeTime(x.end), title: cleanText(x.title).slice(0, 60),
    emoji: String(x.emoji || '').slice(0, 4), color: CALENDAR_COLOR_KEYS.includes(x.color) ? x.color : CALENDAR_COLOR_KEYS[0],
    owner: x.owner || '角色', generated: true, createdAt: now(),
  })).filter(x => x.start && x.end && isCalendarTimeRangeAllowed(x.start, x.end));
}
export async function replaceCalendarWeekItems(weekStart, items) {
  const old = (await byIndex('calendarItems', 'weekStart', weekStart)) || [];
  for (const o of old) if (o.generated) await del('calendarItems', o.id);
  for (const i of items) await put('calendarItems', i);
  emit('yyk-calendar-changed', { weekStart, count: items.length });
  return items;
}
export async function upsertCalendarScheduleItem(item) {
  const rec = { ...item, id: item.id || uid('cal'), weekStart: item.weekStart || getWeekStartIso(new Date(item.date || Date.now())), createdAt: item.createdAt || now() };
  await put('calendarItems', rec); emit('yyk-calendar-changed', { id: rec.id }); return rec;
}
export async function deleteCalendarScheduleItem(id) { await del('calendarItems', id); emit('yyk-calendar-changed', { id }); }
export async function loadCalendarWeekPlan(weekStart) {
  return ((await byIndex('calendarItems', 'weekStart', weekStart)) || []).sort((a,b)=> (a.date||'').localeCompare(b.date||'') || timeToMinutes(a.start)-timeToMinutes(b.start));
}
export function formatCalendarScheduleItemForPrompt(i) {
  return `${i.date} ${i.start}-${i.end} ${i.emoji || ''}${i.title}（${i.owner || '角色'}）`;
}
export async function formatCalendarScheduleForPrompt(weekStart = getWeekStartIso()) {
  const rows = await loadCalendarWeekPlan(weekStart);
  return rows.length ? `【本周日程】\n` + rows.map(formatCalendarScheduleItemForPrompt).join('\n') : '';
}
export async function generateWeeklyCalendarSchedule(weekStart = getWeekStartIso(), { characterName = '角色' } = {}) {
  const dates = getWeekDates(weekStart);
  const system = [
    '【周日程生成】为角色生成一周可执行的日程。只输出严格 JSON 数组，每项含 date/start/end/title/emoji/color/owner。',
    'date 必须是 YYYY-MM-DD，时间在 08:00–24:00 之间且 end>start，title 简体中文不超过 20 字；不要把日程写成叙事。',
    `可用日期：${dates.join('、')}；角色：${characterName}；owner 填「${characterName}」或「我」。`,
  ].join('\n');
  let raw = '';
  try {
    const { completeChat, chatReady, getConfig } = await import('../api.js?v=20261220050500');
    const cfg = await getConfig();
    if (chatReady(cfg)) raw = await completeChat([{ role: 'user', content: '生成本周日程' }], { temperature: .8, maxTokens: 1200, system });
  } catch (_) {}
  let items = normalizeGeneratedScheduleItems(raw);
  if (!items.length) items = [{ date: dates[0], start: '09:00', end: '10:30', title: '安静地待一会儿', emoji: '☕', color: 'blue', owner: characterName, generated: true, id: uid('cal'), weekStart, createdAt: now() }];
  items = items.map(x => ({ ...x, weekStart }));
  await replaceCalendarWeekItems(weekStart, items);
  return { items, ai: !!raw };
}
