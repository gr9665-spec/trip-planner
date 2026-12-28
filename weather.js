// 날씨: Open-Meteo (무료, 키 없음, 비상업용). 16일 안은 예보, 그 뒤는 작년 같은 날의 기록.
import { AIRPORTS } from './airports.js';
import { composeDay, distKm, hasPos } from './logic.js';

const SUN = '<g stroke="#ffab1a" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.4" fill="#ffc233" stroke="none"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4 6.9 6.9M17.1 17.1l1.5 1.5M5.4 18.6l1.5-1.5M17.1 6.9l1.5-1.5"/></g>';
const MOON = '<path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z" fill="#f4c542"/>';
const cloud = (y, c) => `<path transform="translate(0 ${y})" d="M7 18.5a4.2 4.2 0 0 1-.5-8.4 5.6 5.6 0 0 1 10.7-1 4.7 4.7 0 0 1-.4 9.4z" fill="${c}"/>`;
const drops = c => `<path d="M8 18.2 7 21M12.2 18.2l-1 2.8M16.4 18.2l-1 2.8" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`;
const flakes = '<g fill="#5bb4f0"><circle cx="7.6" cy="19.4" r="1.4"/><circle cx="12" cy="20.8" r="1.4"/><circle cx="16.4" cy="19.4" r="1.4"/></g>';
const wrap = d => `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">${d}</svg>`;
const ICONS = {
  sun: wrap(SUN), moon: wrap(MOON),
  part: wrap(`<g transform="translate(5.5 -3.5) scale(.8)">${SUN}</g>${cloud(1.5, '#b9c6d3')}`),
  partnight: wrap(`<g transform="translate(8 0) scale(.62)">${MOON}</g>${cloud(1.5, '#b9c6d3')}`),
  cloud: wrap(cloud(-.5, '#a9b7c5')),
  fog: wrap(`${cloud(-4, '#b9c6d3')}<path d="M5 17.6h14M7 20.8h10" stroke="#a9b7c5" stroke-width="2" stroke-linecap="round"/>`),
  rain: wrap(cloud(-3, '#9dafc1') + drops('#2f8df0')),
  snow: wrap(cloud(-3, '#a9bccf') + flakes),
  storm: wrap(`${cloud(-3, '#8596a8')}<path d="m12.8 14-3.4 4.4h3l-1.2 3.6 4-5h-3z" fill="#ffb71b"/>`),
};
// WMO 날씨 코드 → [그림, 이름]
export function sky(code, night = false) {
  if (code === 0) return [night ? 'moon' : 'sun', '맑음'];
  if (code === 1) return [night ? 'partnight' : 'sun', '대체로 맑음'];
  if (code === 2) return [night ? 'partnight' : 'part', '구름 조금'];
  if (code === 3) return ['cloud', '흐림'];
  if (code === 45 || code === 48) return ['fog', '안개'];
  if (code >= 51 && code <= 57) return ['rain', '약한 비'];
  if (code === 66 || code === 67) return ['rain', '어는 비'];
  if (code === 61 || code === 80) return ['rain', '비'];
  if (code === 63 || code === 81) return ['rain', '비'];
  if (code === 65 || code === 82) return ['rain', '강한 비'];
  if (code >= 71 && code <= 77 || code === 85 || code === 86) return ['snow', '눈'];
  if (code >= 95) return ['storm', '천둥번개'];
  return ['cloud', '흐림'];
}
export const skyIcon = name => ICONS[name];

// 하루를 대표하는 날씨. 원래 값은 새벽에 잠깐 온 비도 비로 적혀서, 낮(7~21시)에 확률 40% 넘는 비가 두 시간 이상일 때만 비로 본다
const isDay = h => h.hour >= 7 && h.hour <= 21;
const likely = h => h.code >= 51 && h.pop >= 40;
export function dayCode(hours, raw) {
  const day = hours.filter(h => isDay(h) && Number.isFinite(h.code));
  if (!day.length) return raw;
  const wet = day.filter(likely), dry = day.filter(h => h.code < 51);
  if (wet.length >= 2 || !dry.length) return Math.max(...(wet.length ? wet : day).map(h => h.code));
  const n = {};
  for (const h of dry) n[h.code] = (n[h.code] || 0) + 1;
  return +Object.entries(n).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

const mid = ps => ({ lat: ps.reduce((n, p) => n + p.lat, 0) / ps.length, lng: ps.reduce((n, p) => n + p.lng, 0) / ps.length });
// 그날 있을 곳: 그날의 장소·숙소 → 여행지 → 다른 장소 → 여행 이름에 든 도시 → 첫 항공편 도착지
export function weatherSpot(trip, day) {
  const rows = composeDay(trip, day).filter(r => hasPos(r) && r.kind !== 'dep' && !(r.kind === 'arr' && r.booking.type === 'flight'));
  if (rows.length) { const near = rows.filter(r => distKm(r, rows[0]) < 60); return { ...mid(near), name: '' }; }
  const bookings = Object.values(trip.bookings || {}), meta = trip.meta || {};
  const stay = bookings.find(b => b.type === 'stay' && b.inDate <= day && day <= b.outDate && hasPos(b));
  if (stay) return { lat: stay.lat, lng: stay.lng, name: '' };
  if (hasPos(meta)) return { lat: meta.lat, lng: meta.lng, name: meta.city || '' };
  const any = [...bookings.filter(b => b.type !== 'flight'), ...Object.values(trip.items || {}), ...bookings.filter(b => b.type === 'move').flatMap(b => [b.from, b.to])].find(hasPos);
  if (any) return { lat: any.lat, lng: any.lng, name: '' };
  const text = `${meta.city || ''} ${meta.title || ''}`, a = AIRPORTS.find(x => text.includes(x[1].split(' ')[0]));
  if (a) return { lat: a[2], lng: a[3], name: a[1].split(' ')[0], airport: true };
  const fly = bookings.filter(b => b.type === 'flight' && hasPos(b.to)).sort((x, y) => (x.depDate || '').localeCompare(y.depDate || ''))[0];
  return fly ? { lat: fly.to.lat, lng: fly.to.lng, name: (fly.to.name || '').split(' ')[0], airport: true } : null;
}

const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const lastYear = d => { const s = `${+d.slice(0, 4) - 1}${d.slice(4)}`; return s.endsWith('02-29') ? s.slice(0, 8) + '28' : s; };

const memo = new Map();
const TTL = 3600e3;
async function getJson(url) {
  const old = memo.get(url);
  if (old && Date.now() - old.at < TTL) return old.data;
  const data = (async () => {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error('날씨 ' + r.status);
    return r.json();
  })();
  memo.set(url, { at: Date.now(), data });
  data.catch(() => memo.set(url, { at: Date.now() - TTL + 60e3, data })); // 실패하면 1분 뒤 다시
  return data;
}

export function readForecast(j, day) {
  const i = j.daily.time.indexOf(day);
  if (i < 0 || !Number.isFinite(j.daily.temperature_2m_max[i])) return null;
  const v = k => j.daily[k][i], hours = [];
  j.hourly.time.forEach((t, n) => { if (t.startsWith(day)) {
    const pop = j.hourly.precipitation_probability[n] ?? 0, code = j.hourly.weather_code[n];
    // 확률이 낮은 이슬비는 흐림으로 보여준다
    hours.push({ hour: +t.slice(11, 13), temp: j.hourly.temperature_2m[n], code: code >= 51 && code <= 57 && pop < 30 ? 3 : code, pop });
  } });
  const code = dayCode(hours, v('weather_code')), day7 = hours.filter(isDay);
  const pop = day7.length ? Math.max(...day7.map(h => h.pop)) : v('precipitation_probability_max') ?? 0, sum = v('precipitation_sum') ?? 0;
  return { max: Math.round(v('temperature_2m_max')), min: Math.round(v('temperature_2m_min')), code, pop, sum, dawn: code < 51 && hours.filter(h => h.hour < 7 && likely(h)).length >= 2, wind: v('wind_speed_10m_max'), rise: v('sunrise')?.slice(11), set: v('sunset')?.slice(11), hours };
}

export async function weatherFor(spot, day, today) {
  // 위치는 약 10km 단위로만 보낸다
  const at = `latitude=${spot.lat.toFixed(1)}&longitude=${spot.lng.toFixed(1)}&timezone=auto`;
  if (day < shift(today, -14)) return null;
  if (day <= shift(today, 15)) {
    const got = readForecast(await getJson(`https://api.open-meteo.com/v1/forecast?${at}&forecast_days=16&past_days=14&wind_speed_unit=ms&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,sunrise,sunset&hourly=temperature_2m,weather_code,precipitation_probability`), day);
    if (got) return got;
  }
  const d = lastYear(day);
  if (d > shift(today, -7)) return null;
  const j = await getJson(`https://archive-api.open-meteo.com/v1/archive?${at}&start_date=${d}&end_date=${d}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum`);
  const max = j.daily.temperature_2m_max[0], min = j.daily.temperature_2m_min[0];
  return Number.isFinite(max) && Number.isFinite(min) ? { past: d, max: Math.round(max), min: Math.round(min), sum: j.daily.precipitation_sum[0] ?? 0 } : null;
}
