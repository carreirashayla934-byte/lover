// 小手机 · 推送定时器（Cloudflare Worker，只负责定时，2026-12-27）
// Pages 不支持 Cron，所以用这个 Worker 每 10 分钟去敲一下 Pages 接口的 /tick。
// 它是 Cloudflare 自己的机器去访问 pages.dev，跟国内能不能连上 workers.dev 没关系；手机不需要访问它。
// 变量：PAGES_URL（你的 https://xxx.pages.dev）、SECRET（和 Pages 那边一样）。触发器：Cron */10 * * * *
async function hit(env) {
  const base = String(env.PAGES_URL || '').replace(/\/+$/, '');
  const r = await fetch(base + '/tick', { method: 'POST', headers: { 'x-secret': env.SECRET || '', 'content-type': 'application/json' }, body: '{}' });
  return r.status + ' ' + (await r.text());
}
export default {
  async scheduled(_e, env, ctx) { ctx.waitUntil(hit(env)); },
  // 打开这个 Worker 的地址可以手动敲一次，看看 Pages 那边回了什么
  async fetch(_req, env) { return new Response(await hit(env), { headers: { 'content-type': 'text/plain; charset=utf-8' } }); },
};
