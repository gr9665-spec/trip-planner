import test from 'node:test';
import assert from 'node:assert/strict';
import { composeDay, duration, moveArrival } from '../logic.js';
const meta = { start: '2027-01-01', end: '2027-01-04' };
const b = o => ({ type: 'move', mode: 'train', from: { name: '나고야역', lat: 35.17, lng: 136.88 }, to: { name: '다카야마역', lat: 36.14, lng: 137.25 }, depDate: '2027-01-02', ...o });
const keys = (trip, d) => composeDay({ meta, ...trip }, d).map(r => r.key);
test('걸리는 시간과 야간버스', () => {
  assert.equal(duration('08:45', '11:16'), '2시간 31분'); assert.equal(duration('23:00', '06:00'), '7시간'); assert.equal(duration('10:00', '10:40'), '40분'); assert.equal(duration('', '10:00'), '');
  assert.equal(moveArrival(b({ depTime: '23:00', arrTime: '06:00' })), '2027-01-03'); assert.equal(moveArrival({}), '');
});
test('기차가 시간 자리에 들어가고, 후보는 일정에 안 보인다', () => {
  const items = { a: { name: 'a', day: '2027-01-02', time: '07:00', order: 0 }, z: { name: 'z', day: '2027-01-02', time: '13:00', order: 1 } };
  assert.deepEqual(keys({ items, bookings: { m: b({ depTime: '08:45', arrTime: '11:16' }) } }, '2027-01-02'), ['p:a', 'b:m:dep', 'b:m:arr', 'p:z']);
  assert.deepEqual(keys({ items, bookings: { m: b({ depTime: '08:45' }) } }, '2027-01-02'), ['p:a', 'b:m:dep', 'b:m:arr', 'p:z']);
  assert.deepEqual(keys({ bookings: { m: b({}) } }, '2027-01-02'), ['b:m:dep', 'b:m:arr']);
  for (const d of ['2027-01-01', '2027-01-02', '']) assert.deepEqual(keys({ bookings: { m: b({ depDate: undefined }) } }, d), []);
  assert.deepEqual(keys({ bookings: { m: b({ depTime: '23:00', arrTime: '06:00' }) } }, '2027-01-03'), ['b:m:arr']);
});
test('위키 결과는 이름이 맞고 위치가 있는 것만', async () => {
  const { wikiHits } = await import('../places.js');
  const c = [{ lat: 36.1, lon: 137.2 }];
  const got = wikiHits({ 1: { index: 2, title: '구구노역', coordinates: c }, 2: { index: 1, title: '다카야마역', coordinates: c }, 3: { index: 3, title: '다카야마' } }, '다카야마역');
  assert.deepEqual(got.map(p => [p.name, p.exact]), [['다카야마역', true]]);
});
test('호텔 이름과 일본 주소 알아보기', async () => {
  const { blockNo, hotelBrand } = await import('../places.js');
  assert.equal(hotelBrand('호텔앤룸스 사카에')[1], 'androoms'); assert.equal(hotelBrand('앤룸스')[1], 'androoms'); assert.equal(hotelBrand('나고야성'), undefined);
  assert.equal(blockNo('3-6-8, Marunouchi'), '3-6-8'); assert.equal(blockNo('丸の内３－６－８'), '3-6-8'); assert.equal(blockNo('나고야역'), ''); assert.equal(blockNo('052-959-3211'), '');
});
test('번역해서 찾은 결과 고르기', async () => {
  const { localHits, localLang } = await import('../places.js');
  const near = { lat: 35.17, lng: 136.9 }, p = (name, kind, lat = 35.8) => ({ name, kind, addr: '下呂市', lat, lng: 137.2 });
  const got = localHits([p('新穂高ロープウェイ', 'bus_stop'), p('新穂高ロープウェイ', 'cable_car'), p('夜番', 'pub'), p('新穂高ロープウェイ', 'cable_car', 43)], '新穂高ロープウェイ', '신호타카 로프웨이', near);
  assert.deepEqual(got.map(x => [x.name, x.kind, x.exact]), [['신호타카 로프웨이', 'cable_car', true], ["신호타카 로프웨이", "bus_stop", true]]);
  assert.deepEqual([localLang(near), localLang(null), localLang({ lat: 37.5, lng: 127 }), localLang({ lat: 33.59, lng: 130.4 }), localLang({ lat: 16, lng: 108.2 })], ['ja', 'ja', '', 'ja', 'en']);
});
test('붙여넣은 구글맵 주소 알아보기', async () => {
  const { pastedAddress } = await import('../places.js');
  assert.equal(pastedAddress('일본 〒450-0002 아이치현 나고야시 나카무라구 메이에키 4초메 15−2'), '아이치현 나고야시 나카무라구 메이에키 4초메 15-2');
  assert.ok(pastedAddress('4 Chome-15-2 Meieki, Nakamura Ward, Nagoya, Aichi 450-0002 일본'));
  for (const q of ['오아시스21', '시라카와고', '3-6-8, Marunouchi', 'Sanryo 柳橋 さんりょう', '나고야 TV타워']) assert.equal(pastedAddress(q), '');
});
