import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const trip = () => ({
  meta: { start: '2027-03-01', end: '2027-03-04' },
  items: {
    a: { day: '2027-03-01', order: 1, lat: 34.6687, lng: 135.5013 },
    b: { day: '2027-03-01', order: 2, lat: 34.7055, lng: 135.4903 },
    c: { day: '2027-03-02', order: 1, lat: 34.6873, lng: 135.5262 },
  },
  bookings: {
    go: { type: 'flight', depDate: '2027-03-01', depTime: '08:00', arrDate: '2027-03-01', arrTime: '09:50', from: { lat: 37.46, lng: 126.44 }, to: { lat: 34.43, lng: 135.24 } },
    back: { type: 'flight', depDate: '2027-03-04', depTime: '18:00', arrDate: '2027-03-04', arrTime: '20:00', from: { lat: 34.43, lng: 135.24 }, to: { lat: 37.46, lng: 126.44 } },
    h: { type: 'stay', inDate: '2027-03-01', inTime: '15:00', outDate: '2027-03-04', outTime: '11:00', lat: 34.67, lng: 135.5 },
  },
});
const kinds = (t, d) => L.composeDay(t, d).map(r => (r.kind === 'place' ? r.id : r.kind));

test('예약이 날짜별로 알맞은 자리에 들어간다', () => {
  const t = trip();
  assert.deepEqual(kinds(t, '2027-03-01'), ['dep', 'arr', 'a', 'b', 'in']);
  assert.deepEqual(kinds(t, '2027-03-02'), ['base', 'c']);
  assert.deepEqual(kinds(t, '2027-03-04'), ['out', 'dep', 'arr']);
});

test('시간 있는 장소와 예약이 시간 순서로 섞인다', () => {
  const t = trip();
  t.items.a.time = '12:00'; t.items.b.time = '17:00';
  assert.deepEqual(kinds(t, '2027-03-01'), ['dep', 'arr', 'a', 'in', 'b']);
});

const applyPatch = (t, p) => {
  for (const [k, v] of Object.entries(p)) {
    const ks = k.split('/'); let o = t;
    for (const x of ks.slice(0, -1)) o = o[x] ??= {};
    o[ks.at(-1)] = v;
  }
};

test('어느 줄을 어디로 끌어도 놓은 자리에 그대로 남는다', () => {
  for (let from = 0; from < 5; from++) for (let to = 0; to < 5; to++) {
    const t = trip(), d = '2027-03-01', rows = L.composeDay(t, d);
    const want = rows.map(r => r.key); want.splice(to, 0, want.splice(from, 1)[0]);
    applyPatch(t, L.moveRow(rows, d, rows[from].key, to));
    assert.deepEqual(L.composeDay(t, d).map(r => r.key), want, `${from}->${to}`);
  }
});

test('같은 자리에 수없이 끼워 넣어도 순서가 깨지지 않는다', () => {
  const t = { meta: { start: '2027-03-01', end: '2027-03-01' }, items: {}, bookings: {} };
  for (let i = 0; i < 4; i++) t.items['x' + i] = { day: '2027-03-01', order: i };
  for (let n = 0; n < 200; n++) {
    const rows = L.composeDay(t, '2027-03-01');
    const want = rows.map(r => r.key); want.splice(1, 0, want.splice(3, 1)[0]);
    applyPatch(t, L.moveRow(rows, '2027-03-01', rows[3].key, 1));
    assert.deepEqual(L.composeDay(t, '2027-03-01').map(r => r.key), want);
  }
});

test('거리순 정렬은 돌아가는 길을 줄이고 고정 줄은 두고 간다', () => {
  const p = (id, lng, time = '') => ({ key: id, src: 'item', id, time, lat: 35, lng });
  assert.deepEqual(L.sortByDistance([p('a', 1), p('d', 4), p('b', 2), p('c', 3)]).map(r => r.key), ['a', 'b', 'c', 'd']);
  assert.deepEqual(L.sortByDistance([p('a', 1), p('d', 4), p('T', 5, '12:00'), p('f', 9), p('e', 6)]).map(r => r.key), ['a', 'd', 'T', 'e', 'f']);
});

test('시간순 정렬', () => {
  const r = (key, time) => ({ key, time });
  assert.deepEqual(L.sortByTime([r('b', '12:00'), r('b2', ''), r('a', '09:00')]).map(x => x.key), ['a', 'b', 'b2']);
});

test('비행 구간은 동선에서 끊긴다', () => {
  const rows = L.composeDay(trip(), '2027-03-01');
  assert.equal(L.segments(rows).length, 2);
  assert.deepEqual(L.mainSegment(rows).map(r => r.kind), ['arr', 'place', 'place', 'in']);
});

test('구글맵 주소와 좌표를 읽는다', () => {
  assert.deepEqual(L.parsePasted('34.668700, 135.501300'), { lat: 34.6687, lng: 135.5013 });
  const u = L.parsePasted('https://www.google.com/maps/place/%EB%8F%84%EC%BF%84%ED%83%80%EC%9B%8C/@35.6,139.7,17z/data=!3m1!8m2!3d35.6585805!4d139.7454329');
  assert.equal(u.lat, 35.6585805); assert.equal(u.name, '도쿄타워');
  const s = L.parsePasted('이치란 라멘\nhttps://maps.app.goo.gl/AbCd123');
  assert.equal(s.lat, undefined); assert.equal(s.name, '이치란 라멘');
  assert.equal(L.parsePasted('도쿄타워'), null);
  assert.equal(L.parsePasted('https://evil.com/maps/@35.1234,139.1234'), null);
  assert.equal(L.isGoogleMapUrl('https://www.google.com.evil.com/maps'), false);
  assert.equal(L.isGoogleMapUrl('javascript:alert(1)'), false);
});

test('구글맵 동선은 11곳씩 이어진다', () => {
  const pts = Array.from({ length: 13 }, (_, i) => ({ lat: 35 + i / 100, lng: 135 }));
  const u = L.gmapRoutes(pts);
  assert.equal(u.length, 2);
  assert.equal(new URL(u[0]).searchParams.get('waypoints').split('|').length, 9);
  assert.equal(new URL(u[0]).searchParams.get('destination'), new URL(u[1]).searchParams.get('origin'));
});
