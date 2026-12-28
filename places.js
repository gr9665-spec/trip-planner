// 무료 장소 검색 (OpenStreetMap). 자동완성 없이 검색 버튼을 누를 때만 요청한다.
import { distKm, hasPos, isShortMapUrl, parsePasted, splitShared } from './logic.js';
import { relayUrl } from './config.js';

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
      kind: a.osm_value, jp: a.countrycode === 'JP' ? `${a.state || ''}${a.city || ''}${a.district || ''}` : '',
    };
  });
}

// 한국어 위키백과: '다카야마역'처럼 한글로 적은 해외 역·명소에 강하다
const bare = t => t.replace(/\s*\(.*\)$/, '').replace(/\s/g, '');
const sameName = (title, q) => {
  const t = bare(title), k = bare(q), first = q.trim().split(/\s+/)[0];
  return t.includes(k) || (t.length > 2 && k.includes(t)) || (first.length > 3 && t.startsWith(first));
};
export function wikiHits(pages, q) {
  const k = bare(q);
  return Object.values(pages || {}).sort((a, b) => a.index - b.index)
    .filter(p => p.coordinates?.[0] && sameName(p.title, q))
    .map(p => ({ name: p.title, addr: p.description || '위키백과', lat: p.coordinates[0].lat, lng: p.coordinates[0].lon, exact: bare(p.title) === k }));
}
async function wiki(q) {
  if (!/[가-힣]/.test(q)) return [];
  const p = new URLSearchParams({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: q, gsrlimit: '6', prop: 'coordinates|description|langlinks', colimit: 'max', lllang: 'ja', lllimit: 'max' });
  const pages = (await getJson('https://ko.wikipedia.org/w/api.php?' + p)).query?.pages || {};
  // 한국어 글에 위치가 없으면(시라카와고 등) 같은 주제의 일본어 글에서 가져온다
  const ja = x => x.langlinks?.[0]?.['*'];
  const need = Object.values(pages).filter(x => !x.coordinates && ja(x) && sameName(x.title, q));
  if (need.length) {
    const t = new URLSearchParams({ action: 'query', format: 'json', origin: '*', titles: need.map(ja).join('|'), prop: 'coordinates', colimit: 'max' });
    const got = Object.values((await getJson('https://ja.wikipedia.org/w/api.php?' + t).catch(() => ({}))).query?.pages || {});
    for (const x of need) x.coordinates = got.find(y => y.title === ja(x))?.coordinates;
  }
  return wikiHits(pages, q);
}

// 한글로 부르는 일본 호텔 체인 → 지도에 적힌 이름
const HOTELS = [
  [/앤\s*룸스|androoms|hotel\s*(and|&)\s*rooms/i, 'androoms', '호텔 앤 룸스'], [/토요코\s*인|도요코\s*인|toyoko/i, '東横イン', '토요코인'],
  [/도미\s*인|dormy/i, 'ドーミーイン', '도미인'], [/아파\s*호텔|apa\s*hotel/i, 'アパホテル', '아파 호텔'],
  [/루트\s*인|route\s*inn/i, 'ルートイン', '루트인 호텔'], [/컴포트\s*(호텔|인)|comfort\s*(hotel|inn)/i, 'コンフォートホテル', '컴포트 호텔'],
  [/리치몬드\s*호텔|richmond\s*hotel/i, 'リッチモンドホテル', '리치몬드 호텔'], [/슈퍼\s*호텔|super\s*hotel/i, 'スーパーホテル', '슈퍼 호텔'],
  [/다이와\s*로이넷|daiwa\s*roynet/i, 'ダイワロイネットホテル', '다이와 로이넷 호텔'], [/미쓰이\s*가든|미츠이\s*가든|mitsui\s*garden/i, '三井ガーデンホテル', '미쓰이 가든 호텔'],
];
export const hotelBrand = q => HOTELS.find(h => h[0].test(q));
async function hotel(q, near) {
  const b = hotelBrand(q);
  if (!b) return [];
  return (await photon(b[1], near)).filter(p => p.kind === 'hotel' && (!hasPos(near) || distKm(p, near) < 150))
    .map(p => ({ ...p, name: b[2], addr: `${p.name}, ${p.addr}`, exact: true }));
}

// 일본 주소: '3-6-8, Marunouchi'처럼 영어로 적은 주소도 동네를 찾은 뒤 국토지리원 주소 검색으로 번지까지 맞춘다
export const blockNo = q => q.normalize('NFKC').match(/(?:^|[^\d-])(\d{1,3}(?:-\d{1,3}){1,2})(?![\d-])/)?.[1] || '';
async function gsi(q) {
  return (await getJson('https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + encodeURIComponent(q)))
    .filter(f => /[番号]/.test(f.properties.title)).slice(0, 2)
    .map(f => ({ name: f.properties.title, addr: '일본 주소', lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], exact: true }));
}
async function japanAddress(q, near) {
  const no = blockNo(q);
  if (!no) return [];
  if (/[市区町村]/.test(q)) return gsi(q.normalize('NFKC'));
  const towns = (await photon(q, near)).filter(p => p.jp && /neighbourhood|quarter/.test(p.kind) && (!hasPos(near) || distKm(p, near) < 150));
  const full = [...new Set(towns.map(p => p.jp + p.name.replace(/[一二三四五六七八九十]+丁目$/, '')))].slice(0, 2);
  return (await Promise.all(full.map(t => gsi(t + no).catch(() => [])))).flat();
}

// 한글 이름을 현지어로 바꿔 한 번 더 찾는다 (MyMemory 무료 번역, 가입 없음)
// 번역이 자주 틀리는 곳은 먼저 바로잡는다
const FIX = [
  [/오스\s*(상점가|시장)|오스칸논\s*상점가/, '大須商店街'], [/야바\s*톤/, '矢場とん'], [/산마치/, 'さんまち通り'], [/노히\s*버스/, 'Takayama Nohi Bus Centre'],
  [/나바나\s*노?\s*사토/, 'なばなの里'], [/노리타케/, 'ノリタケの森'], [/오아시스\s*(21)?$/, 'オアシス21'], [/미라이\s*타워|나고야\s*(tv\s*)?타워/i, '名古屋テレビ塔'],
  [/돈\s*키호테/, 'ドン・キホーテ'], [/호라이켄/, 'あつた蓬莱軒'],
];
// 여행지 나라에 맞는 번역 언어. 한국이면 번역하지 않는다
export function localLang(near) {
  if (!hasPos(near)) return 'ja';
  const { lat, lng } = near;
  if (lat > 33 && lat < 39 && lng > 124 && lng < 129.7) return '';
  return lat > 24 && lat < 46 && lng > 129 && lng < 146 ? 'ja' : 'en';
}
const said = new Map();
async function toLocal(q, lang) {
  const fix = lang === 'ja' && FIX.find(f => f[0].test(q));
  if (fix) return fix[1];
  const key = lang + q;
  if (!said.has(key)) {
    const j = await getJson('https://api.mymemory.translated.net/get?' + new URLSearchParams({ q, langpair: 'ko|' + lang }));
    if (+j.responseStatus !== 200) return '';
    said.set(key, j.responseData?.translatedText || '');
  }
  return said.get(key);
}
const flat = t => t.normalize('NFKC').toLowerCase().replace(/[\s・,.]/g, '');
const DULL = /bus_stop|platform|stop|residential|primary|secondary|tertiary|unclassified|guidepost|map|information|elevator|parking|bicycle/;
export function localHits(found, text, q, near) {
  const k = flat(text);
  return found.filter(p => { const n = flat(p.name); return n.length > 1 && (n.includes(k) || (n.length > 2 && k.includes(n))) && (!hasPos(near) || distKm(p, near) < 250); })
    .map(p => ({ ...p, same: flat(p.name) === k, dull: DULL.test(p.kind || '') }))
    .map(p => ({ ...p, km: hasPos(near) ? distKm(p, near) : 0 }))
    .sort((a, b) => (a.km > 150) - (b.km > 150) || a.dull - b.dull || b.same - a.same || a.km - b.km)
    .map((p, i, all) => ({ ...p, name: p.same || (i === 0 && !all.some(x => x.same) && flat(p.name).startsWith(k)) ? q : p.name, addr: `${p.name}, ${p.addr}`, exact: (!p.dull || p.km > 30) && p.km < 150 && flat(p.name).includes(k) }));
}
async function translated(q, near) {
  const lang = localLang(near);
  if (!lang || !/[가-힣]/.test(q) || hotelBrand(q)) return [];
  const text = (await toLocal(q, lang)).trim();
  if (!text || /[가-힣]/.test(text)) return [];
  const hits = localHits(await photon(text, near).catch(() => []), text, q, near);
  return hits.length ? hits : localHits(await nominatim(text, near), text, q, near);
}

// 구글맵에서 복사한 한글·영어 일본 주소 → 일본어로 바꿔 번지까지 찾는다
export function pastedAddress(q) {
  const t = q.normalize('NFKC').replace(/[−–—‐]/g, '-').replace(/\s+/g, ' ').trim();
  if (!/\d/.test(t)) return '';
  const ko = t.match(/(?:[가-힣]+[현도부] )?[가-힣]+시 [가-힣]+구? .*\d.*/), en = /\b(ward|chome|ku|city)\b/i.test(t) && /\d+-\d+/.test(t);
  return ko && /초메|\d-\d/.test(t) ? ko[0] : en ? t : '';
}
// 우편번호로 일본어 동네 이름을 얻고 번지를 붙인다. 번역보다 정확하다
export function houseNo(t) {
  const s = t.normalize('NFKC').replace(/[−–—‐]/g, '-').replace(/〒?\d{3}-\d{4}/, ' ');
  const c = s.match(/(\d+) ?(?:chome|초메|丁目)[- ]?(\d+(?:-\d+)*)?/i);
  if (c) return c[1] + '丁目' + (c[2] || '');
  return s.match(/(?<![\d-])\d+(?:-\d+)*(?![\d-])/)?.[0] || '';
}
async function byZip(t) {
  const zip = t.normalize('NFKC').replace(/[−–—‐]/g, '-').match(/(?<!\d)(\d{3})-(\d{4})(?![\d-])/), no = houseNo(t);
  if (!zip || !no) return [];
  const a = (await getJson('https://zipcloud.ibsnet.co.jp/api/search?zipcode=' + zip[1] + zip[2])).results?.[0];
  if (!a?.address3) return [];
  return (await gsi(a.address1 + a.address2 + a.address3 + no)).filter(p => p.name.startsWith(a.address1 + a.address2));
}
// 구글맵 짧은 링크 → { name, lat, lng, addr }. 위치까지 못 찾으면 이름만, 중계 서버가 안 되면 null
export async function expandLink(url, near) {
  if (!relayUrl || !isShortMapUrl(url)) return null;
  const long = (await getJson(relayUrl + '?u=' + encodeURIComponent(url.split('?')[0]))).url;
  const g = parsePasted(long);
  if (!g) return null;
  const s = splitShared(long);
  if (hasPos(g)) return { name: g.name || s?.name || '', lat: g.lat, lng: g.lng, addr: '' };
  if (!s) return null;
  const ja = /[都道府県].*[市区町村]/.test(s.addr);
  let hit = (await byZip(`${s.zip} ${s.addr}`).catch(() => []))[0] || (ja && (await gsi(s.addr.replace(/[\s,、]/g, '')).catch(() => []))[0]) || (!ja && s.addr && (await fromAddress(s.addr).catch(() => []))[0]);
  // 일본 밖이거나 주소가 없으면 이름으로 찾되, 이름이 같은 곳만 믿는다
  if (!hit && s.name) hit = (await nominatim(`${s.name} ${s.addr}`.trim(), near).catch(() => [])).find(p => flat(p.name) === flat(s.name));
  return { name: s.name, addr: hit ? s.addr : '', ...(hit && { lat: hit.lat, lng: hit.lng }) };
}
async function fromAddress(q) {
  const zipped = await byZip(q).catch(() => []);
  if (zipped.length) return zipped;
  const a = pastedAddress(q);
  if (!a) return [];
  const j = await getJson('https://api.mymemory.translated.net/get?' + new URLSearchParams({ q: a, langpair: (/[가-힣]{3}/.test(a) ? 'ko' : 'en') + '|ja' }));
  const ja = (j.responseData?.translatedText || '').normalize('NFKC').replace(/日本|〒?\d{3}-\d{4}|[\s,、]/g, '');
  return /[市区町村]/.test(ja) ? gsi(ja) : [];
}
// 한자·영어를 섞어 적은 이름은 나눠서 한 번 더 찾는다
async function byParts(q, near) {
  const parts = q.split(/\s+/).filter(w => w.length > 1 && /[぀-ヿ一-鿿]/.test(w));
  if (!parts.length || !hasPos(near) || (parts.length === 1 && parts[0] === q)) return [];
  const got = await Promise.all(parts.slice(0, 3).map(w => photon(w, near).catch(() => []).then(ps => ps.filter(p => distKm(p, near) < 30 && !DULL.test(p.kind || '') && flat(p.name).includes(flat(w))).slice(0, 2))));
  return got.flat();
}

export async function searchPlaces(q, near) {
  const got = await Promise.allSettled([fromAddress(q), japanAddress(q, near), hotel(q, near), wiki(q), translated(q, near), nominatim(q, near), photon(q, near)]);
  if (got.every(g => g.status === 'rejected')) throw new Error('search failed');
  const out = [];
  for (const g of got) for (const p of g.value || []) {
    if (hasPos(p) && !out.some(o => distKm(o, p) < 0.06)) out.push(p);
  }
  if (!out.length) out.push(...await byParts(q, near).catch(() => []));
  // 이름이 똑같은 곳, 여행지 근처(150km 안) 결과를 먼저
  const far = p => (p.exact ? 0 : hasPos(near) && distKm(p, near) > 150 ? 2 : 1);
  out.sort((a, b) => far(a) - far(b));
  return out.slice(0, 8).map(({ name, addr, lat, lng }) => ({ name, addr, lat, lng }));
}
