// HELLFIRE Mobile service worker: everything the app needs is stored on first visit,
// after which the app loads and plays with no network at all.
const VERSION = 'hellfire-mobile-1.2.1';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'js/chess.js', 'js/selector.js', 'js/engines.js', 'js/app.js',
  'engine/wasi.js', 'engine/wasi-worker.js', 'engine/personalities.json',
  'engine/patricia.wasm', 'engine/scout.wasm', 'engine/rodent.wasm', 'engine/kama2.txt', 'engine/books/rodent.bin', 'engine/books/guide.bin',
  'engine/stockfish-17.1-lite-single-03e3232.js', 'engine/stockfish-17.1-lite-single-03e3232.wasm',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];
async function tell(msg) { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg); }
async function complete() { const c = await caches.open(VERSION); const keys = await c.keys(); return keys.length >= FILES.length; }
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    let done = 0;
    // one at a time: the engine files are large and phones drop parallel downloads
    for (const f of FILES) {
      const res = await fetch(f, { cache: 'reload' });
      if (!res.ok) throw new Error('failed to store ' + f);
      await cache.put(f, res);
      tell({ type: 'progress', pct: Math.round(100 * ++done / FILES.length) });
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k.startsWith('hellfire-mobile-')) await caches.delete(k);
    await self.clients.claim();
    tell({ type: 'cached' });
  })());
});
self.addEventListener('message', async e => {
  if (e.data && e.data.type === 'status' && await complete()) e.source.postMessage({ type: 'cached' });
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); }
    catch (err) { return (await cache.match('index.html')) || Response.error(); }
  })());
});
