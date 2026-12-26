/* 小手机 · Service Worker
 * 职责：系统通知的弹出与点击唤起。App 本身不依赖 SW 缓存，页面始终走网络。
 * 移动端 PWA（添加到主屏幕）里 new Notification() 不会弹出通知，
 * 必须由已激活的 Service Worker 调用 registration.showNotification()。
 */

self.addEventListener('install', () => {
  // 新版本立即接管，避免用户需要关掉再打开才生效
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

/* 2026-12-26 后台推送：Worker 发来不带内容的推送，这里去 Worker 取最新一条的文字再弹通知。
   iOS 要求每次推送都必须弹一条通知，取不到文字也弹一条兜底的。 */
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let title = '小手机', body = 'TA 给你发了消息', tag = 'pb-push';
    try {
      const cache = await caches.open('pb-push-cfg');
      const res = await cache.match('./__push_cfg');
      const cfg = res ? await res.json() : null;
      if (cfg && cfg.url) {
        const r = await fetch(cfg.url + '/pending', { headers: { 'x-secret': cfg.secret || '' } });
        const j = await r.json();
        const items = (j && j.items) || [];
        const last = items[items.length - 1];
        if (last) {
          title = last.name || title;
          body = (last.segs || []).join(' ') || body;
          tag = 'pb-push-' + (last.chatId || 'test');
          if (items.length > 1) body = body + `（还有 ${items.length - 1} 条）`;
        }
      }
    } catch (e) {}
    await self.registration.showNotification(title, { body, tag, renotify: true, icon: './assets/icon-192.png', data: { url: './index.html' } });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './index.html';
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of list) {
      // 已有窗口就直接聚焦，保留当前 App 状态与 sharecode
      if ('focus' in client) return client.focus();
    }
    if (self.clients.openWindow) return self.clients.openWindow(url);
  })());
});

/* 2026-12-22 缓存策略：带 ?v= 构建戳的文件和 assets/ 图片字体 → 缓存优先（戳一变就是新 URL，不会拿到旧版）；
   页面本身和其它请求 → 网络优先，断网回退缓存。以前全部 no-store，每开一个应用都要重新下载。 */
const RT = 'pb-rt-v1';
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  const immutable = url.searchParams.has('v') || /\/assets\/|\.(woff2?|ttf|otf|png|jpe?g|webp|gif|svg)$/i.test(url.pathname);
  if (immutable) {
    event.respondWith((async () => {
      const c = await caches.open(RT);
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) {
        c.put(req, res.clone()).catch(() => {});
        // 同一文件的旧构建戳清掉，免得缓存越积越多
        if (url.searchParams.has('v')) c.keys().then(ks => ks.forEach(k => { try { const u = new URL(k.url); if (u.pathname === url.pathname && u.search !== url.search) c.delete(k); } catch (_) {} }));
      }
      return res;
    })());
    return;
  }
  event.respondWith(
    fetch(req, { cache: 'no-store' }).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(RT).then(c => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(async () => (await caches.match(req)) || Response.error())
  );
});
