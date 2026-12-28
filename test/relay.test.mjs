import test from 'node:test';
import assert from 'node:assert/strict';
import { isGoogleMapUrl, isShortMapUrl, splitShared } from '../logic.js';
import { houseNo } from '../places.js';
import worker from '../relay/worker.js';
const q = t => 'https://maps.google.com/?q=' + encodeURIComponent(t) + '&ftid=0x1:0x2', p = t => 'https://www.google.com/maps/place/' + encodeURIComponent(t) + '/data=!4m2';
test('휴대폰 공유 링크를 이름과 주소로 나누기', () => {
  const a = splitShared(q('Sanco Inn Nagoya Fushimi, 1 Chome-7-7 Sakae, Naka Ward, Nagoya, Aichi 460-0008'));
  assert.equal(a.name, 'Sanco Inn Nagoya Fushimi'); assert.equal(a.zip, '460-0008'); assert.equal(houseNo(a.addr), '1丁目7-7');
  const b = splitShared(p('〒597-0104 Osaka, Kaizuka, Mizuma, 260 金胡麻木うどん'));
  assert.equal(b.name, '金胡麻木うどん'); assert.equal(houseNo(b.addr), '260');
  const c = splitShared(p('日本、〒600-8001 京都府京都市中京区紙屋町６７４−２ 京の焼肉処 弘 四条木屋町店'));
  assert.deepEqual([c.name, houseNo(c.addr)], ['京の焼肉処 弘 四条木屋町店', '674-2']);
  const d = splitShared(q('일본 〒450-0002 Aichi, Nagoya, Nakamura Ward, Meieki, 4 Chome−15−2 2F 어떤 가게'));
  assert.deepEqual([d.name, houseNo(d.addr)], ['어떤 가게', '4丁目15-2']);
  assert.equal(splitShared(q('35.1,136.9')), null);
});
test('구글맵 주소 가리기', () => {
  assert.ok(isGoogleMapUrl('https://www.google.com.tw/maps/place/a')); assert.ok(!isGoogleMapUrl('https://www.google.com.evil.io/maps'));
  assert.ok(isShortMapUrl('https://maps.app.goo.gl/abc')); assert.ok(!isShortMapUrl('https://maps.app.goo.gl.evil.io/abc'));
});
test('중계 서버는 우리 사이트의 구글맵 짧은 링크만 연다', async t => {
  const ask = (u, origin = 'https://gr9665-spec.github.io') => worker.fetch(new Request('https://r.test/?u=' + encodeURIComponent(u), { headers: { Origin: origin } }));
  let to = 'https://www.google.com/maps/place/x', opened = 0;
  t.mock.method(globalThis, 'fetch', async () => { opened++; return new Response(null, { status: 302, headers: { Location: to } }); });
  for (const u of ['https://evil.io/abcdefgh', 'http://maps.app.goo.gl/abcdefgh', 'https://maps.app.goo.gl/', 'https://goo.gl/abcdef', 'x', 'https://maps.app.goo.gl@evil.io/abcdefgh']) assert.equal((await ask(u)).status, 400);
  assert.equal((await ask('https://maps.app.goo.gl/abcdefgh', 'https://evil.io')).status, 403);
  assert.equal(opened, 0);
  const ok = await ask('https://maps.app.goo.gl/abcdefgh?g_st=ic');
  assert.deepEqual([ok.status, (await ok.json()).url, ok.headers.get('Access-Control-Allow-Origin')], [200, to, 'https://gr9665-spec.github.io']);
  for (to of ['https://www.google.com.tw/maps/a', 'https://maps.google.com?q=a', 'https://www.google.de/maps']) assert.equal((await ask('https://maps.app.goo.gl/abcdefgh')).status, 200);
  for (to of ['https://evil.io/', 'https://google.evil.io/', 'http://127.0.0.1/']) assert.equal((await ask('https://maps.app.goo.gl/abcdefgh')).status, 404);
});
