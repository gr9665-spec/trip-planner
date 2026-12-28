import test from 'node:test';
import assert from 'node:assert/strict';
import { findFlight, parseFlightNo } from '../flights.js';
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
