// Offline-Cache für die App-Hülle. Bei jeder Änderung VERSION hier und ?v= in index.html erhöhen.
const VERSION = 'kt-7';
const FILES = ['./', 'index.html', 'app.js?v=7', 'foods.js?v=7', 'config.js?v=7', 'supabase.js?v=7', 'zxing-browser.min.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return; // APIs immer live
  // Netzwerk zuerst und am HTTP-Cache vorbei, damit Updates sofort ankommen; offline aus dem Cache
  const req = e.request.mode === 'navigate' ? e.request.url : e.request;
  e.respondWith(fetch(req, {cache: 'no-cache'}).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match(e.request, {ignoreSearch: true})).then(r => r || caches.match('index.html'))));
});
