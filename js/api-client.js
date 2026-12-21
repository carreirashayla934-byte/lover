// 统一 API 客户端 —— 对照 float-yyk 的 app/api/* 64 条 route.ts
// 前端所有 /api/* 调用走这里：探测到本地服务就真发请求；没起服务则静默降级本地等价，
// 保证「双击 小手机.html」依然可用。
const CANDIDATES = [location.origin, 'http://127.0.0.1:8787', 'http://localhost:8787'];
let base = '', available = false, health = null, tried = false;
export const apiBase = () => base;
export const apiAvailable = () => available;
export const apiHealth = () => health;

async function probe() {
  if (tried) return available; tried = true;
  for (const b of CANDIDATES) {
    try {
      const r = await fetch(b + '/api/_health', { signal: AbortSignal.timeout(900) });
      const j = await r.json();
      if (j?.ok) { base = b; available = true; health = j; break; }
    } catch (_) {}
  }
  try { window.dispatchEvent(new CustomEvent('pb-api-ready', { detail: { available, base, health } })); } catch (_) {}
  return available;
}

/** call(path, {method, body}) —— 返回 {ok, data, via}；via=api|local */
export async function call(path, { method = 'GET', body = null } = {}) {
  if (!tried) await probe();
  if (!available) return { ok: true, via: 'local', data: { ok: true, local: true, note: '未启动服务端，走本地等价' } };
  try {
    const r = await fetch(base + (path.startsWith('/') ? path : '/api/' + path), {
      method, headers: { 'Content-Type': 'application/json' },
      body: ['GET','DELETE'].includes(method) ? undefined : JSON.stringify(body || {}),
      signal: AbortSignal.timeout(12000),
    });
    const j = await r.json();
    return { ok: r.ok && j?.ok !== false, via: 'api', data: j };
  } catch (e) {
    return { ok: false, via: 'api', data: { ok: false, error: String(e).slice(0,160) } };
  }
}
export const get = (p, q) => call(p + (q ? '?' + new URLSearchParams(q) : ''));
export const post = (p, b) => call(p, { method: 'POST', body: b || {} });
export const put = (p, b) => call(p, { method: 'PUT', body: b || {} });
export const del = (p, b) => call(p, { method: 'DELETE', body: b || {} });

/** 通用表读写：服务端在线走 API，离线降级到 IndexedDB 同名表。 */
export async function apiTable(path, method, body) {
  const r = await call(path, { method, body });
  if (r.via === 'api') return r;
  try { const S = await import('./store.js?v=20261222031500');
    const key = (path.replace(/^\/api\//,'').replace(/\//g,'_'));
    if (method === 'GET') return { ok:true, via:'local', data:{ ok:true, items: (await S.getAll(key)) || [] } };
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') return { ok:true, via:'local', data:{ ok:true, item: await S.put(key, body) } };
    return { ok:true, via:'local', data:{ ok:true } };
  } catch (_) { return r; }
}

export function expose() {
  window.pbApi = { call, get, post, put, del, apiTable, probe,
    available: apiAvailable, base: apiBase, health: apiHealth };
  return window.pbApi;
}
expose();
probe().catch(()=>{});
