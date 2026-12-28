// 구글맵 짧은 링크가 가리키는 긴 주소만 알려주는 중계 서버. 다른 주소는 열지 않고, 아무것도 저장하지 않는다.
const SITES = ['https://gr9665-spec.github.io', 'http://127.0.0.1:8768', 'http://localhost:8768'];
const isShort = u => u.protocol === 'https:' && !u.port && !u.username &&
  ((u.hostname === 'maps.app.goo.gl' && /^\/[\w-]{6,40}$/.test(u.pathname)) || (u.hostname === 'goo.gl' && /^\/maps\/[\w-]{4,40}$/.test(u.pathname)));
const isMap = u => u.protocol === 'https:' && /^(www\.|maps\.)?google\.(com|co)?(\.?[a-z]{2})?$/.test(u.hostname);

export default {
  async fetch(req) {
    const site = req.headers.get('Origin');
    const reply = (status, body, cache) => new Response(JSON.stringify(body), {
      status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cache || 'no-store', Vary: 'Origin', ...(SITES.includes(site) && { 'Access-Control-Allow-Origin': site }) },
    });
    if (req.method !== 'GET') return reply(405, { error: 'method' });
    if (!SITES.includes(site)) return reply(403, { error: 'origin' });
    let u;
    try { u = new URL(new URL(req.url).searchParams.get('u')); } catch { return reply(400, { error: 'url' }); }
    if (!isShort(u)) return reply(400, { error: 'url' });
    try {
      for (let i = 0; i < 3; i++) {
        const r = await fetch(u.origin + u.pathname, { redirect: 'manual', signal: AbortSignal.timeout(6000) });
        const to = r.headers.get('Location');
        if (!to) return reply(404, { error: 'not found' });
        u = new URL(to, u);
        if (isMap(u)) return reply(200, { url: u.href }, 'private, max-age=86400');
        if (!isShort(u)) return reply(404, { error: 'not a map' });
      }
      return reply(404, { error: 'not found' });
    } catch { return reply(502, { error: 'google' }); }
  },
};
