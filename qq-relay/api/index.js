// 小手机的 QQ 音乐中转（Vercel）：把请求交给开源的 qq-music-api，并加上跨域头，让 github.io 上的小手机能调用。
import handleRequest from '@yakult-green-tea/qq-music-api/serverless';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, X-QQ-Session',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-QQ-Session',
};

async function handle(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const u = new URL(request.url);
  const p = u.searchParams.get('__p');
  if (p !== null) { u.pathname = p || '/'; u.searchParams.delete('__p'); }
  const init = { method: request.method, headers: request.headers };
  if (!['GET', 'HEAD'].includes(request.method)) { init.body = await request.arrayBuffer(); }
  const res = await handleRequest(new Request(u.toString(), init), process.env);
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) h.set(k, v);
  return new Response(res.body, { status: res.status, headers: h });
}

export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
