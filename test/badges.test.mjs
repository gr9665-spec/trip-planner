import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { closedOn, placeBadges } from '../logic.js';
import { summary, totalIn, transfers, withRate } from '../money.js';

// 2027-01-25 는 월요일, 2027-01-24 는 일요일
test('쉬는 요일과 날짜가 겹치면 경고', () => {
  assert.ok(closedOn({ closed: '1' }, '2027-01-25'));
  assert.ok(closedOn({ closed: '0' }, '2027-01-24'));
  assert.ok(!closedOn({ closed: '1' }, '2027-01-24'));
  assert.ok(!closedOn({ closed: '1' }, ''));
  assert.deepEqual(placeBadges({ closed: '1' }, '2027-01-25').map(b => [b.kind, b.text]), [['bad', '월요일 휴무']]);
  assert.deepEqual(placeBadges({ closed: '012' }, '2027-01-25').map(b => b.text), ['월요일 휴무', '월·화·일 휴무']);
  assert.deepEqual(placeBadges({ closed: '2', tag: 'book', due: '2027-01-05' }, '').map(b => b.text), ['화 휴무', '예약필수 · 1/5까지']);
});
test('예전에 넣은 장소에는 배지가 없다', () => {
  assert.deepEqual(placeBadges({ name: '예전 장소', day: '2027-01-25', memo: '1' }, '2027-01-25'), []);
  assert.deepEqual(placeBadges({ tag: '모르는 값' }, ''), []);
});

test('기준 환율은 계산에만 쓰고 저장된 환율은 그대로', () => {
  const c = { amount: 1000, cur: 'JPY', rate: 8.5, payer: 'a', who: { a: true } };
  assert.equal(withRate(c, { JPY: 9.2 }).rate, 9.2); assert.equal(c.rate, 8.5);
  assert.equal(withRate(c, undefined), c);
  assert.equal(totalIn([c, { amount: 9200, cur: 'KRW' }], 'JPY', 9.2), 2000);
  assert.equal(summary([c], [], { a: {}, b: {} }).paid.a, 8500);
});

const cheapest = n => { // 모든 순서를 다 해보는 느린 정답
  const ids = Object.keys(n).filter(k => n[k]);
  if (!ids.length) return 0;
  const a = ids[0]; let best = 99;
  for (const b of ids.slice(1)) if (n[a] * n[b] < 0) best = Math.min(best, 1 + cheapest({ ...n, [a]: 0, [b]: n[b] + n[a] }));
  return best;
};
test('송금 횟수가 정말 최소이고, 다 보내면 0원', () => {
  let seed = 7; const rnd = k => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
  for (let t = 0; t < 300; t++) {
    const b = {}; let s = 0;
    for (let i = 0; i < 2 + rnd(4); i++) { b['p' + i] = rnd(9) - 4; s += b['p' + i]; }
    b.z = -s;
    const got = transfers(b), left = { ...b };
    for (const p of got) { assert.ok(p.amount > 0); left[p.from] += p.amount; left[p.to] -= p.amount; }
    assert.ok(Object.values(left).every(x => x === 0), JSON.stringify(b));
    assert.equal(got.length, cheapest(b), JSON.stringify(b));
  }
});

test('오프라인용 파일 목록이 실제 파일과 맞는다', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const list = [...sw.match(/const FILES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  for (const f of list) if (f !== './') assert.ok(existsSync(new URL('../' + f, import.meta.url)), f);
  for (const js of list.filter(f => /^\w+\.js$/.test(f))) for (const m of readFileSync(new URL('../' + js, import.meta.url), 'utf8').matchAll(/from '\.\/(\w+\.js)'/g)) assert.ok(list.includes(m[1]), m[1]);
});
