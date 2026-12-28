// 무료 장소 검색 (OpenStreetMap). 자동완성 없이 검색 버튼을 누를 때만 요청한다.
import { distKm, hasPos } from './logic.js';

async function getJson(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 9000);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

async function nominatim(q, near) {
  const p = new URLSearchParams({ format: 'jsonv2', limit: '6', 'accept-language': 'ko', q });
  if (hasPos(near)) p.set('viewbox', [near.lng - 0.6, near.lat + 0.5, near.lng + 0.6, near.lat - 0.5].join(','));
  return (await getJson('https://nominatim.openstreetmap.org/search?' + p)).map(r => ({
    name: (r.name || r.display_name.split(',')[0]).split(';')[0], addr: r.display_name, lat: +r.lat, lng: +r.lon,
  }));
}

async function photon(q, near) {
  const p = new URLSearchParams({ limit: '6', q });
  if (hasPos(near)) { p.set('lat', near.lat); p.set('lon', near.lng); }
  return (await getJson('https://photon.komoot.io/api/?' + p)).features.map(f => {
    const a = f.properties;
    return {
      name: a.name || a.street || q, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
      addr: [a.street, a.district, a.city, a.country].filter(Boolean).join(', '),
    };
  });
}

export async function searchPlaces(q, near) {
  const got = await Promise.allSettled([nominatim(q, near), photon(q, near)]);
  if (got.every(g => g.status === 'rejected')) throw new Error('search failed');
  const out = [];
  for (const g of got) for (const p of g.value || []) {
    if (hasPos(p) && !out.some(o => distKm(o, p) < 0.06)) out.push(p);
  }
  // 여행지 근처(150km 안) 결과를 먼저
  if (hasPos(near)) out.sort((a, b) => (distKm(a, near) > 150) - (distKm(b, near) > 150));
  return out.slice(0, 8);
}
