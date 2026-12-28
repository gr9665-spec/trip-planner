// 가계부 계산. 금액은 모두 원화 정수로 바꿔서 더하므로 나누고 합쳐도 1원도 어긋나지 않는다.
export const CURRENCIES = {
  KRW: ['원', 1], JPY: ['엔', 100], USD: ['달러', 1], EUR: ['유로', 1], CNY: ['위안', 1], TWD: ['대만달러', 1], HKD: ['홍콩달러', 1],
  VND: ['동', 1000], THB: ['바트', 1], SGD: ['싱가포르달러', 1], PHP: ['페소', 1], GBP: ['파운드', 1], AUD: ['호주달러', 1],
};
export const CATS = {
  food: ['식비', '#f0526b'], move: ['교통', '#1d74ea'], stay: ['숙소', '#8257e6'], fun: ['관광', '#0a9488'], shop: ['쇼핑', '#d9660a'], etc: ['기타', '#5b6472'],
};
export const num = t => { const n = parseFloat(String(t ?? '').replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : NaN; };
export const fmt = (n, digits = 0) => n.toLocaleString('ko-KR', { maximumFractionDigits: digits });
export const won = n => fmt(Math.round(n)) + '원';
export const money = (n, cur) => fmt(n, 2) + (CURRENCIES[cur]?.[0] || ' ' + cur);
export const krwOf = c => { const n = Math.round(c.amount * (c.cur === 'KRW' ? 1 : c.rate)); return Number.isFinite(n) && n > 0 ? n : 0; };

// 한 지출을 누가 얼마씩 부담하는지. 나누어떨어지지 않는 1원은 앞사람부터 하나씩 더한다.
export function shares(c, mates) {
  const all = krwOf(c), who = Object.keys(c.who || {}).filter(id => mates[id]).sort();
  const ids = who.length ? who : mates[c.payer] ? [c.payer] : [];
  const base = Math.floor(all / (ids.length || 1));
  return Object.fromEntries(ids.map((id, i) => [id, base + (i < all - base * ids.length ? 1 : 0)]));
}
export const isOwn = c => { const w = Object.keys(c.who || {}); return w.length === 1 && w[0] === c.payer; };

export function summary(costs, pays, mates) {
  const zero = () => Object.fromEntries(Object.keys(mates).map(id => [id, 0]));
  const out = { total: 0, shared: 0, cats: {}, share: zero(), paid: zero(), balance: zero() };
  for (const c of costs) {
    const all = krwOf(c), part = shares(c, mates);
    out.total += all;
    if (!isOwn(c)) out.shared += all;
    out.cats[CATS[c.cat] ? c.cat : 'etc'] = (out.cats[CATS[c.cat] ? c.cat : 'etc'] || 0) + all;
    for (const [id, n] of Object.entries(part)) out.share[id] += n;
    if (!mates[c.payer]) continue;
    out.paid[c.payer] += all;
    out.balance[c.payer] += all;
    for (const [id, n] of Object.entries(part)) out.balance[id] -= n;
  }
  for (const p of pays) if (mates[p.from] && mates[p.to] && p.amount > 0) { out.balance[p.from] += p.amount; out.balance[p.to] -= p.amount; }
  return out;
}

// 기준 환율을 정해두면 그 통화의 지출은 모두 그 환율로 본다. 지출마다 저장된 환율은 그대로 남는다.
export const withRate = (c, base) => (c.cur !== 'KRW' && base?.[c.cur] > 0 ? { ...c, rate: base[c.cur] } : c);
// 다른 통화로 본 합계. 그 통화로 쓴 돈은 적은 금액 그대로 더한다.
export const totalIn = (costs, cur, rate) => costs.reduce((n, c) => n + (!krwOf(c) ? 0 : c.cur === cur ? c.amount : rate > 0 ? krwOf(c) / rate : 0), 0);

// 가장 많이 낼 사람과 가장 많이 받을 사람을 차례로 맞춘다. n 명이면 많아야 n-1 번이다.
function match(people) {
  const left = people.map(p => ({ ...p })), out = [];
  for (let guard = 0; guard < 200; guard++) {
    left.sort((a, b) => a.n - b.n || (a.id < b.id ? -1 : 1));
    const from = left[0], to = left[left.length - 1];
    if (!from || from.n >= 0 || to.n <= 0) break;
    const amount = Math.min(-from.n, to.n);
    out.push({ from: from.id, to: to.id, amount });
    from.n += amount; to.n -= amount;
  }
  return out;
}
// 송금 횟수가 가장 적은 방법. 자기들끼리 딱 맞아떨어지는 무리로 최대한 많이 나누면 횟수가 최소가 된다.
export function transfers(balance) {
  const people = Object.entries(balance).filter(([, n]) => n).map(([id, n]) => ({ id, n })), k = people.length;
  if (k < 4 || k > 14) return match(people);
  const size = 1 << k, sum = new Float64Array(size), best = new Int8Array(size), last = new Int8Array(size);
  for (let s = 1; s < size; s++) {
    sum[s] = sum[s & (s - 1)] + people[31 - Math.clz32(s & -s)].n;
    best[s] = -1;
    for (let i = 0; i < k; i++) if (s >> i & 1 && best[s ^ (1 << i)] > best[s]) { best[s] = best[s ^ (1 << i)]; last[s] = i; }
    if (sum[s] === 0) best[s]++;
  }
  const groups = [];
  for (let s = size - 1; s; s ^= 1 << last[s]) {
    if (sum[s] === 0 || !groups.length) groups.push([]);
    groups[groups.length - 1].push(people[last[s]]);
  }
  return groups.flatMap(match);
}
