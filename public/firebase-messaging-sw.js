importScripts('https://www.gstatic.com/firebasejs/10.7.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyAKISo5-X6oA87AmgAskrlmurOayuhJe4c",
  authDomain: "black-bull-studio-68c90.firebaseapp.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  projectId: "black-bull-studio-68c90",
  storageBucket: "black-bull-studio-68c90.firebasestorage.app",
  messagingSenderId: "888413296419",
  appId: "1:888413296419:web:f512d0f398448b5de69e96",
});

const messaging = firebase.messaging();


self.addEventListener('notificationclick', (event) => {
  const data = event.notification && event.notification.data;
  if (!data || !data.url || data.FCM_MSG) return;
  event.notification.close();
  event.waitUntil(clients.openWindow(data.url));
});


// ---- PWA caching (bbl-static) ----
const BBL_CACHE = 'bbl-static-v1';
const BBL_OFFLINE = '/offline';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(BBL_CACHE)
      .then((c) => c.add(new Request(BBL_OFFLINE, { cache: 'reload' })))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('bbl-static-') && k !== BBL_CACHE).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

const BBL_PAGES = 'bbl-pages';
const BBL_IMG = 'bbl-img-v1';
// Only app screens are kept on the phone. Wallet, terminal and API data never are.
const SAVE = /^\/($|community|profile|notifications|bookmarks|chat|explore|search|create-post|users\/|post\/)/;

async function savePage(url, res) {
  if (!res.ok || res.redirected) return;
  const copy = res.clone();
  const html = await res.clone().text();
  await (await caches.open(BBL_PAGES)).put(url.pathname, copy);
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\\ )]+/g) || [])];
  const store = await caches.open(BBL_CACHE);
  await Promise.all(assets.map(async (a) => {
    if (!(await store.match(a))) await store.add(a).catch(() => {});
  }));
}

self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'warm') return;
  event.waitUntil(Promise.all(event.data.paths.filter((p) => SAVE.test(p)).map((p) =>
    fetch(p).then((r) => savePage(new URL(p, self.location.origin), r)).catch(() => {})
  )));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Public post photos and avatars, so the saved feed still has pictures.
  if (url.origin !== self.location.origin) {
    if (req.destination === 'image' && url.pathname.startsWith('/storage/v1/object/public/')) {
      event.respondWith(caches.open(BBL_IMG).then(async (cache) => {
        const hit = await cache.match(req.url);
        if (hit) return hit;
        try {
          const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
          if (res.ok) {
            await cache.put(req.url, res.clone());
            const keys = await cache.keys();
            if (keys.length > 150) await cache.delete(keys[0]);
          }
          return res;
        } catch (e) {
          return fetch(req);
        }
      }));
    }
    return;
  }
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const saved = await caches.match(url.pathname, { cacheName: BBL_PAGES });
      const net = fetch(req).then((res) => {
        if (SAVE.test(url.pathname)) event.waitUntil(savePage(url, res.clone()).catch(() => {}));
        return res;
      });
      try {
        if (!saved) return await net;
        // Weak network: do not wait more than 3 seconds when we have a saved copy.
        return await Promise.race([net, new Promise((ok) => setTimeout(() => ok(saved), 3000))]);
      } catch (e) {
        return saved || (await caches.match(BBL_OFFLINE)) || Response.error();
      }
    })());
    return;
  }
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.open(BBL_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  if (
    req.destination === 'image' ||
    req.destination === 'font' ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/brand/')
  ) {
    event.respondWith(
      caches.open(BBL_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || net;
      })
    );
  }
});
