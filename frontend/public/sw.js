// Service worker minimal : rend l'appli installable et la lance même hors ligne (coquille de l'appli seulement).
// Il ne met JAMAIS en cache l'API ni les WebSockets : les messages viennent toujours du serveur.
const CACHE = 'koroba-shell-v2'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add('/')).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return

  // Pages : le réseau d'abord (toujours la dernière version), la copie en cache si hors ligne
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((res) => {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put('/', copy))
        return res
      }).catch(() => caches.match('/'))
    )
    return
  }

  // Fichiers générés par le build (nom contenant un hash, donc immuables) et icônes : cache d'abord
  if (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)) }
        return res
      }))
    )
  }
})

// --- Notifications push ---
// Chaque push DOIT afficher une notification (sinon iOS finit par couper les notifications de l'appli).
// Le serveur n'envoie rien quand l'appli est visible.
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { /* texte brut */ }
  const title = data.title || 'Koroba-Chat'
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    // Une seule notification par conversation : les suivantes la remplacent au lieu de s'empiler
    tag: data.conversationId ? 'conv-' + data.conversationId : 'koroba',
    renotify: true,
    data: { conversationId: data.conversationId || null }
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const id = event.notification.data && event.notification.data.conversationId
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (windows.length > 0) {
      const w = windows.find((c) => c.visibilityState === 'visible') || windows[0]
      await w.focus()
      if (id) w.postMessage({ type: 'open-conversation', conversationId: id })
      return
    }
    await self.clients.openWindow(id ? '/?c=' + id : '/')
  })())
})
