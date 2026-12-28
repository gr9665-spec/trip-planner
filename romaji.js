// 한국어 이름이 없는 일본 지명을 로마자 표기에서 한글로 옮긴다 (외래어 표기법 일본어 규칙)
const V = { a: 'ㅏ', i: 'ㅣ', u: 'ㅜ', e: 'ㅔ', o: 'ㅗ' };
const Y = { a: 'ㅑ', u: 'ㅠ', o: 'ㅛ' };
// 자음: [첫머리, 가운데]
const C = { '': 'ㅇㅇ', k: 'ㄱㅋ', g: 'ㄱㄱ', s: 'ㅅㅅ', sh: 'ㅅㅅ', z: 'ㅈㅈ', j: 'ㅈㅈ', t: 'ㄷㅌ', ch: 'ㅈㅊ', ts: 'ㅆㅆ', d: 'ㄷㄷ', n: 'ㄴㄴ', h: 'ㅎㅎ', f: 'ㅎㅎ', b: 'ㅂㅂ', p: 'ㅍㅍ', m: 'ㅁㅁ', r: 'ㄹㄹ' };
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const syl = (c, v, end = 0) => String.fromCharCode(0xac00 + (CHO.indexOf(c) * 21 + JUNG.indexOf(v)) * 28 + end);
const VALID = { sh: 'aiueo', ch: 'aiueo', j: 'aiueo', ts: 'u', f: 'u', t: 'aeo', d: 'aeo', s: 'aueo', z: 'aueo', h: 'aieo' };
const ENGLISH = { street: '거리', avenue: '거리', 'st.': '거리', river: '강', canal: '운하', bridge: '다리', park: '공원', station: '역', shrine: '신사', temple: '절', castle: '성', museum: '박물관', hotel: '호텔', hospital: '병원', university: '대학', library: '도서관' };
const CHAINS = { familymart: '패밀리마트', '7-eleven': '세븐일레븐', lawson: '로손', ministop: '미니스톱', starbucks: '스타벅스', 'starbucks coffee': '스타벅스', "mcdonald's": '맥도날드', 'don quijote': '돈키호테', 'matsumoto kiyoshi': '마쓰모토 키요시', 'mister donut': '미스터도넛', 'mos burger': '모스버거', kfc: 'KFC', uniqlo: '유니클로', gu: 'GU', daiso: '다이소', saizeriya: '사이제리야', "komeda's coffee": '코메다 커피', 'doutor coffee shop': '도토루 커피', doutor: '도토루 커피', sukiya: '스키야', yoshinoya: '요시노야', matsuya: '마쓰야', ichiran: '이치란', 'coco ichibanya': '코코이치방야', 'toyoko inn': '도요코인', 'apa hotel': '아파호텔' };

function word(w) {
  if (w === 'cho' || w === 'chome') return w === 'cho' ? '초' : '초메'; // 町, 丁目
  let out = '', i = 0;
  const addEnd = n => { if (!out || (out.charCodeAt(out.length - 1) - 0xac00) % 28) return false; out = out.slice(0, -1) + String.fromCharCode(out.charCodeAt(out.length - 1) + n); return true; };
  while (i < w.length) {
    const rest = w.slice(i);
    if (/^(kk|ss|pp|tt|tch|cch)/.test(rest)) { if (!addEnd(19)) return null; i++; continue; }
    if (/^n(?![aiueoy])/.test(rest) || /^m(?=[bpm])/.test(rest)) { if (!addEnd(4)) return null; i += rest[1] === "'" ? 2 : 1; continue; }
    let m;
    if ((m = rest.match(/^([kgnhbpmr])?y([auo])/))) { out += syl(C[m[1] || ''][out ? 1 : 0], Y[m[2]]); i += m[0].length; continue; }
    if ((m = rest.match(/^w([ao])/))) { out += m[1] === 'a' ? '와' : '오'; i += 2; continue; }
    if (!(m = rest.match(/^(sh|ch|ts|[kgszjtdnhfbpmr])?([aiueo])/))) return null;
    const c = m[1] || '', v = m[2];
    if (VALID[c] && !VALID[c].includes(v)) return null;
    let vow = V[v];
    if (c === 'sh') vow = { a: 'ㅑ', u: 'ㅠ', o: 'ㅛ', e: 'ㅔ', i: 'ㅣ' }[v];
    if (v === 'u' && ['s', 'z', 'ts'].includes(c)) vow = 'ㅡ';
    out += syl(C[c][out ? 1 : 0], vow);
    i += m[0].length;
  }
  return out;
}

// 전부 일본어 발음으로 읽힐 때만 바꾸고, 아니면 null
export function romajiToKorean(text) {
  if (/^[a-z]/.test(text)) return null; // 소문자로 시작하면 이름이 아니라 분류값
  const s = text.normalize('NFD').replace(/[\u0304\u0302]/g, '').toLowerCase().replace(/[’`]/g, "'").trim();
  if (CHAINS[s]) return CHAINS[s];
  if (!/[a-z]/.test(s) || /[^a-z0-9' .,()-]/.test(s)) return null;
  const out = [];
  for (const part of s.split(/\s+/)) {
    if (ENGLISH[part]) { if (!out.length) return null; if (!(ENGLISH[part] === '거리' && /도리$/.test(out[out.length - 1]))) out.push(ENGLISH[part]); continue; }
    const m = part.match(/^(\(?)([\d-]*)([a-z'-]*?)([\d-]*)([,)]*)$/);
    if (!m) return null;
    const ko = m[3] ? word(m[3].replace(/-/g, '')) : '';
    if (ko === null) return null;
    out.push(m[1] + (ko ? m[2].replace(/-$/, '') : m[2]) + ko + m[4] + m[5]);
  }
  return /[가-힣]/.test(out.join('')) ? out.join(' ') : null;
}

/* 지도 조각(벡터 타일)에서 지명·도로·물·가게 이름의 로마자 글자만 한글로 바꿔 끼운다 */
const LAYERS = ['place', 'transportation_name', 'water_name', 'waterway', 'poi'];
const dec = new TextDecoder(), enc = new TextEncoder();
function varint(b, p) { let v = 0, m = 1, c; do { c = b[p++]; v += (c & 127) * m; m *= 128; } while (c & 128); return [v, p]; }
function putVarint(n) { const a = []; while (n > 127) { a.push((n % 128) | 128); n = Math.floor(n / 128); } a.push(n); return a; }
function eachField(b, fn) {
  const out = [];
  for (let p = 0; p < b.length;) {
    const start = p; let tag, len;
    [tag, p] = varint(b, p);
    const type = tag & 7;
    if (type === 2) { [len, p] = varint(b, p); const body = b.subarray(p, p + len); p += len; const now = fn(tag >> 3, body); out.push(...(now === body ? [b.subarray(start, p)] : [Uint8Array.from([...putVarint(tag), ...putVarint(now.length)]), now])); }
    else { p = type === 0 ? varint(b, p)[1] : p + (type === 1 ? 8 : 4); out.push(b.subarray(start, p)); }
  }
  const all = new Uint8Array(out.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of out) { all.set(x, at); at += x.length; }
  return all;
}
export function koreanTile(bytes) {
  return eachField(bytes, (f, layer) => {
    if (f !== 3) return layer;
    let name = '';
    eachField(layer, (g, b) => { if (g === 1) name = dec.decode(b); return b; });
    if (!LAYERS.includes(name)) return layer;
    return eachField(layer, (g, value) => (g !== 4 ? value : eachField(value, (k, s) => {
      const ko = k === 1 ? romajiToKorean(dec.decode(s)) : null;
      return ko ? enc.encode(ko) : s;
    })));
  });
}
// 일본 안의 조각인지 (한국 쪽은 건드리지 않는다)
export function inJapan(z, x, y) {
  if (z < 8) return false;
  const n = 2 ** z, lng = (x + 0.5) / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / n))) * 180 / Math.PI;
  return lng > 122.9 && lng < 146 && lat > 24 && lat < 45.7 && !(lng < 129.1 && lat > 32.9) && !(lng < 131.5 && lat > 34.9);
}
