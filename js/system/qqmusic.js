// QQ 音乐连接（2026-12-26）
// 和网易云一样，网页不能直接连 QQ 音乐，走开源的 qq-music-api 服务（yakult-green-tea/qq-music-api，Node / Docker / Vercel 都能部署）。
// 扫码流程和网易云同形：/login/qr/key?channel= → /login/qr/create → /login/qr/check（801 等扫 / 802 已扫 / 803 成功 / 800 过期）。
// 登录后服务给一个会话 token，之后每个请求带 X-QQ-Session 头。kv qqmusicCfg = { base, token, profile, channel }
import * as store from '../store.js?v=20261226162609';

const KEY = 'qqmusicCfg';
export const cfg = () => ({ base: '', token: '', profile: null, ...(store.kvGet(KEY, {}) || {}) });
export const setCfg = (p) => store.kvSet(KEY, { ...cfg(), ...p });
export const loggedIn = () => !!cfg().token;
export const CHANNELS = [['qq', '手机 QQ'], ['wechat', '微信'], ['qqmusic', 'QQ 音乐 App']];

async function call(path, params = {}, { method = 'GET', body = null, auth = true, timeout = 15000 } = {}) {
  const c = cfg(); if (!c.base) throw new Error('还没填服务地址');
  const u = new URL(c.base.replace(/\/+$/, '') + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.searchParams.set(k, v);
  const headers = {};
  if (auth && c.token) headers['X-QQ-Session'] = c.token;
  if (body) headers['Content-Type'] = 'application/json';
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(u.toString(), { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, credentials: 'omit' });
    return await r.json().catch(() => ({}));
  } finally { clearTimeout(t); }
}

export async function ping(base) {
  try { const r = await fetch(base.replace(/\/+$/, '') + '/login/channels', { credentials: 'omit' }); const j = await r.json(); return j || {}; } catch (_) { return null; }
}
/** 服务实际支持哪些扫码通道（Vercel 上一般只有手机 QQ 和微信） */
export async function channels() {
  try {
    const j = await call('/login/channels', {}, { auth: false });
    const raw = j?.data?.channels || j?.channels || j?.data || [];
    const ids = (Array.isArray(raw) ? raw : Object.keys(raw)).map(x => typeof x === 'string' ? x : (x.id || x.channel || x.name)).filter(Boolean)
      .filter(id => { const it = Array.isArray(raw) ? raw.find(x => (x.id || x.channel || x.name || x) === id) : raw[id]; return !(it && typeof it === 'object' && it.available === false); });
    const known = CHANNELS.filter(([id]) => ids.includes(id));
    return known.length ? known : CHANNELS.slice(0, 2);
  } catch (_) { return CHANNELS.slice(0, 2); }
}

export async function qrStart(channel = 'qq') {
  const k = await call('/login/qr/key', { channel }, { auth: false });
  const key = k?.data?.unikey || k?.unikey; if (!key) throw new Error(k?.message || '拿不到二维码');
  const q = await call('/login/qr/create', { key, qrimg: 'true', channel }, { auth: false });
  return { key, img: q?.data?.qrimg || q?.qrimg || '' };
}
// 803 时服务回 cookie: "qqmusic_session=<token>"，只取 token
const tokenOf = (j) => {
  const direct = j?.token || j?.data?.token || j?.session || j?.data?.session;
  if (direct) return direct;
  const ck = String(j?.cookie || j?.data?.cookie || '');
  const m = ck.match(/qqmusic_session=([^;\s]+)/);
  return m ? m[1] : '';
};
/** 返回 { code, hint } */
export async function qrCheck(key) {
  const j = await call('/login/qr/check', { key }, { auth: false });
  const code = j?.code || j?.data?.code || 0;
  if (code === 803) { const tk = tokenOf(j); if (tk) { setCfg({ token: tk }); await refreshProfile().catch(() => {}); } }
  return { code, hint: j?.failureHint || j?.data?.failureHint || j?.message || '' };
}
export async function refreshProfile() {
  const j = await call('/user/detail');
  const d = j?.data || j || {};
  const p = d.creator || d.profile || d.user || d;
  const name = p?.nick || p?.nickname || p?.name || '';
  setCfg({ profile: name ? { name, avatar: p.headpic || p.avatar || p.avatarUrl || '' } : (cfg().token ? { name: 'QQ 音乐用户', avatar: '' } : null) });
  return cfg().profile;
}
/** sealed 会话（Vercel）要客户端自己续期：距到期不足 6 小时服务才换新 token */
export async function refreshSession() {
  if (!cfg().token) return;
  try { const j = await call('/login/refresh', {}, { method: 'POST' }); const tk = j?.data?.token; if (tk && j?.data?.rotated) setCfg({ token: tk }); } catch (_) {}
}
export async function logout() { try { await call('/logout'); } catch (_) {} setCfg({ token: '', profile: null }); }

// 给音乐功能用的口子
export async function search(keyword, limit = 20) {
  const j = await call('/search', { keyword, type: 'song', page: 1, limit: Math.min(20, limit) });
  return (j?.items || j?.data?.items || []).map(s => ({ mid: s.mid || s.songmid || s.id, title: s.name || s.title || s.songname, artist: (s.singer || s.singers || []).map?.(a => a.name).join(' / ') || s.artist || '', album: s.album?.name || s.albumname || '', cover: s.cover || s.album?.cover || '' }));
}
export async function songUrl(mid) {
  const j = await call('/getMusicPlay/' + encodeURIComponent(mid), { quality: '128' });
  const pu = j?.data?.playUrl || j?.playUrl || {};
  const x = pu[mid] || Object.values(pu)[0];
  return typeof x === 'string' ? x : (x?.url || '');
}
