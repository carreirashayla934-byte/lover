// js/cloud-backup.js —— 云端备份（不再是占位）
// 自带 REST 客户端：上传到自定义端点 / 从端点恢复 / 检查连通性 / 自动备份 / 失败重试。
// 服务端由用户自己提供（任意能收 POST JSON、能返回 GET JSON 的地址），网页侧只做客户端。
import * as store from './store.js?v=20261226164008';

const CFG = 'cloudBackupCfg';
const ST = 'cloudBackupStatus';
const HIST = 'cloudBackupHistory';
const LAST = 'cloudBackupLastAt';
// type：rest = 自己的端点；webdav = WebDAV 文件夹（需服务端允许跨域）；github = 私有仓库里的一个文件（2026-12-26）
export const DEFAULT_CLOUD_CFG = { type: 'rest', url: '', token: '', davUrl: '', davUser: '', davPass: '', ghRepo: '', ghToken: '', ghPath: 'mini-phone-backup.json', ghMedia: false, auto: false, everyHours: 6, keep: 3, retries: 3 };
const FILE = 'mini-phone-backup.json';

export const getCfg = () => ({ ...DEFAULT_CLOUD_CFG, ...(store.kvGet(CFG, {}) || {}) });
export function setCfg(patch) { const n = { ...getCfg(), ...(patch || {}) }; store.kvSet(CFG, n); return n; }
export const getStatus = () => store.kvGet(ST, { state: 'idle', text: '未配置', at: 0 }) || { state: 'idle', text: '未配置', at: 0 };
export const history = () => store.kvGet(HIST, []) || [];

function setStatus(state, text, extra = {}) {
  const s = { state, text, at: Date.now(), ...extra };
  store.kvSet(ST, s);
  try { window.dispatchEvent(new CustomEvent('cloud-backup-status', { detail: s })); } catch (_) {}
  return s;
}
function pushHistory(rec) {
  const cfg = getCfg();
  const list = history();
  list.unshift(rec);
  store.kvSet(HIST, list.slice(0, Math.max(1, cfg.keep)));
}
function headers(cfg) {
  const h = { 'Content-Type': 'application/json' };
  if (cfg.token) h.Authorization = 'Bearer ' + cfg.token;
  return h;
}
async function withRetry(fn) {
  const cfg = getCfg();
  let last = null;
  for (let i = 0; i <= Math.max(0, cfg.retries); i++) {
    try { return await fn(); } catch (e) { last = e; if (i < cfg.retries) await new Promise(r => setTimeout(r, 300 * (i + 1))); }
  }
  throw last || new Error('云端请求失败');
}

// ---------- 各目的地的读写 ----------
const davFile = (cfg) => String(cfg.davUrl || '').replace(/\/*$/, '/') + FILE;
const davHeaders = (cfg, json = false) => { const h = {}; if (cfg.davUser || cfg.davPass) h.Authorization = 'Basic ' + btoa(unescape(encodeURIComponent(cfg.davUser + ':' + cfg.davPass))); if (json) h['Content-Type'] = 'application/json'; return h; };
const ghUrl = (cfg) => `https://api.github.com/repos/${String(cfg.ghRepo).trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '')}/contents/${encodeURIComponent(cfg.ghPath || FILE).replace(/%2F/g, '/')}`;
const ghHeaders = (cfg) => ({ Authorization: 'Bearer ' + cfg.ghToken, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
function b64utf8(str) { const u8 = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); }
export const configured = (cfg = getCfg()) => cfg.type === 'webdav' ? !!cfg.davUrl : cfg.type === 'github' ? !!(cfg.ghRepo && cfg.ghToken) : !!cfg.url;

/** 备份内容：去掉备份目的地自己的密码/令牌；GitHub 默认不带图片音频（仓库文件别太大） */
async function buildPayload(cfg) {
  let payload = await store.exportData();
  if (payload?.data?.kv) { const kv = { ...payload.data.kv }; delete kv[CFG]; payload = { ...payload, data: { ...payload.data, kv } }; }
  if (cfg.type === 'github' && !cfg.ghMedia) payload = { ...payload, data: store.stripMediaData(payload.data) };
  return payload;
}
async function put(cfg, body) {
  if (cfg.type === 'webdav') {
    const r = await fetch(davFile(cfg), { method: 'PUT', headers: davHeaders(cfg, true), body });
    if (!r.ok) throw new Error('WebDAV ' + r.status);
    return;
  }
  if (cfg.type === 'github') {
    let sha;
    const g = await fetch(ghUrl(cfg), { headers: ghHeaders(cfg) });
    if (g.ok) sha = (await g.json()).sha; else if (g.status !== 404) throw new Error('GitHub ' + g.status + (g.status === 401 ? '（令牌不对）' : g.status === 403 ? '（令牌没有写入权限）' : ''));
    const r = await fetch(ghUrl(cfg), { method: 'PUT', headers: { ...ghHeaders(cfg), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '小手机备份 ' + new Date().toLocaleString('zh-CN'), content: b64utf8(body), ...(sha ? { sha } : {}) }) });
    if (!r.ok) throw new Error('GitHub ' + r.status + (r.status === 422 ? '（文件太大，试试不带图片）' : ''));
    return;
  }
  const r = await fetch(cfg.url, { method: 'POST', headers: headers(cfg), body });
  if (!r.ok) throw new Error('HTTP ' + r.status);
}
async function getJson(cfg) {
  if (cfg.type === 'webdav') {
    const r = await fetch(davFile(cfg), { headers: davHeaders(cfg) });
    if (!r.ok) throw new Error(r.status === 404 ? '那里还没有备份' : 'WebDAV ' + r.status);
    return r.json();
  }
  if (cfg.type === 'github') {
    const r = await fetch(ghUrl(cfg), { headers: { ...ghHeaders(cfg), Accept: 'application/vnd.github.raw+json' } });
    if (!r.ok) throw new Error(r.status === 404 ? '仓库里还没有备份（或令牌看不到这个仓库）' : 'GitHub ' + r.status);
    return r.json();
  }
  const r = await fetch(cfg.url, { method: 'GET', headers: headers(cfg) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function probe(cfg) {
  if (cfg.type === 'webdav') {
    const r = await fetch(String(cfg.davUrl).replace(/\/*$/, '/'), { method: 'PROPFIND', headers: { ...davHeaders(cfg), Depth: '0' } });
    return { ok: r.ok || r.status === 207, status: r.status };
  }
  if (cfg.type === 'github') {
    const r = await fetch(ghUrl(cfg).replace(/\/contents\/.*$/, ''), { headers: ghHeaders(cfg) });
    if (!r.ok) return { ok: false, status: r.status };
    const j = await r.json();
    return { ok: !!j.permissions?.push, status: r.status, why: j.permissions?.push ? '' : '令牌没有写入权限', priv: j.private };
  }
  const r = await fetch(cfg.url, { method: 'GET', headers: headers(cfg) });
  return { ok: r.ok, status: r.status };
}

/** 连通性检查：GET 端点拿不到 JSON 也只算「可达」，不破坏备份格式。 */
export async function check() {
  const cfg = getCfg();
  if (!configured(cfg)) { setStatus('idle', '未配置'); return { ok: false, why: '未配置' }; }
  try {
    const r = await withRetry(() => probe(cfg));
    const warn = r.why || (cfg.type === 'github' && r.priv === false ? '仓库是公开的，备份谁都能看到' : '');
    setStatus(r.ok && !warn ? 'ok' : 'warn', r.ok ? (warn || '已连通') : (r.why || `返回 ${r.status}`), { http: r.status });
    return { ok: r.ok, status: r.status, why: warn };
  } catch (e) {
    setStatus('error', (cfg.type === 'webdav' ? '连不上（这个 WebDAV 可能不允许网页直连）：' : '不可达：') + (e?.message || '网络错误'));
    return { ok: false, why: e?.message || '网络错误' };
  }
}

/** 立即备份：导出本机全量数据 → POST 端点 → 写状态与历史。 */
export async function backupNow() {
  const cfg = getCfg();
  if (!configured(cfg)) { setStatus('idle', '未配置'); return { ok: false, why: '未配置' }; }
  setStatus('busy', '正在导出并上传…');
  try {
    const body = JSON.stringify(await buildPayload(cfg));
    await withRetry(() => put(cfg, body));
    store.kvSet(LAST, Date.now());
    pushHistory({ at: Date.now(), kind: 'backup', bytes: body.length, ok: true });
    setStatus('ok', '备份完成');
    return { ok: true, bytes: body.length };
  } catch (e) {
    pushHistory({ at: Date.now(), kind: 'backup', ok: false, error: String(e?.message || e) });
    setStatus('error', '备份失败：' + (e?.message || '网络错误'));
    return { ok: false, why: e?.message || '网络错误' };
  }
}

/** 云端恢复：GET 端点 → 校验备份格式 → 导入本机（合并）。 */
export async function restoreNow() {
  const cfg = getCfg();
  if (!configured(cfg)) { setStatus('idle', '未配置'); return { ok: false, why: '未配置' }; }
  setStatus('busy', '正在拉取云端备份…');
  try {
    const payload = await withRetry(() => getJson(cfg));
    if (!payload || payload.format !== 'mini-phone-backup') throw new Error('端点返回的不是小手机备份');
    await store.importData(payload, { merge: true });
    pushHistory({ at: Date.now(), kind: 'restore', ok: true, exportedAt: payload.exportedAt || 0 });
    setStatus('ok', '云端恢复完成');
    return { ok: true, exportedAt: payload.exportedAt || 0 };
  } catch (e) {
    pushHistory({ at: Date.now(), kind: 'restore', ok: false, error: String(e?.message || e) });
    setStatus('error', '恢复失败：' + (e?.message || '网络错误'));
    return { ok: false, why: e?.message || '网络错误' };
  }
}

/** 自动备份：距上次超过间隔就静默跑一次，失败不打扰、不阻塞启动。 */
export async function autoRun() {
  const cfg = getCfg();
  if (!cfg.auto || !configured(cfg)) return { ok: false, why: '未开启' };
  const last = Number(store.kvGet(LAST, 0) || 0);
  if (Date.now() - last < Math.max(1, cfg.everyHours) * 3600000) return { ok: false, why: '未到间隔' };
  return backupNow();
}

export function initCloudBackup() {
  window.pbCloudBackup = {
    getCfg, setCfg, getStatus, history, check, configured, backupNow, restoreNow, autoRun, DEFAULT_CLOUD_CFG,
  };
  // 每 5 分钟检查一次是否到自动备份时间
  setInterval(() => { autoRun().catch(() => {}); }, 5 * 60 * 1000);
  autoRun().catch(() => {});
  return window.pbCloudBackup;
}

initCloudBackup();
