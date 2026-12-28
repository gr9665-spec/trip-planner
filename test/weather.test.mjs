import test from 'node:test';
import assert from 'node:assert/strict';
import { dayCode, lastYear, readForecast, sky, skyIcon, weatherFor, weatherSpot } from '../weather.js';
const H = (from, ...cp) => cp.map(([code, pop], i) => ({ hour: from + i, code, pop }));
test('하루 대표 날씨', () => {
  assert.equal(dayCode(H(8, [1, 5], [1, 5], [2, 5], [51, 8]), 51), 1);        // 확률 낮은 이슬비는 무시
  assert.equal(dayCode(H(8, [3, 60], [3, 60], [61, 80], [63, 90]), 63), 63);  // 진짜 비
  assert.equal(dayCode([...H(0, [81, 100], [53, 94]), ...H(8, [0, 5], [0, 5])], 81), 0); // 새벽 비
  assert.equal(dayCode([], 3), 3);
  for (const c of [0, 1, 2, 3, 45, 51, 61, 65, 66, 71, 80, 82, 85, 95, 99]) for (const n of [true, false]) assert.ok(skyIcon(sky(c, n)[0]), c);
});
test('그날 있을 곳 찾기', () => {
  const meta = { title: '나고야 여행', start: '2027-01-01', end: '2027-01-02' };
  const fly = { type: 'flight', depDate: '2027-01-01', arrDate: '2027-01-01', from: { name: '인천', lat: 37.4, lng: 126.4 }, to: { name: '나고야', lat: 34.8, lng: 136.8 } };
  assert.equal(weatherSpot({ meta: { ...meta, title: '우리 여행' }, bookings: { f: fly } }, '2027-01-01').name, '나고야');
  assert.equal(weatherSpot({ meta }, '2027-01-01').name, '나고야');
  assert.equal(weatherSpot({ meta: { ...meta, title: '우리' } }, '2027-01-01'), null);
  assert.equal(weatherSpot({ meta, items: { a: { name: 'x', day: '2027-01-01', lat: 35, lng: 135 } } }, '2027-01-01').lat, 35);
});
test('먼 날짜는 작년 기록, 예보에 없는 날은 빈값', async () => {
  assert.equal(lastYear('2028-02-29'), '2027-02-28');
  const urls = [];
  globalThis.fetch = async u => { urls.push(u); return { ok: true, json: async () => ({ daily: { time: ['2026-03-01'], temperature_2m_max: [17.5], temperature_2m_min: [5.4], precipitation_sum: [0] } }) }; };
  assert.deepEqual(await weatherFor({ lat: 35.17, lng: 136.9 }, '2027-03-01', '2026-12-28'), { past: '2026-03-01', max: 18, min: 5, sum: 0 });
  assert.ok(urls[0].includes('archive') && urls[0].includes('latitude=35.2'));
  assert.equal(readForecast({ daily: { time: [] }, hourly: { time: [] } }, '2027-01-01'), null);
});
