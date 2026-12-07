self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data ? event.data.text() : '' }
  }
  const data = payload.data || {}
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Kalendarz', {
      body: payload.body || '',
      icon: '/icons/192',
      badge: '/icons/192',
      tag: data.eventId ? `${data.type}-${data.eventId}` : data.type,
      data,
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const date = event.notification.data && event.notification.data.date
  const target = new URL(date ? `/?date=${encodeURIComponent(date)}` : '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const existing = windows.find((w) => new URL(w.url).origin === self.location.origin)
      if (existing) {
        existing.navigate(target).catch(() => {})
        return existing.focus()
      }
      return self.clients.openWindow(target)
    }),
  )
})
