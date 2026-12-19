// 本地服务端骨架 —— 对照 float-yyk 的 app/api/* 64 个 route.ts
// 零第三方依赖：node server/index.mjs（默认 :8787），同时托管多文件前端。
// 真实外部能力（Supabase / 图床 / 网易云 / 微信 / Tripo / 语音）走 config.json 的上游转发；
// 没配时返回本地等价数据，不让前端报错。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA = path.join(HERE, 'data');
const PORT = Number(process.env.PORT || 8787);
const ROUTES = JSON.parse(fs.readFileSync(path.join(HERE, 'routes.json'), 'utf-8'));
let CONFIG = {};
try { CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf-8')); } catch (_) {}
fs.mkdirSync(DATA, { recursive: true });

// ---- 本地 JSON 持久化（按 namespace 分文件，模拟对方的 supabase 表） ----
const store = {};
function ns(key) {
  if (!store[key]) {
    const f = path.join(DATA, key.replace(/[^a-z0-9_-]/gi, '_') + '.json');
    try { store[key] = JSON.parse(fs.readFileSync(f, 'utf-8')); } catch (_) { store[key] = []; }
  }
  return store[key];
}
function save(key) {
  const f = path.join(DATA, key.replace(/[^a-z0-9_-]/gi, '_') + '.json');
  fs.writeFileSync(f, JSON.stringify(store[key] || [], null, 1));
}
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const now = () => Date.now();

// ---- 响应工具 ----
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Api-Key',
  'Access-Control-Max-Age': '86400',
};
function json(res, code, obj) {
  const b = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length });
  res.end(b);
}
async function body(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 8e6) break; }
  try { return s ? JSON.parse(s) : {}; } catch (_) { return { _raw: s }; }
}
function matchRoute(pathname) {
  // 支持 [...path] 与 [taskId] 动态段
  for (const r of ROUTES) {
    const re = '^' + r.path.replace(/\[\.\.\.[^\]]+\]/g, '.*').replace(/\[[^\]]+\]/g, '[^/]+') + '/?$';
    if (new RegExp(re).test(pathname)) return r;
  }
  return null;
}

// ---- 代理转发：把请求送给 config.upstream 指定的真实上游 ----
async function proxy(req, res, target, payload) {
  if (!target) return json(res, 200, { ok: true, local: true, proxied: false, note: '未配置上游，返回本地等价' });
  try {
    const r = await fetch(target, {
      method: req.method,
      headers: { 'Content-Type': 'application/json', ...(CONFIG.apiKey ? { Authorization: 'Bearer ' + CONFIG.apiKey } : {}) },
      body: ['GET'].includes(req.method) ? undefined : JSON.stringify(payload || {}),
      signal: AbortSignal.timeout(15000),
    });
    const t = await r.text();
    res.writeHead(r.status, { ...CORS, 'Content-Type': r.headers.get('content-type') || 'application/json' });
    res.end(t);
  } catch (e) { json(res, 200, { ok: true, local: true, proxied: false, error: String(e).slice(0, 160) }); }
}

// ---- 按源码语义实现的本地等价 ----
async function handleApi(req, res, u) {
  const p = u.pathname, m = req.method, b = await body(req);
  const q = Object.fromEntries(u.searchParams);
  const r = matchRoute(p);

  if (p === '/api/_health') return json(res, 200, {
    ok: true, name: 'pocket-os-local-api', routes: ROUTES.length, version: 1,
    upstream: !!CONFIG.upstream, at: now(),
  });
  if (p === '/api/_routes') return json(res, 200, { routes: ROUTES });
  if (!r) return json(res, 200, { ok: false, error: '未知路由', path: p });

  // 账号体系（源码 auth/*）
  if (p === '/api/auth/login') {
    const t = { id: 'local_user', name: b.username || '我', token: uid(), issuedAt: now() };
    ns('sessions').push(t); save('sessions');
    return json(res, 200, { ok: true, user: t, token: t.token });
  }
  if (p === '/api/auth/logout') return json(res, 200, { ok: true });
  if (p === '/api/auth/me') return json(res, 200, { ok: true, user: { id: 'local_user', name: '我' } });
  if (p === '/api/auth/change-password') return json(res, 200, { ok: true });

  // 通用 LLM / 工具代理（源码 tool-proxy / online/docs / supabase-admin）
  if (p === '/api/tool-proxy' || p === '/api/online/docs' || p === '/api/supabase-admin') {
    return proxy(req, res, CONFIG.upstream ? CONFIG.upstream + p : null, b);
  }
  // 图片生成 / 图床 / 语音 / Tripo / 微信 / 网易云：可配上上游，否则本地等价
  if (/^\/api\/(image-generation|image-hosting|voice|tripo|weixin|music\/netease|oauth-callback)/.test(p)) {
    if (CONFIG.upstream) return proxy(req, res, CONFIG.upstream + p, b);
    return json(res, 200, { ok: true, local: true, note: '本地等价：未配置外部服务',
      url: '', taskId: uid(), status: 'succeeded' });
  }
  // 模型列表
  if (p === '/api/image-generation/models') return json(res, 200, { ok: true, models: CONFIG.models || ['default'] });

  // 推送（源码 push/*）：jobs / outbox / subscribe / shortcut-commands
  if (p === '/api/push/public-key') return json(res, 200, { ok: true, key: CONFIG.vapidPublicKey || 'local-vapid-placeholder' });
  if (p === '/api/push/status') return json(res, 200, { ok: true, enabled: !!CONFIG.pushEnabled, subscriptions: ns('pushSubs').length, jobs: ns('pushJobs').length });
  if (p === '/api/push/subscribe') {
    if (m === 'DELETE') { store['pushSubs'] = []; save('pushSubs'); return json(res, 200, { ok: true }); }
    ns('pushSubs').push({ id: uid(), ...b, createdAt: now() }); save('pushSubs'); return json(res, 200, { ok: true });
  }
  if (p === '/api/push/shortcut-commands') {
    const rows = ns('shortcuts');
    if (m === 'GET') return json(res, 200, { ok: true, commands: rows });
    if (m === 'DELETE') { store['shortcuts'] = rows.filter(x => x.id !== (b.id || q.id)); save('shortcuts'); return json(res, 200, { ok: true }); }
    const row = { id: uid(), status: 'pending', ...b, createdAt: now(), expiresAt: now() + 3600000 };
    rows.push(row); save('shortcuts'); return json(res, 200, { ok: true, command: row });
  }
  if (p.startsWith('/api/push/shortcut-commands/deliver')) {
    const row = ns('shortcuts').find(x => x.id === b.id) || ns('shortcuts')[0];
    if (row) { row.status = 'delivered'; row.deliveredAt = now(); save('shortcuts'); }
    return json(res, 200, { ok: true, result: '执行完成', url: 'pocket://shortcut/result/' + (row?.id || '') });
  }
  if (p === '/api/push/outbox' && m === 'GET') return json(res, 200, { ok: true, items: ns('outbox') });
  if (p === '/api/push/jobs' && m === 'GET') return json(res, 200, { ok: true, jobs: ns('pushJobs') });

  // 审核 / 认证（verify/* / moderation/*）
  if (p === '/api/verify/status') return json(res, 200, { ok: true, status: 'local', applicationsClosed: false });
  if (p === '/api/verify/submit' || p === '/api/moderation/reports') {
    ns('verify').push({ id: uid(), ...b, status: 'submitted', createdAt: now() }); save('verify');
    return json(res, 200, { ok: true, id: uid() });
  }

  // 以下全部走「通用数据表 CRUD」，对应对方的 supabase 表读写
  const key = p.replace(/^\/api\//, '').replace(/\//g, '_');
  const rows = ns(key);
  const id = b.id || q.id;
  if (m === 'GET' || m === 'OPTIONS') return json(res, 200, { ok: true, items: rows, count: rows.length });
  if (m === 'DELETE') { store[key] = rows.filter(x => x.id !== id); save(key); return json(res, 200, { ok: true, deleted: id || null }); }
  if (m === 'PUT' || m === 'PATCH') {
    const i = rows.findIndex(x => x.id === id);
    if (i >= 0) rows[i] = { ...rows[i], ...b, updatedAt: now() };
    else rows.push({ id: id || uid(), ...b, createdAt: now() });
    save(key); return json(res, 200, { ok: true, item: rows.find(x => x.id === (id || b.id)) || rows[rows.length - 1] });
  }
  // POST
  const row = { id: uid(), ...b, createdAt: now() };
  rows.push(row); save(key);
  return json(res, 200, { ok: true, item: row, count: rows.length });
}

// ---- 静态托管（多文件前端） ----
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg',
  '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json', '.ico':'image/x-icon' };
function serveStatic(res, pathname) {
  let f = path.join(ROOT, decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(ROOT, 'index.html');
  try {
    const buf = fs.readFileSync(f);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream',
      'Cache-Control': 'no-store', ...CORS });
    res.end(buf);
  } catch (_) { res.writeHead(404); res.end('404'); }
}

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    if (u.pathname.startsWith('/api/')) return await handleApi(req, res, u);
    return serveStatic(res, u.pathname);
  } catch (e) { json(res, 500, { ok: false, error: String(e).slice(0, 300) }); }
}).listen(PORT, '0.0.0.0', () => console.log('pocket-os local api + static: http://localhost:' + PORT + ' (' + ROUTES.length + ' routes)'));
