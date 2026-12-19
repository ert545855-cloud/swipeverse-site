// VEXORA hizmet çalışanı: yalnız uygulama kabuğunu (HTML, JS, CSS, simgeler) önbelleğe alır.
// API ve veri istekleri (Supabase) ASLA önbelleğe alınmaz; çıkış yapıldığında ya da cihaz paylaşıldığında veri sızmaz.
const CACHE = 'vexora-shell-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png']))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(() => caches.match('/'))); return; }
  if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/icons/') || u.pathname.startsWith('/brand/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; })));
  }
});
