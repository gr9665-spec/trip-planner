import test from 'node:test';
import assert from 'node:assert/strict';
import { realName, tidyNames } from '../logic.js';
const mates = { a: { name: '밍팅이', was: ['밍팅'] }, b: { name: '희경' } };
test('합친 이름은 지금 이름으로', () => {
  assert.equal(realName(mates, '밍팅'), '밍팅이'); assert.equal(realName(mates, '밍팅이'), '밍팅이');
  assert.equal(realName(mates, '지민'), '지민'); assert.equal(realName(null, '밍팅'), '밍팅'); assert.equal(realName(mates, null), null);
  assert.equal(realName({ ...mates, c: { name: '밍팅' } }, '밍팅'), '밍팅');
  const t = tidyNames({ mates, items: { x: { by: '밍팅' } }, diary: { y: { by: '희경', hearts: { u: '밍팅' } } }, online: { v: '밍팅' } });
  assert.deepEqual([t.items.x.by, t.diary.y.by, t.diary.y.hearts.u, t.online.v], ['밍팅이', '희경', '밍팅이', '밍팅이']);
});
