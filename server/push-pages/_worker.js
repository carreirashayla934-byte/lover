// 小手机 · 后台推送接口（Cloudflare Pages「高级模式」_worker.js；2026-12-27 从 Worker 迁过来，
// 因为 workers.dev 在国内基本连不上，pages.dev 通常能直连）
// 作用：网页关掉以后，TA 还能按你设的频率主动给你发消息，手机上弹系统通知。
// 做法：网页定时把「主动发信息要用的东西」（人设、记忆、最近聊天、你的模型接口）同步到这里；
//       Cron 每 10 分钟检查一次，到点就调用你的模型写一条消息，存进待取列表，再发一个不带内容的 Web Push；
//       手机上的 Service Worker 收到后来这里取文字弹通知，下次打开小手机时消息自动进聊天记录。
// 只服务你一个人：所有接口都要带 SECRET（在 Worker 的变量里设置）。数据存在你自己的 KV 里。
// 绑定：KV 命名空间绑定名 PUSH；变量 SECRET。
// Pages 没有定时触发：由 server/push-cron 那个只管定时的 Worker（或任意外部定时服务）每 10 分钟 POST /tick 一次。

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...CORS } });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,x-secret', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = new TextEncoder();
const rand = (a, b) => a + Math.random() * (b - a);
const uid = () => crypto.randomUUID();

async function getJSON(env, k, d) { const v = await env.PUSH.get(k); return v ? JSON.parse(v) : d; }
const putJSON = (env, k, v) => env.PUSH.put(k, JSON.stringify(v));

// ---------- VAPID：第一次用时生成一对密钥存进 KV ----------
async function vapid(env) {
  let v = await getJSON(env, 'vapid', null);
  if (v) return v;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  v = { pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), priv: await crypto.subtle.exportKey('jwk', kp.privateKey) };
  await putJSON(env, 'vapid', v);
  return v;
}
async function vapidAuth(env, endpoint) {
  const v = await vapid(env);
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:mini-phone@example.com' })));
  const key = await crypto.subtle.importKey('jwk', v.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.pub}`;
}
/** 不带内容的推送（不用加密）；SW 收到后自己来取文字 */
async function pushAll(env) {
  const subs = await getJSON(env, 'subs', []);
  const keep = [];
  for (const s of subs) {
    try {
      const r = await fetch(s.endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'high', Authorization: await vapidAuth(env, s.endpoint), 'Content-Length': '0' } });
      if (r.status !== 404 && r.status !== 410) keep.push(s);
    } catch (_) { keep.push(s); }
  }
  if (keep.length !== subs.length) await putJSON(env, 'subs', keep);
  return keep.length;
}

// ---------- 生成一条主动消息 ----------
function localNow(tzMin) { const d = new Date(Date.now() + tzMin * 60000); return { h: d.getUTCHours(), m: d.getUTCMinutes(), day: d.toISOString().slice(0, 10), text: `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}` }; }
const mins = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
function asleep(r, t) { const cur = t.h * 60 + t.m, a = mins(r.sleepStart), b = mins(r.sleepEnd); if (a === b) return false; return a < b ? cur >= a && cur < b : cur >= a || cur < b; }

async function generate(api, r, t) {
  const waited = Math.round((Date.now() - (r.lastUserAt || r.lastAnyAt || Date.now())) / 60000);
  const sys = `你是「${r.name}」，正在一部小手机里和对方私聊。\n${r.system || ''}\n\n只输出会发出的消息本身，不要解释、不要引号、不要前缀。可以用 /// 分隔 2-3 条连续短消息。`;
  const hist = (r.history || []).slice(-20).map(x => ({ role: x.r === 'u' ? 'user' : 'assistant', content: x.t }));
  const prompt = `现在是对方那边的 ${t.text}。对方已经 ${waited} 分钟没有给你发消息了，网页也没开着。请按你的人设主动找对方：5-30 个字，可以是分享日常、关心、撒娇、接着之前的话题；不要每次都是"在吗""想你了"。${(r.unanswered || 0) >= 2 ? '你已经发过几条对方都没回，这次换个语气。' : ''}只输出消息内容。`;
  const base = String(api.baseUrl || '').replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  const res = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + api.apiKey },
    body: JSON.stringify({ model: api.model, temperature: 0.9, max_tokens: 200, messages: [{ role: 'system', content: sys }, ...hist, { role: 'user', content: prompt }] }) });
  if (!res.ok) throw new Error('model ' + res.status);
  const j = await res.json();
  let text = String(j?.choices?.[0]?.message?.content || '').trim().replace(/^["「]|["」]$/g, '');
  if (text.startsWith('{')) { try { const a = JSON.parse(text).messages; if (Array.isArray(a)) text = a.join('///'); } catch (_) {} }
  return text.split(/\/\/\/|\n+/).map(s => s.trim()).filter(Boolean).slice(0, 3);
}

async function tick(env) {
  const st = await getJSON(env, 'state', null);
  if (!st || !st.on || !st.api?.apiKey) return { skip: 'no-state' };
  if (Date.now() - (st.aliveAt || 0) < 4 * 60000) return { skip: 'page-open' };   // 网页开着时由网页自己负责
  const t = localNow(st.tzMin || 0);
  const pending = await getJSON(env, 'pending', []);
  let made = 0;
  for (const r of st.roles || []) {
    if (r.day !== t.day) { r.day = t.day; r.dayCount = 0; }
    if (!r.nextAt) r.nextAt = (r.lastAnyAt || Date.now()) + rand(r.minDelay || 30, r.maxDelay || 90) * 60000;
    if (Date.now() < r.nextAt || asleep(r, t) || r.dayCount >= (r.cap || 10)) continue;
    try {
      const segs = await generate(st.api, r, t);
      if (!segs.length) continue;
      const at = Date.now();
      pending.push({ id: uid(), chatId: r.chatId, roleId: r.roleId, name: r.name, segs, at });
      r.history = [...(r.history || []), ...segs.map(s => ({ r: 'a', t: s, at }))].slice(-30);
      r.lastAnyAt = at; r.dayCount = (r.dayCount || 0) + 1; r.unanswered = (r.unanswered || 0) + 1;
      r.nextAt = at + rand(r.minDelay || 30, r.maxDelay || 90) * 60000 * Math.min(4, 1 + r.unanswered * 0.7);   // 越没回越久才再发
      made++;
    } catch (e) { r.nextAt = Date.now() + 30 * 60000; st.lastError = String(e.message || e); }
  }
  await putJSON(env, 'state', st);
  if (made) { await putJSON(env, 'pending', pending.slice(-50)); await pushAll(env); }
  return { made };
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    if (url.pathname === '/' && req.method === 'GET') return new Response('小手机推送接口已部署' + (env.PUSH ? '' : '（还没绑定 KV：PUSH）') + (env.SECRET ? '' : '（还没设置 SECRET）'), { headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } });
    if (!env.PUSH) return J({ error: '没绑定 KV（变量名 PUSH）' }, 500);
    if (!env.SECRET || (req.headers.get('x-secret') || url.searchParams.get('s')) !== env.SECRET) return J({ error: 'secret' }, 401);
    const p = url.pathname.replace(/\/+$/, '');
    if (p === '/vapid') return J({ key: (await vapid(env)).pub });
    if (p === '/register' && req.method === 'POST') {
      const { sub } = await req.json();
      if (!sub?.endpoint) return J({ error: 'sub' }, 400);
      const subs = (await getJSON(env, 'subs', [])).filter(s => s.endpoint !== sub.endpoint);
      subs.push(sub); await putJSON(env, 'subs', subs.slice(-5));
      return J({ ok: true, subs: subs.length });
    }
    if (p === '/state' && req.method === 'POST') {
      const next = await req.json();
      const old = await getJSON(env, 'state', {});
      // 保留服务端自己的节奏（nextAt / 当天条数 / 没回的次数）；网页上用户回过话就清零
      const byId = Object.fromEntries((old.roles || []).map(r => [r.roleId, r]));
      next.roles = (next.roles || []).map(r => {
        const o = byId[r.roleId] || {};
        const replied = (r.lastUserAt || 0) > (o.lastUserAt || 0);
        return { ...r, day: o.day, dayCount: o.dayCount || 0, unanswered: replied ? 0 : (o.unanswered || 0), nextAt: replied || (r.lastAnyAt || 0) > (o.lastAnyAt || 0) ? 0 : o.nextAt };
      });
      await putJSON(env, 'state', { ...next, lastError: old.lastError || '' });
      return J({ ok: true });
    }
    if (p === '/alive' && req.method === 'POST') {
      const st = await getJSON(env, 'state', null);
      if (st) { st.aliveAt = Number((await req.json()).aliveAt) || 0; await putJSON(env, 'state', st); }
      return J({ ok: true });
    }
    if (p === '/pending') return J({ items: await getJSON(env, 'pending', []) });
    if (p === '/ack' && req.method === 'POST') {
      const { ids = [] } = await req.json();
      const left = (await getJSON(env, 'pending', [])).filter(x => !ids.includes(x.id));
      await putJSON(env, 'pending', left);
      return J({ ok: true, left: left.length });
    }
    if (p === '/test' && req.method === 'POST') {
      const pending = await getJSON(env, 'pending', []);
      pending.push({ id: uid(), test: true, name: '小手机', segs: ['后台推送通了，关掉网页也能收到 TA 的消息。'], at: Date.now() });
      await putJSON(env, 'pending', pending);
      return J({ ok: true, sent: await pushAll(env) });
    }
    if (p === '/status') { const st = await getJSON(env, 'state', {}); return J({ on: !!st.on, roles: (st.roles || []).map(r => ({ name: r.name, nextAt: r.nextAt, dayCount: r.dayCount })), subs: (await getJSON(env, 'subs', [])).length, lastError: st.lastError || '' }); }
    if (p === '/tick' && req.method === 'POST') return J(await tick(env));
    return J({ error: 'not found' }, 404);
  },
};
