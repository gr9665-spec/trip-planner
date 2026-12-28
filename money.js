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
  const out = { total: 0, shared: 0, cats: {}, share: zero(), balance: zero() };
  for (const c of costs) {
    const all = krwOf(c), part = shares(c, mates);
    out.total += all;
    if (!isOwn(c)) out.shared += all;
    out.cats[CATS[c.cat] ? c.cat : 'etc'] = (out.cats[CATS[c.cat] ? c.cat : 'etc'] || 0) + all;
    for (const [id, n] of Object.entries(part)) out.share[id] += n;
    if (!mates[c.payer]) continue;
    out.balance[c.payer] += all;
    for (const [id, n] of Object.entries(part)) out.balance[id] -= n;
  }
  for (const p of pays) if (mates[p.from] && mates[p.to] && p.amount > 0) { out.balance[p.from] += p.amount; out.balance[p.to] -= p.amount; }
  return out;
}

// 보내는 횟수가 적도록 가장 많이 낼 사람과 가장 많이 받을 사람을 차례로 맞춘다
export function transfers(balance) {
  const left = Object.entries(balance).map(([id, n]) => ({ id, n })), out = [];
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
