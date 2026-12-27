// 后台推送客户端（2026-12-26）：配合 server/push-pages（你自己部署在 Cloudflare Pages 上的推送接口，地址形如 https://项目名.pages.dev；
// 2026-12-27 从 workers.dev 迁过来，因为 workers.dev 在国内基本连不上）。定时由 server/push-cron 负责。
// - 开启：申请通知权限 → 订阅 Web Push → 登记到 Worker
// - 同步：网页开着时每 2 分钟把「主动发信息要用的东西」发给 Worker（人设、记忆、最近 20 条、频率、睡眠时段、模型接口），
//         网页切到后台时再发一次并标记"不在线"，Worker 才开始接手
// - 取回：打开 / 回到小手机时，把 Worker 写好的消息放进聊天记录（和主动消息一样有未读）
// 配置 kv pushCfg {url, secret, on}；SW 从 Cache Storage「pb-push-cfg」读地址和口令去取通知文字。
import * as store from '../store.js?v=20261228043350';
import { getConfig, chatReady } from '../api.js?v=20261228043350';

const KEY = 'pushCfg';
export const getCfg = () => ({ url: '', secret: '', on: false, ...(store.kvGet(KEY, {}) || {}) });
export const setCfg = (p) => { const n = { ...getCfg(), ...p }; store.kvSet(KEY, n); return n; };
// 只填项目名也行：自动补成 https://项目名.pages.dev
const base = (c = getCfg()) => { let u = String(c.url || '').trim().replace(/\/+$/, ''); if (u && !/^https?:\/\//.test(u)) u = 'https://' + (u.includes('.') ? u : u + '.pages.dev'); return u; };
const call = async (path, body, { keepalive = false } = {}) => {
  const c = getCfg();
  const r = await fetch(base(c) + path, { method: body ? 'POST' : 'GET', keepalive, headers: { 'content-type': 'application/json', 'x-secret': c.secret }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 401 ? '口令不对' : (j.error || ('HTTP ' + r.status)));
  return j;
};
export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

function b64uToU8(s) { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); }
async function writeSwCfg() {
  try { const c = getCfg(); const cache = await caches.open('pb-push-cfg'); await cache.put('./__push_cfg', new Response(JSON.stringify({ url: base(c), secret: c.secret }))); } catch (_) {}
}

/** 开启（必须在一次点击里调用：iOS 要求通知权限由点击触发） */
export async function enable() {
  if (!supported()) throw new Error(standalone() ? '这台设备的浏览器不支持网页推送' : '先把小手机「添加到主屏幕」，从桌面图标打开再开启（iOS 16.4 以上）');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('没有允许通知');
  const { key } = await call('/vapid');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) { try { await sub.unsubscribe(); } catch (_) {} }
  sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToU8(key) });
  await call('/register', { sub: sub.toJSON() });
  setCfg({ on: true });
  await writeSwCfg();
  await sync(true);
  return true;
}
export async function disable() {
  setCfg({ on: false });
  try { await call('/state', { on: false, roles: [] }); } catch (_) {}
}
export const test = () => call('/test', {});
export const status = () => call('/status');

async function snapshot(alive) {
  const P = await import('../proactive.js?v=20261228043350');
  const api = await getConfig();
  const roles = [];
  if (P.getGlobalEnabled() && chatReady(api)) {
    const cfgs = P.allConfigs();
    const chats = ((await store.getAll('chats')) || []).filter(c => c.personaId && !c.mock);
    for (const [roleId, c0] of Object.entries(cfgs)) {
      const cfg = P.getConfigFor(roleId);
      if (!cfg.enabled) continue;
      const chat = chats.filter(c => c.personaId === roleId).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
      if (!chat) continue;
      const persona = await store.get('personas', roleId).catch(() => null);
      let system = '';
      try { const { buildPersonaBlock } = await import('../apps/persona.js?v=20261228043350'); system = '角色人设：\n' + buildPersonaBlock(persona).slice(0, 2500); } catch (_) {}
      try { const mem = await window.pbSystem?.memory?.formatInjection?.(roleId, '', { maxChars: 900 }); if (mem) system += '\n\n' + mem; } catch (_) {}
      const ms = ((await store.getByIndex('messages', 'chatId', chat.id)) || []).filter(m => m.role === 'user' || m.role === 'assistant').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      const lastUser = [...ms].reverse().find(m => m.role === 'user');
      const f = P.FREQ[cfg.frequency] || P.FREQ.medium;
      roles.push({ roleId, chatId: chat.id, name: persona?.name || chat.title || 'TA', system,
        history: ms.slice(-20).map(m => ({ r: m.role === 'user' ? 'u' : 'a', t: String(m.content || '').slice(0, 200), at: m.createdAt })),
        lastUserAt: lastUser?.createdAt || 0, lastAnyAt: ms[ms.length - 1]?.createdAt || 0,
        minDelay: f.minDelay, maxDelay: f.maxDelay, sleepStart: cfg.sleepStart, sleepEnd: cfg.sleepEnd, cap: Number(cfg.maxDailyMessages) || 10 });
    }
  }
  return { on: getCfg().on, aliveAt: alive ? Date.now() : 0, tzMin: -new Date().getTimezoneOffset(), api: { baseUrl: api.baseUrl, apiKey: api.apiKey, model: api.model }, roles };
}
let lastSync = 0;
export async function sync(alive = true, opts = {}) {
  const c = getCfg();
  if (!c.on || !base(c)) return;
  if (alive && !opts.force && Date.now() - lastSync < 60000) return;
  lastSync = Date.now();
  try { await call('/state', await snapshot(alive), opts); } catch (e) { console.warn('[push] sync', e?.message || e); }
}

/** 取回 Worker 写好的消息，放进聊天记录 */
export async function pull() {
  const c = getCfg();
  if (!c.on || !base(c)) return 0;
  let items = [];
  try { items = (await call('/pending')).items || []; } catch (_) { return 0; }
  if (!items.length) return 0;
  const ids = [];
  for (const it of items) {
    ids.push(it.id);
    if (it.test || !it.chatId) continue;
    const chat = await store.get('chats', it.chatId).catch(() => null);
    if (!chat) continue;
    let t = it.at;
    for (const s of it.segs || []) {
      await store.put('messages', { id: store.uid(), chatId: it.chatId, role: 'assistant', content: s, type: 'dialogue', createdAt: t++, proactive: true, viaPush: true });
    }
    await store.put('chats', { ...chat, preview: String((it.segs || []).slice(-1)[0] || '').slice(0, 40), updatedAt: it.at, unread: (Number(chat.unread) || 0) + 1 });
    window.dispatchEvent(new CustomEvent('chat-message-changed', { detail: { chatId: it.chatId } }));
    window.dispatchEvent(new CustomEvent('ai-proactive', { detail: { type: 'msg', chatId: it.chatId } }));
  }
  try { await call('/ack', { ids }); } catch (_) {}
  return ids.length;
}

export function initPush() {
  if (!getCfg().on) return;
  writeSwCfg();
  pull().then(() => sync(true, { force: true }));
  setInterval(() => { if (document.visibilityState === 'visible') sync(true); }, 120000);
  // 聊天一有变化（你刚发的话）几秒后就同步，关网页前说的最后一句 Worker 也知道
  let deb = 0;
  window.addEventListener('chat-message-changed', () => { clearTimeout(deb); deb = setTimeout(() => sync(true, { force: true }), 5000); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') call('/alive', { aliveAt: 0 }, { keepalive: true }).catch(() => {});
    else pull().then(() => sync(true, { force: true }));
  });
}
