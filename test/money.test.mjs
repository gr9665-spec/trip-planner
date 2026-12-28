import test from 'node:test';
import assert from 'node:assert/strict';
import { isOwn, krwOf, num, shares, summary, transfers } from '../money.js';
const m = { a: { name: 'A' }, b: { name: 'B' }, c: { name: 'C' } }, all = { a: true, b: true, c: true };
test('금액과 나누기', () => {
  assert.equal(num('1,200'), 1200); assert.ok(Number.isNaN(num('')));
  assert.equal(krwOf({ amount: 1000, cur: 'JPY', rate: 8.244 }), 8244);
  assert.equal(krwOf({ amount: 1000, cur: 'JPY' }), 0);
  assert.deepEqual(shares({ amount: 100, cur: 'KRW', payer: 'a', who: all }, m), { a: 34, b: 33, c: 33 });
  assert.ok(isOwn({ payer: 'a', who: { a: true } })); assert.ok(!isOwn({ payer: 'a', who: { b: true } }));
});
test('정산: 보낼 돈을 다 보내면 모두 0원', () => {
  const costs = [{ amount: 100, cur: 'KRW', cat: 'food', payer: 'a', who: all }, { amount: 3333, cur: 'JPY', rate: 8.2417, cat: 'fun', payer: 'b', who: all }, { amount: 5000, cur: 'KRW', cat: 'shop', payer: 'c', who: { c: true } }, { amount: 7001, cur: 'KRW', cat: 'x', payer: 'c', who: { a: true, b: true } }];
  const s = summary(costs, [], m);
  assert.equal(Object.values(s.balance).reduce((x, y) => x + y), 0);
  assert.equal(Object.values(s.share).reduce((x, y) => x + y), s.total);
  assert.equal(s.total - s.shared, 5000); assert.equal(s.cats.etc, 7001);
  const t = transfers(s.balance);
  assert.ok(t.length <= 2 && t.every(p => p.amount > 0));
  assert.deepEqual(summary(costs, t, m).balance, { a: 0, b: 0, c: 0 });
  assert.deepEqual(transfers({}), []);
});
