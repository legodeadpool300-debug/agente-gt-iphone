/* Deja la app en el teléfono para abrirla sin internet. La música vive aparte, en la base de datos de la app. */
const V = 'gt-5cfacc492e', A = ['./', 'estilo.css', 'app.js', 'orden.js', 'sets.js', 'zip.js', 'nombres.js', 'dsp.js', 'analiza.js', 'datos.json', 'unbounded.woff2', 'manifest.webmanifest', 'icono-180.png', 'icono-512.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(V).then((c) => c.addAll(A.map((u) => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('gt-') && x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; e.respondWith(caches.open(V).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request))); });
