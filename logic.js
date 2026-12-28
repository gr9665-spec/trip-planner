// 화면과 무관한 계산만 모아둔 파일 (test/logic.test.mjs 로 검사)

export const hasPos = p => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

export function dateList(start, end) {
  const out = [];
  let t = Date.parse(start + 'T00:00:00Z');
  const last = Date.parse(end + 'T00:00:00Z');
  while (t <= last && out.length < 60) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += 86400000;
  }
  return out;
}

export function distKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function fmtDist(km) {
  if (km < 1) return Math.max(10, Math.round(km * 100) * 10) + 'm';
  return (km < 10 ? km.toFixed(1) : Math.round(km)) + 'km';
}

const list = obj => Object.entries(obj || {}).map(([id, v]) => ({ id, ...v }));
export const ordKey = (day, kind) => `${day}_${kind}`;

// 기차·버스 도착 날짜: 도착 시간이 출발보다 이르면 다음 날 (야간버스)
export function moveArrival(b) {
  if (!b.depDate) return '';
  return b.depTime && b.arrTime && b.arrTime < b.depTime ? new Date(Date.parse(b.depDate + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10) : b.depDate;
}
export function duration(from, to) {
  if (!/^\d\d:\d\d$/.test(from || '') || !/^\d\d:\d\d$/.test(to || '')) return '';
  const m = t => +t.slice(0, 2) * 60 + +t.slice(3), n = (m(to) - m(from) + 1440) % 1440;
  return [n >= 60 ? `${Math.floor(n / 60)}시간` : '', n % 60 ? `${n % 60}분` : ''].filter(Boolean).join(' ');
}

// 예약 하나가 특정 날짜에 어떤 줄로 나타나는지
function bookingRows(b, day, firstDay, lastDay) {
  const rows = [];
  const add = (kind, time, place, atStart) => rows.push({
    key: `b:${b.id}:${kind}`, src: 'booking', id: b.id, kind, time: time || '', atStart,
    lat: place?.lat, lng: place?.lng, booking: b, pinned: b.ord?.[ordKey(day, kind)],
  });
  if (b.type === 'flight') {
    if (b.depDate === day) add('dep', b.depTime, b.from, day === firstDay && day !== lastDay);
    if (b.arrDate === day) add('arr', b.arrTime, b.to, day !== lastDay || firstDay === lastDay);
  } else if (b.type === 'move') {
    if (b.depDate && b.depDate === day) add('dep', b.depTime, b.from, false);
    if (b.depDate && moveArrival(b) === day) add('arr', b.arrTime, b.to, false);
  } else if (b.type === 'stay') {
    if (b.inDate === day) add('in', b.inTime, b, false);
    else if (b.inDate < day && day < b.outDate) add('base', '', b, true);
    if (b.outDate === day && b.inDate !== day) add('out', b.outTime, b, true);
  } else if (b.date === day) {
    add('etc', b.time, b, false);
  }
  return rows;
}

// 하루 일정 = 직접 넣은 장소 + 그날의 예약
export function composeDay(trip, day) {
  const days = dateList(trip.meta.start, trip.meta.end);
  const rows = list(trip.items).filter(i => i.day === day).map(i => ({
    key: 'p:' + i.id, src: 'item', id: i.id, kind: 'place', time: i.time || '',
    lat: i.lat, lng: i.lng, item: i, order: i.order ?? 0,
  }));
  const loose = [];
  for (const b of list(trip.bookings)) {
    for (const r of bookingRows(b, day, days[0], days[days.length - 1])) {
      if (Number.isFinite(r.pinned)) rows.push({ ...r, order: r.pinned });
      else loose.push(r);
    }
  }
  rows.sort((a, b) => a.order - b.order || (a.key < b.key ? -1 : 1));
  // 시간 없는 도착 줄은 맨 뒤로 보내 출발 줄이 먼저 자리를 잡게 한다
  const late = r => (r.kind === 'arr' && !r.time ? 1 : 0);
  const step = r => (r.kind === 'dep' ? 0 : r.kind === 'arr' ? 1 : 2);
  loose.sort((a, b) => late(a) - late(b) || a.time.localeCompare(b.time) || (a.id === b.id ? step(a) - step(b) : a.key < b.key ? -1 : 1));
  // 뒤에서부터 넣어야 '맨 앞' 항목끼리 순서가 유지된다
  for (const r of loose) {
    let at;
    if (r.atStart) {
      at = 0;
      rows.forEach((x, i) => {
        if (r.time && x.time ? x.time <= r.time : x.loose && x.atStart) at = i + 1;
      });
    } else {
      const dep = r.kind === 'arr' && !r.time ? rows.findIndex(x => x.id === r.id && x.kind === 'dep') : -1;
      at = dep >= 0 ? dep + 1 : r.time ? rows.findIndex(x => x.time && x.time > r.time) : -1;
      if (at < 0) at = rows.length;
    }
    const prev = rows[at - 1]?.order, next = rows[at]?.order;
    r.order = prev === undefined ? (next === undefined ? 0 : next - 1)
      : next === undefined ? prev + 1 : (prev + next) / 2;
    r.loose = true;
    rows.splice(at, 0, r);
  }
  return rows;
}

// key 줄을 toIndex 로 옮길 때 저장할 칸들. 자동 배치된 예약 줄은 현재 자리로 고정한다.
export function moveRow(rows, day, key, toIndex) {
  const moved = rows.find(r => r.key === key);
  const rest = rows.filter(r => r.key !== key);
  const prev = rest[toIndex - 1]?.order, next = rest[toIndex]?.order;
  let patch = {};
  if (prev !== undefined && next !== undefined && next - prev < 1e-6) {
    rest.splice(toIndex, 0, moved);
    rest.forEach((r, i) => Object.assign(patch, orderPatch(r, day, i)));
    return patch;
  }
  const order = prev === undefined ? (next === undefined ? 0 : next - 1)
    : next === undefined ? prev + 1 : (prev + next) / 2;
  for (const r of rest) if (r.loose) Object.assign(patch, orderPatch(r, day, r.order));
  return Object.assign(patch, orderPatch(moved, day, order));
}

export function orderPatch(row, day, order) {
  return row.src === 'item'
    ? { [`items/${row.id}/order`]: order }
    : { [`bookings/${row.id}/ord/${ordKey(day, row.kind)}`]: order };
}

function pathLen(points) {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += distKm(points[i - 1], points[i]);
  return d;
}

function bestOrder(from, stops, to) {
  let left = stops.slice(), cur = from, out = [];
  if (!cur) { cur = left.shift(); out.push(cur); }
  while (left.length) {
    left.sort((a, b) => distKm(cur, a) - distKm(cur, b));
    cur = left.shift();
    out.push(cur);
  }
  const keep = from ? 0 : 1;
  const total = o => pathLen([from, ...o, to].filter(Boolean));
  for (let again = true, guard = 0; again && guard < 50; guard++) {
    again = false;
    for (let i = keep; i < out.length - 1; i++) for (let j = i + 1; j < out.length; j++) {
      const t = [...out.slice(0, i), ...out.slice(i, j + 1).reverse(), ...out.slice(j + 1)];
      if (total(t) + 1e-9 < total(out)) { out = t; again = true; }
    }
  }
  return out;
}

// 가까운 순서로 정렬. 예약과 시간이 정해진 장소는 제자리에 두고 그 사이만 바꾼다.
export function sortByDistance(rows) {
  const out = [];
  let seg = [], anchor = null;
  const flush = next => {
    const pos = seg.filter(hasPos), none = seg.filter(r => !hasPos(r));
    if (pos.length) out.push(...bestOrder(anchor, pos, next && hasPos(next) ? next : null));
    out.push(...none);
    seg = [];
  };
  for (const r of rows) {
    if (r.src === 'item' && !r.time) { seg.push(r); continue; }
    flush(r);
    out.push(r);
    if (hasPos(r)) anchor = r;
  }
  flush(null);
  return out;
}

// 시간 있는 줄만 시간순으로, 시간 없는 줄은 바로 앞 줄을 따라간다.
export function sortByTime(rows) {
  const groups = [];
  for (const r of rows) {
    if (r.time || !groups.length) groups.push({ time: r.time, rows: [r] });
    else groups[groups.length - 1].rows.push(r);
  }
  return groups.map((g, i) => ({ ...g, i }))
    .sort((a, b) => a.time.localeCompare(b.time) || a.i - b.i)
    .flatMap(g => g.rows);
}

export const reorderPatch = (rows, day) =>
  Object.assign({}, ...rows.map((r, i) => orderPatch(r, day, i)));

// 비행 구간에서 동선을 끊는다 (인천과 오사카를 한 선으로 잇지 않기 위해)
export function segments(rows) {
  const segs = [[]];
  let prev = null;
  for (const r of rows) {
    if (!hasPos(r)) continue;
    if (prev && prev.kind === 'dep' && r.kind === 'arr') segs.push([]);
    else if (prev && distKm(prev, r) > 400) segs.push([]);
    segs[segs.length - 1].push(r);
    prev = r;
  }
  return segs.filter(s => s.length);
}

export function mainSegment(rows) {
  return segments(rows).reduce((a, s) => (s.length >= a.length ? s : a), []);
}

const ll = p => `${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}`;

export function gmapDir(to, from) {
  const q = new URLSearchParams({ api: '1', destination: ll(to) });
  if (from) q.set('origin', ll(from));
  return 'https://www.google.com/maps/dir/?' + q;
}

export function gmapPlace(p, name) {
  if (p.gurl && isGoogleMapUrl(p.gurl)) return p.gurl;
  if (!hasPos(p)) return 'https://www.google.com/maps/search/?' + new URLSearchParams({ api: '1', query: name || '' });
  return `https://www.google.com/maps/search/${encodeURIComponent(name || ll(p))}/@${ll(p)},17z`;
}

// 구글맵은 경유지를 9곳까지 받으므로 11곳씩 나눈다
export function gmapRoutes(points) {
  const out = [];
  for (let i = 0; i < points.length - 1; i += 10) {
    const c = points.slice(i, i + 11);
    const q = new URLSearchParams({ api: '1', origin: ll(c[0]), destination: ll(c[c.length - 1]) });
    if (c.length > 2) q.set('waypoints', c.slice(1, -1).map(ll).join('|'));
    out.push('https://www.google.com/maps/dir/?' + q);
  }
  return out;
}

export function isGoogleMapUrl(u) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:') return false;
    return x.hostname === 'maps.app.goo.gl' || (x.hostname === 'goo.gl' && x.pathname.startsWith('/maps')) ||
      /^maps\.google\.(com(\.[a-z]{2})?|co\.[a-z]{2}|[a-z]{2})$/.test(x.hostname) ||
      (/^(www\.)?google\.(com(\.[a-z]{2})?|co\.[a-z]{2}|[a-z]{2})$/.test(x.hostname) && x.pathname.startsWith('/maps'));
  } catch { return false; }
}

export const isShortMapUrl = u => /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//.test(u || '');

// 휴대폰에서 공유한 링크에는 좌표 없이 '가게, 주소' 또는 '〒우편번호 주소 가게'만 있다 → 이름과 주소로 나눈다
export function splitShared(longUrl) {
  let t;
  try { const u = new URL(longUrl); t = u.searchParams.get('q') || u.searchParams.get('query') || decodeURIComponent(u.pathname.match(/\/place\/([^/@]+)/)?.[1] || '').replace(/\+/g, ' '); } catch { return null; }
  t = t.normalize('NFKC').replace(/[−–—‐]/g, '-').replace(/\s+/g, ' ').trim();
  if (!t || /^-?[\d.]+, ?-?[\d.]+$/.test(t)) return null;
  const zip = t.match(/(?<!\d)(\d{3}-\d{4})(?![\d-])/)?.[1] || '';
  const front = t.match(/^(?:(?:일본|日本|Japan)[,、 ]*)?〒?\d{3}-\d{4} ?(.+)$/i);
  if (!front) { const c = t.indexOf(', '); return c > 0 ? { name: t.slice(0, c), addr: t.slice(c + 2), zip } : { name: t, addr: '', zip }; }
  const m = front[1].match(/^(.*?(?:\d+ ?(?:chome|초메|丁目)[- ]?)?\d+(?:-\d+)*(?:番地?(?:\d+号?)?)?)(?: (.+))?$/i);
  return m ? { name: (m[2] || '').replace(/^(?:B?\d+F|\d+階|\d+층)\s+/i, ''), addr: m[1], zip } : { name: '', addr: front[1], zip };
}

// 붙여넣은 글에서 좌표나 구글맵 주소를 찾는다. 아니면 null
export function parsePasted(text) {
  const s = (text || '').trim();
  const ok = (a, b) => Math.abs(+a) <= 90 && Math.abs(+b) <= 180;
  const plain = s.match(/^\(?\s*(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})\s*\)?$/);
  if (plain && ok(plain[1], plain[2])) return { lat: +plain[1], lng: +plain[2] };
  const url = s.match(/https:\/\/\S+/)?.[0];
  if (!url || !isGoogleMapUrl(url)) return null;
  const out = { gurl: url };
  let d = url;
  try { d = decodeURIComponent(url); } catch { /* 깨진 주소는 원문 그대로 */ }
  const m = d.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/) || d.match(/[?&](?:q|query|destination|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) ||
    d.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (m && ok(m[1], m[2])) { out.lat = +m[1]; out.lng = +m[2]; }
  const n = d.match(/\/place\/([^/@?]+)/)?.[1]?.replace(/\+/g, ' ') || s.replace(url, '').trim().split('\n')[0];
  if (n && !/^-?[\d.]+,/.test(n)) out.name = n;
  return out;
}

// 고치거나 합치기 전 이름(was)을 지금 이름으로 바꾼다
export function realName(mates, name) {
  const all = Object.values(mates || {}).filter(m => m?.name);
  return !name || all.some(m => m.name === name) ? name : all.find(m => Object.values(m.was || {}).includes(name))?.name || name;
}
export function tidyNames(trip) {
  const real = n => realName(trip.mates, n);
  if (!Object.values(trip.mates || {}).some(m => m?.was)) return trip;
  for (const kind of ['items', 'diary', 'costs']) for (const x of Object.values(trip[kind] || {})) {
    if (x?.by) x.by = real(x.by);
    for (const id of Object.keys(x?.hearts || {})) x.hearts[id] = real(x.hearts[id]);
  }
  for (const id of Object.keys(trip.online || {})) trip.online[id] = real(trip.online[id]);
  return trip;
}

/* ---------- 휴무일과 예약 배지 ---------- */
// closed 는 쉬는 요일을 숫자로 이어 쓴 글자다 (일 0 ~ 토 6, 예: 월·화 휴무 = '12')
const WEEK = '일월화수목금토';
const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d || '');
export const TAGS = { book: '예약필수', ticket: '사전티켓' };
export const closedDays = item => [1, 2, 3, 4, 5, 6, 0].filter(d => String(item?.closed ?? '').includes(d));
export const closedOn = (item, day) => isDay(day) && closedDays(item).includes(new Date(day + 'T00:00:00Z').getUTCDay());
export const weekName = day => WEEK[new Date(day + 'T00:00:00Z').getUTCDay()] + '요일';
export function placeBadges(item, day) {
  const off = closedDays(item), hit = closedOn(item, day), out = [];
  if (hit) out.push({ kind: 'bad', text: weekName(day) + ' 휴무' });
  if (off.length > (hit ? 1 : 0)) out.push({ kind: 'off', text: off.map(d => WEEK[d]).join('·') + ' 휴무' });
  if (TAGS[item?.tag]) out.push({ kind: item.tag, text: TAGS[item.tag] + (isDay(item.due) ? ` · ${+item.due.slice(5, 7)}/${+item.due.slice(8)}까지` : '') });
  return out;
}
