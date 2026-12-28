// 群聊数据层：群记录规范化、成员/身份、在线作息、消息、钱包。
// 群记录存在 groupChats；消息存在 groupMessages（每条带 speakerId：'me' 或 personaId）。
import * as store from '../../../store.js?v=20261228122243';
import { escapeHtml } from '../../../ui.js?v=20261228122243';

export const ME = 'me';

export const DEFAULT_SETTINGS = {
  worldbookIds: [],
  historyN: 40,                 // 记忆注入：送进模型的最近群消息条数（1-200）
  summary: { auto: false, mode: 'count', every: 60, days: 1, prompt: '', lastAt: 0, lastCount: 0 },
  memSync: { inject: true, syncToRole: true },
  maskId: '',
  followState: true,            // 跟随状态与作息
  allowDM: true,                // 允许角色私聊
  autoReply: true,              // 发完自动接话；关掉后发了没人回，点空白发送键或「推进」才让大家说话（2026-12-28 用户）
  offline: false,               // 线下模式：角色们面对面，写（动作/神态）+台词（2026-12-28 用户）
  timeAware: true,
  stickerGroup: '',             // '' = 全部表情包
  translate: { on: false, lang: 'zh', display: 'inside' },
  pinned: false,
  beauty: { bgMedia: '', fontSize: 15, bubble: 'mono', css: '', avatarShape: 'circle', avatarSize: 36, pendant: 'none', ts: 'outside' },
};

export const GROUP_TYPES = ['朋友', '家人', '同学', '同事', '社团', '网友', '其他'];

const deep = (base, over) => {
  const out = { ...base };
  for (const [k, v] of Object.entries(over || {})) {
    out[k] = (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]))
      ? { ...base[k], ...v } : v;
  }
  return out;
};

export async function personasAll() {
  try { return (await store.getAll('personas')) || []; } catch (_) { return []; }
}

/** 旧记录（members 是名字或 {name}）折成新结构：memberIds / ownerId / admins / titles / mutedIds。 */
export function normGroup(g, personas = []) {
  if (!g) return null;
  const out = { ...g };
  if (!Array.isArray(out.memberIds)) {
    const ids = [];
    for (const m of (g.members || [])) {
      const nm = typeof m === 'string' ? m : (m?.name || '');
      const pid = typeof m === 'object' && m?.personaId ? m.personaId : (personas.find(p => p.name === nm)?.id || '');
      if (pid && !ids.includes(pid)) ids.push(pid);
    }
    out.memberIds = ids;
  }
  if (typeof out.includeMe !== 'boolean') out.includeMe = !store.kvGet('pcgSet:' + g.id + ':spectator', false);
  out.intro = out.intro ?? (g.world || '');
  out.type = out.type || '';
  out.relations = out.relations || '';
  out.avatar = out.avatar || '';
  out.ownerId = out.ownerId || (out.includeMe ? ME : (out.memberIds[0] || ''));
  out.admins = Array.isArray(out.admins) ? out.admins : [];
  out.titles = out.titles || {};
  out.mutedIds = Array.isArray(out.mutedIds) ? out.mutedIds : [];
  out.summaries = Array.isArray(out.summaries) ? out.summaries : [];
  out.unread = Number(out.unread) || 0;
  out.settings = deep(DEFAULT_SETTINGS, out.settings || {});
  out.settings.summary = { ...DEFAULT_SETTINGS.summary, ...(out.settings.summary || {}) };
  out.settings.beauty = { ...DEFAULT_SETTINGS.beauty, ...(out.settings.beauty || {}) };
  return out;
}

export async function loadGroup(id) {
  const g = await store.get('groupChats', id);
  return g ? normGroup(g, await personasAll()) : null;
}
export async function listGroups() {
  const ps = await personasAll();
  const gs = ((await store.getAll('groupChats')) || []).map(g => normGroup(g, ps));
  return gs.sort((a, b) => (Number(!!b.settings.pinned) - Number(!!a.settings.pinned)) || ((b.updatedAt || 0) - (a.updatedAt || 0)));
}
export async function saveGroup(g, { touch = false } = {}) {
  const rec = { ...g, ...(touch ? { updatedAt: Date.now() } : {}) };
  delete rec.members; delete rec.world;
  await store.put('groupChats', rec);
  return rec;
}
export async function deleteGroup(id) {
  const rows = (await store.getByIndex('groupMessages', 'groupId', id)) || [];
  for (const m of rows) {
    if (m.extra?.mediaId) { try { await store.del('media', m.extra.mediaId); } catch (_) {} }
    await store.del('groupMessages', m.id);
  }
  await store.del('groupChats', id);
}

export async function createGroup({ name, type = '', intro = '', relations = '', memberIds = [], includeMe = true, avatar = '' }) {
  const now = Date.now();
  const g = normGroup({ id: store.uid(), name, type, intro, relations, memberIds, includeMe, avatar,
    ownerId: includeMe ? ME : (memberIds[0] || ''), createdAt: now, updatedAt: now }, []);
  return saveGroup(g);
}

// ---------- 成员 ----------
export function memberOf(g, personas, id) {
  if (id === ME) return { id: ME, name: '我', avatar: '' };
  const p = personas.find(x => x.id === id);
  return p ? { id, name: p.name || '未命名', avatar: p.avatar || '', persona: p } : { id, name: '已删除角色', avatar: '' };
}
export function roleOf(g, id) {
  if (g.ownerId === id) return 'owner';
  if ((g.admins || []).includes(id)) return 'admin';
  return 'member';
}
export const ROLE_LABEL = { owner: '群主', admin: '管理员', member: '' };

export async function resolveMask(g) {
  let masks = [];
  try { masks = (await store.getAll('masks')) || []; } catch (_) {}
  const id = g?.settings?.maskId || store.kvGet('activeMaskId', '');
  return masks.find(m => m.id === id) || masks[0] || { id: '', name: '我', avatar: '', description: '' };
}

// ---------- 状态与作息 ----------
// persona.schedule = { mode:'auto'|'online'|'busy'|'offline', wake:'08:00', sleep:'00:30' }
export const SCHEDULE_DEFAULT = { mode: 'auto', wake: '08:00', sleep: '00:30' };
const toMin = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return ((h || 0) * 60 + (m || 0)) % 1440; };
export function presenceOf(p, at = new Date()) {
  const s = { ...SCHEDULE_DEFAULT, ...(p?.schedule || {}) };
  if (s.mode === 'online') return { state: 'online', label: '在线' };
  if (s.mode === 'busy') return { state: 'busy', label: '忙碌' };
  if (s.mode === 'offline') return { state: 'offline', label: '离线' };
  const now = at.getHours() * 60 + at.getMinutes(), w = toMin(s.wake), z = toMin(s.sleep);
  const awake = w <= z ? (now >= w && now < z) : (now >= w || now < z);
  return awake ? { state: 'online', label: '在线' } : { state: 'offline', label: '睡觉中' };
}
export function scheduleEditorHtml(sch) {
  const s = { ...SCHEDULE_DEFAULT, ...(sch || {}) };
  const opt = (v, t) => `<button type="button" class="gc-chip ${s.mode === v ? 'on' : ''}" data-sch-mode="${v}">${t}</button>`;
  return `<div class="gc-sch" data-sch>
    <div class="gc-chips">${opt('auto', '按作息')}${opt('online', '一直在线')}${opt('busy', '忙碌')}${opt('offline', '离线')}</div>
    <div class="gc-sch-times" ${s.mode === 'auto' ? '' : 'hidden'}>
      <label>起床<input type="time" data-sch-wake value="${escapeHtml(s.wake)}"></label>
      <label>睡觉<input type="time" data-sch-sleep value="${escapeHtml(s.sleep)}"></label>
    </div>
    <p class="gc-hint">按作息：起床到睡觉之间算在线。群聊里只有在线的角色会说话，忙碌的偶尔冒个泡。</p>
  </div>`;
}
export function wireScheduleEditor(root) {
  const box = root.querySelector('[data-sch]'); if (!box) return;
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sch-mode]'); if (!b) return;
    box.querySelectorAll('[data-sch-mode]').forEach(x => x.classList.toggle('on', x === b));
    box.querySelector('.gc-sch-times').hidden = b.dataset.schMode !== 'auto';
  });
}
export function readScheduleEditor(root) {
  const box = root.querySelector('[data-sch]');
  return {
    mode: box?.querySelector('[data-sch-mode].on')?.dataset.schMode || 'auto',
    wake: box?.querySelector('[data-sch-wake]')?.value || SCHEDULE_DEFAULT.wake,
    sleep: box?.querySelector('[data-sch-sleep]')?.value || SCHEDULE_DEFAULT.sleep,
  };
}
// solo 设置页直接用的时候没机会 wire，这里在 document 上兜底委托一次
if (typeof document !== 'undefined' && !window.__gcSchWired) {
  window.__gcSchWired = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-sch] [data-sch-mode]'); if (!b) return;
    const box = b.closest('[data-sch]');
    box.querySelectorAll('[data-sch-mode]').forEach(x => x.classList.toggle('on', x === b));
    const t = box.querySelector('.gc-sch-times'); if (t) t.hidden = b.dataset.schMode !== 'auto';
  }, true);
}

// ---------- 消息 ----------
export async function groupMessages(gid) {
  let rows = [];
  try { rows = (await store.getByIndex('groupMessages', 'groupId', gid)) || []; } catch (_) {}
  return rows.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}
let seq = 0;
export function nextTs() { const t = Date.now(); seq = t > seq ? t : seq + 1; return seq; }
export async function addMsg(gid, m) {
  const rec = { id: store.uid(), groupId: gid, createdAt: nextTs(), type: 'text', extra: {}, ...m };
  await store.put('groupMessages', rec);
  return rec;
}
export const putMsg = (m) => store.put('groupMessages', m);

/** 一行预览，给列表用 */
export function previewOf(m) {
  if (!m) return '';
  const who = m.speaker ? m.speaker + '：' : '';
  const map = { sticker: '[表情]', voice: '[语音]', image: '[图片]', location: '[位置]', transfer: '[转账]',
    redpacket: '[红包]', vote: '[投票]', relay: '[接龙]' };
  if (m.type === 'system' || m.type === 'notice') return m.content || '';
  if (m.type === 'ooc') return '[OOC] ' + (m.content || '');
  if (m.type === 'opinion') return '[剧情意见] ' + (m.content || '');
  if (m.type === 'dm-note') return m.content || '';
  return who + (map[m.type] ? map[m.type] + (m.type === 'redpacket' ? (m.extra?.greeting || '') : m.type === 'vote' || m.type === 'relay' ? (m.extra?.title || '') : '') : (m.content || ''));
}

// ---------- 红包 ----------
export const RP_TTL = 24 * 3600 * 1000;
export function splitLucky(total, count) {
  const cents = Math.round(total * 100), n = Math.max(1, count);
  if (cents < n) return Array.from({ length: n }, (_, i) => (i < cents ? 0.01 : 0));
  let left = cents; const out = [];
  for (let i = 0; i < n - 1; i++) {
    const max = Math.floor((left - (n - 1 - i)) * 2 / (n - i));
    const v = Math.max(1, Math.floor(Math.random() * max) + 1);
    out.push(v); left -= v;
  }
  out.push(left);
  return out.sort(() => Math.random() - 0.5).map(c => c / 100);
}
export function rpState(m, at = Date.now()) {
  const x = m.extra || {};
  const grabbed = (x.grabs || []).length, total = x.count || 1;
  if (grabbed >= total) return 'empty';
  if (at > (x.expiresAt || 0)) return 'expired';
  return 'open';
}

// ---------- 钱包 ----------
async function W() { return import('../../../system/wallet.js?v=20261228122243'); }
export async function walletPay(amount, title, detail = '') {
  try { const w = await W(); return await w.payWithWalletBalance({ amount, title, detail }); }
  catch (e) { return { ok: false, error: '钱包不可用' }; }
}
export async function walletCredit(amount, title, detail = '') {
  try { const w = await W(); return await w.creditWalletBalance(amount, title, detail, '余额'); } catch (_) { return { ok: false }; }
}
export async function walletBalance() {
  try { const w = await W(); return w.getWalletBalance(w.loadWalletState()); } catch (_) { return 0; }
}
export const money = (n) => '¥' + (Number(n) || 0).toFixed(2);

// ---------- 表情包 ----------
export const STICKER_PRESETS = [{ e: '🥹', d: '委屈' }, { e: '😌', d: '安心' }, { e: '🥰', d: '喜欢' }, { e: '😴', d: '困' },
  { e: '😎', d: '酷' }, { e: '🥺', d: '求你' }, { e: '😭', d: '哭' }, { e: '🤔', d: '思考' }, { e: '🙄', d: '无语' }, { e: '😏', d: '坏笑' }];
export function stickerGroups() {
  const all = store.kvGet('fhStickers', []) || [];
  const gs = new Set(all.map(s => s.group || s.g || '我的表情'));
  return ['默认', ...gs];
}
export function stickersFor(group = '') {
  const custom = (store.kvGet('fhStickers', []) || []).map(s => ({ ...s, group: s.group || s.g || '我的表情' }));
  const all = [...STICKER_PRESETS.map(s => ({ ...s, group: '默认' })), ...custom];
  return group ? all.filter(s => s.group === group) : all;
}
