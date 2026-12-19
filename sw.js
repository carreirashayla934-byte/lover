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

/* CACHEBUST_NETWORK_FIRST */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  // 强制走网络、绕过 HTTP 缓存，保证每次部署后立即生效；断网时回退缓存
  event.respondWith(
    fetch(req, { cache: 'no-store' }).catch(async () => {
      const hit = await caches.match(req);
      return hit || Response.error();
    })
  );
});
