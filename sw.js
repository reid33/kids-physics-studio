// 只处理本实验台的离线资源，允许部署在静态站点的任意子目录。
try { importScripts('./shared/catalog.js'); } catch { /* 目录缺失时仍可缓存首页。 */ }
const prefix = `little-physics:${self.registration.scope}:`;
const cacheName = prefix + 'v10';
const modules = self.LabCatalog?.modules || [['index.html', 'home.css', 'manifest.webmanifest']];
const groups = modules.map(files => files.map(file => new URL(file, self.registration.scope).href));
const assets = new Set(groups.flat());

// 同版本整组继承：仅当某一旧缓存包含该课程全部文件时才整体迁移，绝不跨版本混拼 HTML 与 JS。
async function inheritWholeGroup(cache, urls, previous) {
  for (const name of previous) {
    const oldCache = await caches.open(name).catch(() => null);
    if (!oldCache) continue;
    const responses = await Promise.all(urls.map(url => oldCache.match(url).catch(() => null)));
    if (responses.every(res => res?.ok)) {
      await Promise.all(urls.map((url, i) => cache.put(url, responses[i])));
      return true;
    }
  }
  return false;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const previous = (await caches.keys()).filter(name => name.startsWith(prefix) && name !== cacheName).reverse();
    const coreCount = Math.min(groups.length, 2); // 0: 首页，1: shared 公共模块

    // 首页与 shared 公共底座必须整组原子拉取成功；否则中止安装、保留完好的旧版本缓存。
    for (let i = 0; i < coreCount; i++) {
      await cache.addAll(groups[i].map(url => new Request(url, { cache: 'reload' })));
    }

    // 独立课程按整课原子缓存：新版全齐则写入新版；断网时只允许整课同版本继承，不留残缺入口。
    for (let i = coreCount; i < groups.length; i++) {
      const urls = groups[i];
      const requests = urls.map(url => new Request(url, { cache: 'reload' }));
      try {
        await cache.addAll(requests);
      } catch {
        await inheritWholeGroup(cache, urls, previous);
      }
    }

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
    if (response?.ok) {
      const cache = await caches.open(cacheName);
      event.waitUntil(cache.put(url.href, response.clone()));
      return response;
    }
    const cache = await caches.open(cacheName);
    return (await cache.match(url.href)) || response || new Response('离线缓存暂不可用', { status: 503 });
  })());
});
