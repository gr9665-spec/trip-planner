// 편명으로 노선 찾기: adsbdb.com (무료, 키 없음). 노선만 있고 시간표는 없다.
import { AIRPORTS } from './airports.js';
import { distKm, hasPos } from './logic.js';

const AIRLINES = { KE: '대한항공', OZ: '아시아나항공', '7C': '제주항공', LJ: '진에어', TW: '티웨이항공', BX: '에어부산', RS: '에어서울', ZE: '이스타항공', YP: '에어프레미아', RF: '에어로케이',
  MM: '피치항공', JL: '일본항공', NH: '전일본공수', GK: '제트스타 재팬', VJ: '비엣젯항공', VN: '베트남항공', TG: '타이항공', SQ: '싱가포르항공', CX: '캐세이퍼시픽', CI: '중화항공', BR: '에바항공' };
const ICAO = { RS: 'ASV', YP: 'APZ', RF: 'EOK' }; // 두 글자 코드로 안 나올 때 다시 찾아볼 코드

// '대한항공 KE 0723' → { airline: 'KE', no: '723' }
export function parseFlightNo(text) {
  const m = String(text).toUpperCase().match(/(?<![A-Z0-9])([A-Z][A-Z0-9]|[0-9][A-Z])[\s-]?0*([1-9]\d{0,3})(?!\w)/);
  return m && { airline: m[1], no: m[2] };
}

const airport = a => {
  const own = AIRPORTS.find(x => x[0] === a.iata_code);
  return own ? { name: own[1], code: own[0], lat: own[2], lng: own[3] } : { name: a.municipality || a.name, code: a.iata_code, lat: a.latitude, lng: a.longitude };
};

// 직접 확인한 편명: 출발, 도착, 출발 시간, 도착 시간(현지). 무료 기록에는 시간이 없고 노선도 옛것일 수 있다 (2026-12-28 확인)
const FIXED = { LJ289: ['ICN', 'NGO', '07:30', '09:30'], LJ290: ['NGO', 'ICN', '10:40', '12:45'] };

// 찾으면 노선, 기록이 없으면 null, 연결 문제면 예외
export async function findFlight({ airline, no }) {
  const fixed = FIXED[airline + no];
  if (fixed) return { name: `${AIRLINES[airline]} ${airline}${no}`, from: airport({ iata_code: fixed[0] }), to: airport({ iata_code: fixed[1] }), depTime: fixed[2], arrTime: fixed[3] };
  for (const code of [airline, ICAO[airline]].filter(Boolean)) {
    const r = await fetch(`https://api.adsbdb.com/v0/callsign/${code}${no}`, { signal: AbortSignal.timeout(8000) });
    if (r.status === 404) continue;
    if (!r.ok) throw new Error('flight ' + r.status);
    const f = (await r.json()).response?.flightroute;
    if (f?.origin?.iata_code && f?.destination?.iata_code) return { name: `${AIRLINES[airline] || f.airline?.name || ''} ${airline}${no}`.trim(), from: airport(f.origin), to: airport(f.destination) };
  }
  return null;
}

// 노선 기록이 틀릴 때가 있어 여행지와 맞춰본다. 어긋나면 여행지 공항으로 바꾼 노선을, 맞거나 알 수 없으면 null
export function routeMismatch(route, meta) {
  const named = text => AIRPORTS.filter(a => text && text.includes(a[1].split(' ')[0]));
  let near = named(meta.city);
  if (!near.length && !hasPos(meta)) near = named(meta.title);
  const pos = a => ({ lat: a[2], lng: a[3] });
  if (!near.length && hasPos(meta)) near = AIRPORTS.filter(a => distKm(pos(a), meta) < 300).sort((a, b) => distKm(pos(a), meta) - distKm(pos(b), meta));
  if (!near.length) return null;
  const fits = a => near.some(n => n[0] === a.code && (!hasPos(meta) || distKm(a, meta) < 100 || named(meta.city).includes(n))) || (hasPos(meta) && distKm(a, meta) < 100);
  if (fits(route.from) || fits(route.to)) return null;
  const [code, name, lat, lng] = near[0], there = { name, code, lat, lng };
  const end = distKm(route.from, there) < distKm(route.to, there) ? 'from' : 'to';
  return { ...route, [end]: there, there };
}
