import test from 'node:test';
import assert from 'node:assert/strict';
import { findFlight, parseFlightNo, routeMismatch } from '../flights.js';
const p = s => { const r = parseFlightNo(s); return r && r.airline + r.no; };
test('편명 읽기', () => {
  assert.equal(p('KE723'), 'KE723'); assert.equal(p('대한항공 ke 0723'), 'KE723'); assert.equal(p('제주항공7C1302'), '7C1302'); assert.equal(p('oz-112'), 'OZ112');
  assert.equal(p('대한항공'), null); assert.equal(p('2027'), null); assert.equal(p(''), null);
});
test('노선 찾기: 목록 공항, 목록에 없는 공항, 다시 찾기, 기록 없음, 장애', async () => {
  const route = (o, d) => ({ response: { flightroute: { airline: { name: 'X Air' }, origin: o, destination: d } } });
  const icn = { iata_code: 'ICN' }, odd = { iata_code: 'QQQ', municipality: 'Nowhere', latitude: 1, longitude: 2 };
  const calls = [];
  globalThis.fetch = async u => { const c = u.split('/').pop(); calls.push(c);
    if (c === 'ZZ1') return { ok: false, status: 500 };
    return ['KE1', 'ASV711'].includes(c) ? { ok: true, status: 200, json: async () => route(icn, odd) } : { ok: false, status: 404 }; };
  const f = await findFlight({ airline: 'KE', no: '1' });
  assert.equal(f.name, '대한항공 KE1'); assert.equal(f.from.name, '인천'); assert.deepEqual(f.to, { name: 'Nowhere', code: 'QQQ', lat: 1, lng: 2 });
  assert.equal((await findFlight({ airline: 'RS', no: '711' })).name, '에어서울 RS711'); assert.deepEqual(calls.slice(-2), ['RS711', 'ASV711']);
  assert.equal(await findFlight({ airline: 'KE', no: '9' }), null);
  await assert.rejects(findFlight({ airline: 'ZZ', no: '1' }));
});
test('여행지와 다른 노선 잡아내기', () => {
  const A = { ICN: { name: '인천', code: 'ICN', lat: 37.4691, lng: 126.451 }, KIX: { name: '오사카 간사이', code: 'KIX', lat: 34.4273, lng: 135.244 }, NGO: { name: '나고야', code: 'NGO', lat: 34.8584, lng: 136.80499 } };
  const go = (a, b, meta) => { const r = routeMismatch({ from: A[a], to: A[b] }, meta); return r && r.from.code + '-' + r.to.code; };
  const ngo = { city: '나고야', title: '우리 여행', lat: 35.18, lng: 136.9 };
  assert.equal(go('ICN', 'KIX', ngo), 'ICN-NGO'); assert.equal(go('KIX', 'ICN', ngo), 'NGO-ICN'); assert.equal(go('ICN', 'NGO', ngo), null);
  assert.equal(go('ICN', 'KIX', { city: '', title: '나고야 먹방' }), 'ICN-NGO'); // 여행지를 비워두고 제목에만 적은 경우
  assert.equal(go('ICN', 'KIX', { city: 'Nagoya', title: 'x', lat: 35.18, lng: 136.9 }), 'ICN-NGO');
  assert.equal(go('ICN', 'KIX', { city: '교토', title: 'x', lat: 35.01, lng: 135.77 }), null);
  assert.equal(go('ICN', 'KIX', { city: '오사카', title: 'x' }), null);
  assert.equal(go('ICN', 'KIX', { city: '', title: '우리 여행' }), null);
});
test('직접 확인한 편명은 시간까지', async () => {
  const go = await findFlight(parseFlightNo('LJ0289')), back = await findFlight(parseFlightNo('lj 290'));
  assert.deepEqual([go.from.code, go.to.code, go.depTime, go.arrTime], ['ICN', 'NGO', '07:30', '09:30']);
  assert.deepEqual([back.from.code, back.to.code, back.depTime, back.arrTime], ['NGO', 'ICN', '10:40', '12:45']);
});
