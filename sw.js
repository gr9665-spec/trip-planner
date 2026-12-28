// 인터넷이 끊겨도 사이트가 열리도록, 받은 파일을 보관한다. 연결돼 있으면 항상 새 파일을 쓴다.
const NAME = 'trip-v26';
const FILES = ['./', 'app.js', 'logic.js', 'store.js', 'places.js', 'airports.js', 'flights.js', 'photos.js', 'weather.js', 'money.js', 'extras.js', 'romaji.js', 'config.js', 'style.css', 'icon.svg', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'lib/fonts/LINESeedKR-Rg.woff2', 'lib/fonts/LINESeedKR-Bd.woff2', 'lib/fonts/NanumPen.woff2', 'lib/leaflet.js', 'lib/leaflet.css', 'lib/maplibre-gl.js', 'lib/maplibre-gl.css', 'lib/leaflet-maplibre-gl.js', 'map-style.json', 'lib/Sortable.min.js', 'lib/firebase-app.js', 'lib/firebase-database.js', 'lib/firebase-auth.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('trip-v') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// 연결돼 있으면 새 파일을, 끊겼거나 4초 넘게 답이 없으면(산길, 지하철) 보관해 둔 파일을 쓴다
let slowUntil = 0;
async function answer(req) {
  const kept = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await caches.match('./') : undefined);
  if (kept && (req.url.includes('/lib/') || Date.now() < slowUntil)) return kept;
  const net = fetch(req, { cache: 'no-cache' });
  if (!kept) return net;
  const r = await Promise.race([net, new Promise(ok => setTimeout(ok, 4000))]).catch(() => null);
  if (r) return r;
  net.catch(() => {});
  slowUntil = Date.now() + 20000; // 나머지 파일도 하나하나 기다리지 않게
  return kept;
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(answer(e.request));
});
