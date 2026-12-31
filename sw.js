// 只处理本实验台的离线资源，允许部署在静态站点的任意子目录。
try { importScripts('./shared/catalog.js'); } catch { /* 目录缺失时仍可缓存首页。 */ }
const prefix = `little-physics:${self.registration.scope}:`;
const cacheName = prefix + 'v3';
const modules = self.LabCatalog?.modules || [['index.html', 'home.css', 'manifest.webmanifest']];
const groups = modules.map(files => files.map(file => new URL(file, self.registration.scope).href));
const assets = new Set(groups.flat());

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await Promise.allSettled(groups.map(async urls => {
      const requests = urls.map(url => new Request(url, { cache: 'reload' }));
      try {
        await cache.addAll(requests);
      } catch {
        // addAll 整组原子失败；坏组中可用的脚本和样式也尽量留下。
        await Promise.allSettled(requests.map(request => cache.add(request)));
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.endsWith('/')) url.pathname += 'index.html';
  url.search = '';
  if (!assets.has(url.href)) return;
  event.respondWith((async () => {
    // 联网时先向服务器验证版本；目录和带查询参数的请求共用预缓存键。
    const response = await fetch(event.request, { cache: 'no-cache' }).catch(() => null);
    const cache = await caches.open(cacheName).catch(() => null);
    if (!response?.ok) {
      return (await cache?.match(url.href).catch(() => null)) || response || Response.error();
    }
    if (cache && response.status === 200 && !response.redirected) {
      // 即使设备存储空间不足，也应交付刚取回的完整资源。
      await cache.put(url.href, response.clone()).catch(() => {});
    }
    return response;
  })());
});
