// js/cloud-backup.js —— 云端备份（不再是占位）
// 自带 REST 客户端：上传到自定义端点 / 从端点恢复 / 检查连通性 / 自动备份 / 失败重试。
// 服务端由用户自己提供（任意能收 POST JSON、能返回 GET JSON 的地址），网页侧只做客户端。
import * as store from './store.js?v=20261221234000';

const CFG = 'cloudBackupCfg';
const ST = 'cloudBackupStatus';
const HIST = 'cloudBackupHistory';
const LAST = 'cloudBackupLastAt';
export const DEFAULT_CLOUD_CFG = { url: '', token: '', auto: false, everyHours: 6, keep: 3, retries: 3 };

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

/** 连通性检查：GET 端点拿不到 JSON 也只算「可达」，不破坏备份格式。 */
export async function check() {
  const cfg = getCfg();
  if (!cfg.url) { setStatus('idle', '未配置'); return { ok: false, why: '未配置端点' }; }
  try {
    const r = await withRetry(() => fetch(cfg.url, { method: 'GET', headers: headers(cfg) }));
    setStatus(r.ok ? 'ok' : 'warn', r.ok ? '端点已连通' : `端点返回 ${r.status}`, { http: r.status });
    return { ok: r.ok, status: r.status };
  } catch (e) {
    setStatus('error', '端点不可达：' + (e?.message || '网络错误'));
    return { ok: false, why: e?.message || '网络错误' };
  }
}

/** 立即备份：导出本机全量数据 → POST 端点 → 写状态与历史。 */
export async function backupNow() {
  const cfg = getCfg();
  if (!cfg.url) { setStatus('idle', '未配置端点'); return { ok: false, why: '未配置端点' }; }
  setStatus('busy', '正在导出并上传…');
  try {
    const payload = await store.exportData();
    const r = await withRetry(() => fetch(cfg.url, {
      method: 'POST', headers: headers(cfg), body: JSON.stringify(payload),
    }));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    store.kvSet(LAST, Date.now());
    pushHistory({ at: Date.now(), kind: 'backup', bytes: JSON.stringify(payload).length, ok: true });
    setStatus('ok', '备份完成');
    return { ok: true, bytes: JSON.stringify(payload).length };
  } catch (e) {
    pushHistory({ at: Date.now(), kind: 'backup', ok: false, error: String(e?.message || e) });
    setStatus('error', '备份失败：' + (e?.message || '网络错误'));
    return { ok: false, why: e?.message || '网络错误' };
  }
}

/** 云端恢复：GET 端点 → 校验备份格式 → 导入本机（合并）。 */
export async function restoreNow() {
  const cfg = getCfg();
  if (!cfg.url) { setStatus('idle', '未配置端点'); return { ok: false, why: '未配置端点' }; }
  setStatus('busy', '正在拉取云端备份…');
  try {
    const r = await withRetry(() => fetch(cfg.url, { method: 'GET', headers: headers(cfg) }));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const payload = await r.json();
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
  if (!cfg.auto || !cfg.url) return { ok: false, why: '未开启' };
  const last = Number(store.kvGet(LAST, 0) || 0);
  if (Date.now() - last < Math.max(1, cfg.everyHours) * 3600000) return { ok: false, why: '未到间隔' };
  return backupNow();
}

export function initCloudBackup() {
  window.pbCloudBackup = {
    getCfg, setCfg, getStatus, history, check, backupNow, restoreNow, autoRun, DEFAULT_CLOUD_CFG,
  };
  // 每 5 分钟检查一次是否到自动备份时间
  setInterval(() => { autoRun().catch(() => {}); }, 5 * 60 * 1000);
  autoRun().catch(() => {});
  return window.pbCloudBackup;
}

initCloudBackup();
