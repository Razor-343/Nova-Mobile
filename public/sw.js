// Offline support. The app shell is precached at install; later requests are network first with a cache fallback.
// Bump VERSION on any change to this file's behaviour; old caches are deleted on activate.
const VERSION = 'v2';
const CACHE = 'driftline-' + VERSION;
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg'];

// Vite emits hashed JS/CSS that the HTML references; precache those too so the first offline launch works.
async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  const html = await (await cache.match('./')).text();
  const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map(m => m[1]);
  await cache.addAll(assets);
}

self.addEventListener('install', e => { e.waitUntil(precache().then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('driftline-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => {
      // Only successful, complete responses are cached; errors, redirects and partial (206) responses never are.
      if (r.ok && r.status === 200 && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => { }); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || (e.request.mode === 'navigate' ? caches.match('./') : undefined)).then(hit => hit || Response.error()))
  );
});
