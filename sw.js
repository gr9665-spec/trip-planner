// 인터넷이 끊겨도 사이트가 열리도록, 받은 파일을 보관한다. 연결돼 있으면 항상 새 파일을 쓴다.
const NAME = 'trip-v15';
const FILES = ['./', 'app.js', 'logic.js', 'store.js', 'places.js', 'airports.js', 'flights.js', 'photos.js', 'weather.js', 'money.js', 'extras.js', 'romaji.js', 'config.js', 'style.css', 'icon.svg',
  'lib/fonts/LINESeedKR-Rg.woff2', 'lib/fonts/LINESeedKR-Bd.woff2', 'lib/fonts/NanumPen.woff2', 'lib/leaflet.js', 'lib/leaflet.css', 'lib/maplibre-gl.js', 'lib/maplibre-gl.css', 'lib/leaflet-maplibre-gl.js', 'map-style.json', 'lib/Sortable.min.js', 'lib/firebase-app.js', 'lib/firebase-database.js', 'lib/firebase-auth.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('trip-v') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // 브라우저가 잠시 보관한 옛 파일 대신 서버에 새 파일이 있는지 매번 묻는다. 잘 안 바뀌는 lib 은 그대로
  e.respondWith(fetch(e.request, e.request.url.includes('/lib/') ? {} : { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(NAME).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./'))));
});
