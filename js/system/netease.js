// 网易云音乐连接（2026-12-26）
// 浏览器不能直接调网易云（跨域 + 加密），所以走开源的 NeteaseCloudMusicApi 服务（自己部署一个，Vercel 一键就行）。
// 这里只存：服务地址 + 登录后的 cookie（kv neteaseCfg），一切请求都带 cookie 发到那个服务。
import * as store from '../store.js?v=20261226163749';

const KEY = 'neteaseCfg';
export const cfg = () => ({ base: '', cookie: '', profile: null, ...(store.kvGet(KEY, {}) || {}) });
export const setCfg = (p) => store.kvSet(KEY, { ...cfg(), ...p });
export const ready = () => !!cfg().base;
export const loggedIn = () => !!(cfg().cookie && cfg().profile);

async function call(path, params = {}, { timeout = 12000 } = {}) {
  const c = cfg(); if (!c.base) throw new Error('还没填服务地址');
  const u = new URL(c.base.replace(/\/+$/, '') + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.searchParams.set(k, v);
  u.searchParams.set('timestamp', Date.now());
  if (c.cookie && !params.noCookie) u.searchParams.set('cookie', c.cookie);
  u.searchParams.delete('noCookie');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(u.toString(), { signal: ctl.signal, credentials: 'omit' });
    const j = await r.json().catch(() => ({}));
    return j;
  } finally { clearTimeout(t); }
}

export async function ping(base) {
  try { const r = await fetch(base.replace(/\/+$/, '') + '/login/qr/key?timestamp=' + Date.now(), { credentials: 'omit' }); const j = await r.json(); return !!j?.data?.unikey; } catch (_) { return false; }
}

// 扫码登录
export async function qrStart() {
  const k = await call('/login/qr/key', { noCookie: 1 });
  const key = k?.data?.unikey; if (!key) throw new Error('拿不到二维码');
  const q = await call('/login/qr/create', { key, qrimg: 'true', noCookie: 1 });
  return { key, img: q?.data?.qrimg || '', url: q?.data?.qrurl || '' };
}
/** 800 过期 / 801 等扫码 / 802 已扫待确认 / 803 成功 */
export async function qrCheck(key) {
  const j = await call('/login/qr/check', { key, noCookie: 1 });
  if (j.code === 803 && j.cookie) { setCfg({ cookie: j.cookie }); await refreshProfile(); }
  return j.code || 0;
}
// 手机号 + 验证码（同一台手机上扫不了码时用）
export const sendCaptcha = (phone) => call('/captcha/sent', { phone, noCookie: 1 });
export async function phoneLogin(phone, captcha) {
  const j = await call('/login/cellphone', { phone, captcha, noCookie: 1 });
  if (j.code === 200 && j.cookie) { setCfg({ cookie: j.cookie }); await refreshProfile(); return { ok: true }; }
  return { ok: false, msg: j.message || j.msg || '登录失败' };
}
export async function refreshProfile() {
  const j = await call('/login/status');
  const p = j?.data?.profile || j?.profile || null;
  setCfg({ profile: p ? { uid: p.userId, name: p.nickname, avatar: p.avatarUrl } : null });
  return p;
}
export async function logout() { try { await call('/logout'); } catch (_) {} setCfg({ cookie: '', profile: null }); }

// 给音乐功能用的几个口子
export async function search(keywords, limit = 20) {
  const j = await call('/cloudsearch', { keywords, limit });
  return (j?.result?.songs || []).map(s => ({ id: s.id, title: s.name, artist: (s.ar || []).map(a => a.name).join(' / '), album: s.al?.name || '', cover: s.al?.picUrl || '', dur: Math.round((s.dt || 0) / 1000) }));
}
export async function songUrl(id) {
  const j = await call('/song/url/v1', { id, level: 'standard' });
  return j?.data?.[0]?.url || '';
}
export async function myPlaylists() {
  const uid = cfg().profile?.uid; if (!uid) return [];
  const j = await call('/user/playlist', { uid, limit: 50 });
  return (j?.playlist || []).map(p => ({ id: p.id, name: p.name, count: p.trackCount, cover: p.coverImgUrl }));
}
export async function playlistTracks(id, limit = 100) {
  const j = await call('/playlist/track/all', { id, limit });
  return (j?.songs || []).map(s => ({ id: s.id, title: s.name, artist: (s.ar || []).map(a => a.name).join(' / '), album: s.al?.name || '', cover: s.al?.picUrl || '', dur: Math.round((s.dt || 0) / 1000) }));
}
