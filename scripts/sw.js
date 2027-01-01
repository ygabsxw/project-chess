self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name)
      await cache.addAll(files)
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('project-chess-offline-') && key !== name) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || request.method !== 'GET') return
  if (files.includes(url.pathname))
    event.respondWith(
      caches.open(name).then(async (cache) => (await cache.match(url.pathname)) || fetch(request)),
    )
  else if (request.mode === 'navigate' && url.pathname === '/')
    event.respondWith(
      fetch(request).catch(async () => (await caches.open(name)).match('/offline/index.html')),
    )
})
