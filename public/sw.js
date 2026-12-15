'use strict';
/* Service worker CRM «ЛучСтрой Групп»: только пуш-уведомления.
   Кэшированием страниц не занимаемся — CRM всегда показывает свежие данные. */
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'Луч CRM';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icon.png',
    badge: '/icon.png',
    tag: data.tag || 'luch-crm',
    renotify: true,
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const win of wins) {
      if ('navigate' in win) { try { await win.navigate(url); } catch {} }
      if ('focus' in win) return win.focus();
    }
    return self.clients.openWindow(url);
  })());
});

/* Браузер сменил подписку (редко): переподписываемся тем же ключом и
   отправляем новую подписку на сервер, чтобы пуши не потерялись. */
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    try {
      let key = event.oldSubscription && event.oldSubscription.options
        ? event.oldSubscription.options.applicationServerKey : null;
      if (!key) {
        const r = await fetch('/api/push/public-key');
        const { public_key } = await r.json();
        const pad = '='.repeat((4 - public_key.length % 4) % 4);
        const raw = atob((public_key + pad).replace(/-/g, '+').replace(/_/g, '/'));
        key = Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
      }
      const sub = await self.registration.pushManager.subscribe(
        { userVisibleOnly: true, applicationServerKey: key });
      await fetch('/api/push/subscribe', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
    } catch (e) { /* пользователь включит уведомления вручную кнопкой в CRM */ }
  })());
});
