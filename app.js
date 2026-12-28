import { firebaseConfig } from './config.js';
import { dropCache, openStore, readCache, stampSync, syncedAt } from './store.js';
import { expandLink, pastedAddress, searchPlaces } from './places.js';
import { AIRPORTS } from './airports.js';
import { inJapan, koreanTile } from './romaji.js';
import { sky, skyIcon, weatherFor, weatherSpot } from './weather.js';
import { isPhoto, shrink } from './photos.js';
import { makeExtras } from './extras.js';
import { findFlight, parseFlightNo, routeMismatch } from './flights.js';
import {
  composeDay, dateList, distKm, duration, fmtDist, moveArrival, gmapDir, gmapPlace, gmapRoutes, hasPos, mainSegment,
  moveRow, parsePasted, reorderPatch, segments, sortByDistance, sortByTime, realName, tidyNames,
  TAGS, closedOn, placeBadges, weekName,
} from './logic.js';

const L = window.L;
const app = document.getElementById('app');
const sheet = document.getElementById('sheet');
const toastBox = document.getElementById('toast');
const COLORS = ['#1d74ea', '#f0526b', '#0a9488', '#8257e6', '#d9660a', '#c2389f', '#4b8a1f', '#5b6472'];
// 고정된 그림 문자열만 innerHTML 로 넣는다 (사용자 입력은 절대 넣지 않음)
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const PLANE = svg('<path d="M21 3 3 10.5l7 3.5 3.5 7z"/><path d="m21 3-11 11"/>');
const BED = svg('<path d="M3 19V6M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.8"/>');
const TICKET = svg('<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z"/><path d="M14 6v2M14 11v2M14 16v2"/>');
const HEART = svg('<path d="M12 20s-7.500-4.600-7.500-10A4.200 4.200 0 0 1 12 7.300 4.200 4.200 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z"/>', 'style="fill:currentColor"');
const ICONS = {
  back: svg('<path d="m15 5-7 7 7 7"/>'), go: svg('<path d="M12 3 21 12l-9 9-9-9z"/><path d="M9 14v-2.500h5.500M12.5 9.500l2 2-2 2"/>'),
  pin: svg('<path d="M12 21s7-6.2 7-11.500A7 7 0 0 0 5 9.500C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  me: svg('<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  big: svg('<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>'), invite: svg('<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M18.5 8v6M15.5 11h6"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  plane: PLANE, bed: BED, ticket: TICKET,
  plan: svg('<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>'), won: svg('<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10.5h18M15.500 15h2"/>'),
  note: svg('<rect x="4" y="3" width="16" height="18" rx="2.500"/><rect x="7" y="6" width="10" height="8.500" rx="1"/><path d="M8.500 18h7"/>'),
};
const MODES = {
  train: ['기차', svg('<rect x="5" y="3" width="14" height="14" rx="3.5"/><path d="M5 11h14M8.5 21l1.5-4M15.5 21 14 17M9 14h.01M15 14h.01"/>')],
  bus: ['버스', svg('<rect x="4" y="4" width="16" height="14" rx="3"/><path d="M4 12h16M7.5 18v2.5M16.5 18v2.5M8 15h.01M16 15h.01"/>')],
  car: ['택시·렌터카', svg('<path d="M4 16v-3.5l2-5A2.5 2.5 0 0 1 8.3 6h7.4A2.5 2.5 0 0 1 18 7.5l2 5V16a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16zM4.5 12h15M7 17.500V20M17 17.500V20"/>')],
  ship: ['배', svg('<path d="M4 14h16l-2 5H6zM7 14V8h10v6M12 8V4M3 21.5c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1"/>')],
};
const modeOf = b => MODES[b.mode] || MODES.train;
const safeUrl = u => (/^https?:\/\/\S+$/i.test(u || '') ? u : '');
const rowIcon = r => (r.booking?.type === 'move' ? modeOf(r.booking)[1] : ICON[r.kind]);
const ICON = { dep: PLANE, arr: PLANE, in: BED, base: BED, out: BED, etc: TICKET };
const ic = name => { const e = document.createElement('span'); e.className = 'ic'; e.innerHTML = ICONS[name] || ''; return e; };
const icRaw = html => { const e = document.createElement('span'); e.className = 'ic'; e.innerHTML = html; return e; };
const dday = (start, end) => {
  const n = Math.round((Date.parse(start) - Date.parse(localDay())) / 86400000);
  return n > 0 ? 'D-' + n : localDay() <= end ? '여행 중' : '다녀왔어요';
};
const WD = ['일', '월', '화', '수', '목', '금', '토'];

/* ---------- 작은 도구 ---------- */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
const ls = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 무시 */ } },
};
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const newId = n => [...crypto.getRandomValues(new Uint32Array(n))].map(x => ABC[x % ABC.length]).join('');
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayName = d => { const x = new Date(d + 'T00:00:00Z'); return `${x.getUTCMonth() + 1}/${x.getUTCDate()} ${WD[x.getUTCDay()]}`; };
const colorOf = i => COLORS[((i % COLORS.length) + COLORS.length) % COLORS.length];
const link = (href, cls, ...kids) => h('a', { href, class: cls, target: '_blank', rel: 'noopener' }, ...kids);

let toastTimer;
sheet.addEventListener('close', () => { document.body.append(toastBox); sweepMaps(); });
function toast(msg, action, run) {
  clearTimeout(toastTimer);
  (sheet.open ? sheet : document.body).append(toastBox); // 입력 창이 열려 있으면 그 위에 보이게
  toastBox.replaceChildren(h('span', {}, msg), action ? h('button', { onclick: () => { toastBox.className = ''; run(); } }, action) : '');
  toastBox.className = 'on';
  toastTimer = setTimeout(() => { toastBox.className = ''; }, action ? 7000 : 3000);
}

/* ---------- 상태 ---------- */
const S = { id: null, trip: null, tab: null, needBook: false, online: navigator.onLine !== false, me: null, loaded: false };
let uid = ls.get('uid');
if (!uid) { uid = newId(12); ls.set('uid', uid); }
let store, stopTrip = () => {}, stopPresence = () => {};
let ui = null;

// 끊긴 동안에는 보기만 한다. 끊긴 채 고친 내용은 창을 닫으면 사라지고 친구 것과 엇갈릴 수 있어서다.
function offline(typing) {
  if (S.online) return false;
  toast(typing ? '아직 오프라인이에요. 이 창을 그대로 두고, 연결된 뒤 다시 눌러주세요.' : '오프라인이라 지금은 볼 수만 있어요. 연결되면 최신 일정으로 맞춘 뒤 고칠 수 있어요.');
  return true;
}
let linked = false, netTimer;
function checkNet() {
  clearTimeout(netTimer);
  if (linked) setOnline(true);
  else if (navigator.onLine === false) setOnline(false);
  else netTimer = setTimeout(() => { if (!document.hidden) setOnline(false); }, 4000); // 화면을 다시 켤 때 잠깐 끊기는 것은 알리지 않는다
}
const NO_COPY = '인터넷이 끊겼고, 이 기기에 저장된 일정이 없어요. 연결되면 자동으로 열려요.';
function setOnline(on) {
  if (S.online === on) return;
  S.online = on;
  if (ui && S.trip) { if (on) toast('다시 연결됐어요. 최신 일정으로 맞췄어요.'); renderTrip(); }
  else if (!on) { const p = app.querySelector('.lead.wait'); if (p) p.textContent = NO_COPY; }
}
const banner = () => {
  const at = syncedAt(S.id), d = new Date(at);
  return '오프라인 모드' + (at ? ` · 마지막 동기화 ${localDay(d) === localDay() ? '오늘' : `${d.getMonth() + 1}/${d.getDate()}`} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '');
};
// 연결된 채 보고 있는 동안은 화면이 곧 최신이므로 시각을 계속 새로 적는다
setInterval(() => { if (linked && S.loaded && S.trip && !document.hidden && navigator.onLine !== false) stampSync(S.id); }, 20000);

const save = patch => offline() ? Promise.resolve() : store.update(S.id, patch).catch(() => toast('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'));
const days = () => dateList(S.trip.meta.start, S.trip.meta.end);
const entries = o => Object.entries(o || {}).map(([id, v]) => ({ id, ...v }));
const wishItems = () => { const d = days(); return entries(S.trip.items).filter(i => !d.includes(i.day)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)); };

// '예약필요'만 보기를 켜면 목록과 지도에 같은 곳만 남긴다
const wishShown = () => wishItems().filter(i => !S.needBook || TAGS[i.tag]);

function near() {
  const pts = entries(S.trip?.items).concat(entries(S.trip?.bookings).filter(b => b.type !== 'flight')).filter(hasPos);
  if (hasPos(S.trip?.meta)) return S.trip.meta;
  return pts[0] || (S.trip?.meta ? weatherSpot(S.trip, S.trip.meta.start) : null);
}

/* ---------- 첫 화면 ---------- */
function renderHome() {
  document.title = '같이 짜는 여행 일정';
  ui = null;
  const recent = ls.get('recent', []);
  const today = localDay();
  const f = {
    title: h('input', { id: 'f-title', maxLength: 60, required: true, placeholder: '예: 오사카 먹방 여행' }),
    city: h('input', { id: 'f-city', maxLength: 60, placeholder: '예: 오사카' }),
    start: h('input', { id: 'f-start', type: 'date', required: true, value: today }),
    end: h('input', { id: 'f-end', type: 'date', required: true, value: today }),
  };
  f.start.addEventListener('change', () => { if (f.end.value < f.start.value) f.end.value = f.start.value; });
  const btn = h('button', { class: 'btn main wide' }, '일정 만들기');
  const form = h('form', {
    class: 'card form', onsubmit: async e => {
      e.preventDefault();
      if (f.end.value < f.start.value) return toast('돌아오는 날이 출발일보다 빨라요.');
      if (!S.online) return toast('인터넷에 연결된 뒤 만들 수 있어요.');
      btn.disabled = true;
      const meta = { title: f.title.value.trim() || '우리 여행', start: f.start.value, end: f.end.value, city: f.city.value.trim() };
      if (meta.city) {
        try { const [p] = await searchPlaces(meta.city); if (p) { meta.lat = p.lat; meta.lng = p.lng; } } catch { /* 위치 없이 진행 */ }
      }
      const id = newId(22);
      try { await store.create(id, { meta }); location.hash = 't=' + id; }
      catch { btn.disabled = false; toast('만들지 못했어요. 인터넷 연결을 확인해 주세요.'); }
    },
  },
  h('h2', {}, '새 여행 만들기'),
  h('label', { for: 'f-title' }, '여행 이름'), f.title,
  h('label', { for: 'f-city' }, '여행지'), f.city,
  h('div', { class: 'two' },
    h('div', {}, h('label', { for: 'f-start' }, '가는 날'), f.start),
    h('div', {}, h('label', { for: 'f-end' }, '오는 날'), f.end)),
  btn);
  app.replaceChildren(h('main', { class: 'home' },
    h('div', { class: 'hero' }, h('h1', {}, '이번엔', h('br'), '어디로 갈까요?'),
      h('p', { class: 'lead' }, '링크 하나로 친구들과 같이 짜는 여행 일정')),
    recent.length ? h('section', { class: 'recent' }, h('h2', {}, '내 여행'),
      recent.map((r, i) => h('div', { class: 'triprow' }, h('a', { href: '#t=' + r.id, class: 'trip', style: `--c:${colorOf(i)}` },
      h('span', { class: 'tripic' }, ic('plane')), h('span', { class: 'tripname' }, h('b', {}, r.title), h('small', {}, `${dayName(r.start)} – ${dayName(r.end)}`)), h('em', {}, dday(r.start, r.end))),
      h('button', { type: 'button', class: 'x', 'aria-label': `${r.title} 목록에서 빼기`, title: '목록에서 빼기', onclick: () => {
        ls.set('recent', ls.get('recent', []).filter(x => x.id !== r.id)); renderHome();
        toast(`'${r.title}' 목록에서 뺐어요. 여행은 지워지지 않아요.`, '되돌리기', () => { ls.set('recent', recent); if (!S.id) renderHome(); });
      } }, '×')))) : null,
    h('form', {
      class: 'join', onsubmit: e => {
        e.preventDefault();
        const id = e.target.elements[0].value.match(/#t=([A-Za-z0-9]{22})(?![A-Za-z0-9])/)?.[1];
        if (id) location.hash = 't=' + id; else toast('친구 초대 링크를 통째로 붙여넣어 주세요.');
      },
    }, h('label', { for: 'f-join' }, '친구가 만든 여행이 있나요?'), h('div', { class: 'searchbar' }, h('input', { id: 'f-join', placeholder: '받은 초대 링크 붙여넣기' }), h('button', { class: 'btn' }, '들어가기')),
    h('p', { class: 'hint' }, '새로 만들면 친구와 따로 보여요. 같이 짜려면 한 사람만 만들고 링크로 초대하세요.')),
    form,
    store.mode === 'local' ? h('p', { class: 'notice' }, '체험 모드예요. 지금은 이 기기에만 저장되고 친구와 공유되지 않아요.') : null));
}

// 이 여행에 이미 나온 이름들. 폰과 PC에서 같은 이름을 고르게 해 한 사람으로 이어준다
function tripNames() {
  const t = S.trip || {}, by = k => entries(t[k]).map(x => x.by);
  return [...new Set([...entries(t.mates).map(m => m.name), ...Object.values(t.online || {}), ...by('items'), ...by('diary'), ...by('costs')].filter(Boolean).map(String))];
}
function setMe(name) {
  S.me = name;
  ls.set('me', name);
  if (S.id) ls.set('me@' + S.id, name);
  navigator.storage?.persist?.().catch(() => {}); // 브라우저가 저장한 이름을 함부로 지우지 않게 부탁한다
}
// 함께 가는 사람이 정해져 있으면 그중에서 고르기만 하고, 아니면 직접 적는다
function askName(then) {
  const people = entries(S.trip?.mates).filter(m => m.name).sort((a, b) => (a.at || 0) - (b.at || 0));
  if (people.length) return pickName(people, then);
  const known = tripNames().filter(n => n !== S.me).slice(0, 12);
  const input = h('input', { id: 'f-me', maxLength: 12, required: true, placeholder: '예: 민지', value: S.me || '' });
  openSheet('이름을 알려주세요', [
    h('p', { class: 'hint' }, '친구들에게 보일 이름이에요. 가입은 필요 없고, 이 기기에서는 한 번만 적으면 돼요.'),
    known.length ? h('p', { class: 'hint' }, '다른 기기에서 이미 이름을 정했다면 아래에서 골라주세요.') : null,
    known.length ? h('div', { class: 'chips names' }, known.map(n => h('button', { type: 'button', onclick: () => { input.value = n; } }, n))) : null,
    h('label', { for: 'f-me' }, '이름'), input], '시작하기', () => {
    if (!input.value.trim()) return false;
    setMe(input.value.trim());
    then();
  });
}
function pickName(people, then) {
  const left = people.filter(m => !m.in && m.name !== S.me), rest = people.filter(m => !left.includes(m));
  let name = '';
  const chip = m => h('button', { type: 'button', 'aria-pressed': 'false', onclick: e => {
    name = m.name;
    for (const b of sheet.querySelectorAll('.names button')) { const on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  } }, m.name);
  const old = h('div', { class: 'chips names' }, rest.map(chip));
  old.hidden = left.length > 0;
  openSheet('누구세요?', [h('p', { class: 'hint' }, '이름을 한 번만 고르면 이 기기가 기억해요.'),
    left.length ? h('div', { class: 'chips names big' }, left.map(chip)) : null,
    left.length && rest.length ? h('button', { type: 'button', class: 'textbtn', onclick: e => { old.hidden = false; e.currentTarget.remove(); } }, '다른 기기에서 이미 들어왔어요') : null,
    old], '시작하기', () => {
    if (!name) { toast('이름을 골라주세요.'); return false; }
    setMe(name);
    then();
  });
}

/* ---------- 여행 화면 ---------- */
function openTrip(id) {
  stopTrip(); stopPresence();
  Object.assign(S, { id, trip: null, tab: null, loaded: false, needBook: false });
  ui = null;
  app.replaceChildren(h('main', { class: 'home' }, h('p', { class: 'lead wait' }, S.online ? '일정을 불러오는 중이에요…' : NO_COPY)));
  const got = (trip, cached) => {
    if (S.id !== id) return;
    if (!trip?.meta?.start) {
      if (cached) return;
      if (S.trip) return;
      app.replaceChildren(h('main', { class: 'home' }, h('h1', {}, '일정을 찾을 수 없어요'),
        h('p', { class: 'lead' }, '링크가 잘렸을 수 있어요. 친구에게 링크를 다시 받아주세요.'), h('a', { href: '#', class: 'btn main' }, '처음으로')));
      return;
    }
    S.trip = tidyNames(trip);
    if (!S.loaded) S.me = ls.get('me@' + id) || ls.get('me');
    if (!cached) {
      // 친구가 내 이름을 고치거나 합쳤으면 이 기기도 다시 묻지 않고 새 이름을 쓴다
      const now = realName(trip.mates, S.me), changed = now !== S.me;
      if (changed) setMe(now);
      if (!S.loaded) {
        S.loaded = true;
        const people = entries(trip.mates).filter(m => m.name);
        if (S.me && (!people.length || people.some(m => m.name === S.me))) join(); else setTimeout(() => S.id === id && askName(join));
      } else if (changed) join();
    }
    const m = trip.meta;
    ls.set('recent', [{ id, title: m.title, start: m.start, end: m.end }, ...ls.get('recent', []).filter(r => r.id !== id)].slice(0, 12));
    if (!S.tab) { const t = localDay(); S.tab = days().includes(t) ? t : days()[0]; }
    renderTrip();
  };
  const join = () => {
    stopPresence(); stopPresence = store.presence(id, uid, S.me);
    ls.set('me@' + id, S.me);
    const mine = entries(S.trip.mates).find(m => m.name === S.me);
    if (mine && !mine.in) setTimeout(() => S.id === id && save({ [`mates/${mine.id}/in`]: true })); // 이미 들어온 이름은 다음 친구에게 먼저 보여주지 않는다
  };
  S.join = join;
  const old = readCache(id);
  if (old) got(old, true);
  stopTrip = store.subscribe(id, t => got(t, false), e => (S.id !== id ? null : /permission/i.test(e?.code || e?.message || '') ? askPassword(id) : toast('일정을 불러오지 못했어요.'))) || (() => {});
}

// 잠긴 여행: 비밀번호를 맞게 넣어야 데이터베이스가 일정을 내준다
function askPassword(id) {
  stopTrip(); stopPresence(); stopTrip = stopPresence = () => {};
  dropCache(id);
  S.trip = null; ui = null;
  if (sheet.open) sheet.close();
  document.title = '비밀번호가 필요해요';
  const input = h('input', { id: 'f-pw', type: 'password', required: true, maxLength: 60, autocomplete: 'current-password', placeholder: '비밀번호' });
  const msg = h('p', { class: 'hint warn', role: 'alert' });
  const btn = h('button', { class: 'btn main wide' }, '일정 열기');
  app.replaceChildren(h('main', { class: 'home gate' }, h('span', { class: 'gateic' }, ic('lock')),
    h('h1', {}, '우리끼리만 보는', h('br'), '여행이에요'), h('p', { class: 'lead' }, '초대한 친구에게 받은 비밀번호를 넣어주세요. 이 기기에서는 한 번만 넣으면 돼요.'),
    h('form', {
      class: 'form', onsubmit: async e => {
        e.preventDefault();
        btn.disabled = true; msg.textContent = '';
        try { await store.enter(id, input.value); if (S.id === id) openTrip(id); }
        catch (err) { btn.disabled = false; msg.textContent = lockError(err, '비밀번호가 맞지 않아요.'); input.select(); }
      },
    }, h('label', { for: 'f-pw' }, '비밀번호'), input, msg, btn), h('a', { href: '#', class: 'hint' }, '처음으로')));
  input.focus();
}

function lockError(e, denied) {
  const s = `${e?.code || ''} ${e?.message || ''}`;
  if (/permission/i.test(s)) return denied;
  if (/operation-not-allowed|admin-restricted|configuration-not-found/.test(s)) return '아직 Firebase에서 익명 로그인이 켜져 있지 않아요.';
  if (/network/i.test(s)) return '인터넷 연결을 확인해 주세요.';
  return '지금은 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}

function editLock() {
  if (store.mode === 'local') return toast('체험 모드에서는 비밀번호를 걸 수 없어요.');
  const locked = !!S.trip.meta.locked, id = S.id;
  const pw = h('input', { type: 'text', required: true, minLength: 6, maxLength: 60, autocomplete: 'off', placeholder: '6자 이상' });
  const run = async (job, done) => {
    toast('처리하는 중이에요…');
    try { await job(); toast(done); } catch (e) { console.error(e); toast(lockError(e, 'Firebase 규칙을 새 내용으로 게시해야 쓸 수 있어요.')); }
  };
  openSheet(locked ? '비밀번호 바꾸기' : '비밀번호로 잠그기', [
    h('p', { class: 'hint' }, locked ? '바꾸면 나를 뺀 모두가 새 비밀번호를 다시 넣어야 해요. 링크가 새어 나갔을 때 쓰세요.'
      : '링크를 알아도 비밀번호가 없으면 일정을 볼 수도, 고칠 수도 없어요.'),
    field(locked ? '새 비밀번호' : '비밀번호', pw),
    h('p', { class: 'hint' }, '잊어버리면 찾을 수 없으니 친구들과 꼭 공유해 두세요. 다른 곳에서 쓰는 비밀번호는 쓰지 마세요.'),
  ], locked ? '바꾸기' : '잠그기', () => {
    if (pw.value.trim().length < 6) { toast('비밀번호는 6자 이상으로 적어주세요.'); return false; }
    run(() => store.lock(id, pw.value), locked ? '비밀번호를 바꿨어요.' : '잠갔어요. 친구들에게 비밀번호를 알려주세요.');
  });
  if (locked) sheet.querySelector('.sheetfoot').prepend(h('button', { type: 'button', class: 'btn del', onclick: () => { sheet.close(); run(() => store.unlock(id), '잠금을 풀었어요. 이제 링크만 있으면 볼 수 있어요.'); } }, '잠금 풀기'));
}

function buildTrip() {
  ui = {
    title: h('button', { class: 'title', onclick: editTrip }),
    people: h('div', { class: 'people' }),
    offline: h('div', { class: 'offline', role: 'status', hidden: true }),
    tabs: h('nav', { class: 'tabs', 'aria-label': '날짜' }),
    mapEl: h('div', { class: 'map' }),
    list: h('section', { class: 'list' }),
    nav: h('nav', { class: 'bottom', 'aria-label': '메뉴' }), planTab: null, extraKey: '',
    layer: null, fitKey: '', sortable: null,
  };
  const locBtn = h('button', { class: 'round', title: '내 위치', 'aria-label': '내 위치 보기', onclick: locate }, ic('me'));
  const bigBtn = h('button', {
    class: 'round big', title: '지도 크게', 'aria-label': '지도 크게 보기', onclick: () => {
      document.body.classList.toggle('bigmap');
      setTimeout(() => { ui.map.invalidateSize(); ui.fitKey = ''; drawMap(); }, 60);
    },
  }, ic('big'));
  app.replaceChildren(ui.page = h('div', { class: 'trip-page' },
    h('header', {}, h('a', { href: '#', class: 'back', 'aria-label': '처음으로' }, ic('back')), ui.title, ui.people, h('button', { class: 'share', onclick: share }, ic('invite'), '친구 초대')),
    ui.offline, ui.tabs,
    h('div', { class: 'body' }, h('div', { class: 'mapwrap' }, ui.mapEl, h('div', { class: 'mapbtns' }, bigBtn, locBtn)), ui.list), ui.nav));
  ui.map = makeMap(ui.mapEl);
  ui.layer = L.layerGroup().addTo(ui.map);
  const c = near();
  ui.map.setView(c ? [c.lat, c.lng] : [36.5, 131], c ? 12 : 5);
}

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const loadScript = src => new Promise((ok, no) => document.head.append(h('script', { src, onload: ok, onerror: () => no(new Error(src)) })));
let mapStyle;
// 글자를 한국어로 그리는 지도. 라이브러리가 커서 지도를 처음 열 때만 받는다.
function koreanMap() {
  mapStyle ||= (async () => {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('webgl2 없음');
    const json = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
    const got = Promise.all([json('map-style.json'), json('https://tiles.openfreemap.org/planet')]);
    got.catch(() => {});
    await loadScript('lib/maplibre-gl.js');
    await loadScript('lib/leaflet-maplibre-gl.js');
    const [style, planet] = await got;
    maplibregl.addProtocol('ko', async (req, abort) => {
      const r = await fetch(req.url.replace('ko://', 'https://'), { signal: abort.signal });
      if (!r.ok) throw new Error('지도 조각 ' + r.status);
      const data = await r.arrayBuffer(), [z, x, y] = req.url.match(/(\d+)\/(\d+)\/(\d+)\.pbf/).slice(1).map(Number);
      if (!inJapan(z, x, y)) return { data };
      try { return { data: koreanTile(new Uint8Array(data)).buffer }; } catch (e) { console.warn(e); return { data }; }
    });
    style.sources.openmaptiles = { type: 'vector', tiles: planet.tiles.map(t => t.replace('https://', 'ko://')), minzoom: planet.minzoom, maxzoom: planet.maxzoom };
    return style;
  })();
  mapStyle.catch(() => { mapStyle = null; });
  return mapStyle;
}

// 브라우저가 동시에 열 수 있는 지도 수에 한도가 있어, 안 보이게 된 지도는 바로 치운다
const maps = new Map();
function sweepMaps() {
  for (const [m, el] of maps) if (!el.isConnected || (sheet.contains(el) && !sheet.open)) { maps.delete(m); m.remove(); }
}

function makeMap(el) {
  sweepMaps();
  const m = L.map(el, { zoomControl: false });
  maps.set(m, el);
  m.setMaxZoom(19);
  m.attributionControl.setPrefix('');
  const paint = () => koreanMap().then(style => {
    if (!el.isConnected || !m.getPane('tilePane')) return;
    const gl = L.maplibreGL({ style, localIdeographFontFamily: '"LINE Seed KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif', attributionControl: false }).addTo(m);
    m.attributionControl.addAttribution('<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> ' + OSM);
    return gl;
  }).catch(e => {
    console.warn(e);
    // 끊겨서 못 받은 것이면 연결된 뒤 다시 그린다
    if (navigator.onLine === false) return addEventListener('online', () => setTimeout(() => { if (el.isConnected && m.getPane('tilePane')) paint(); }, 1500), { once: true });
    // 그래픽 기능이 없는 기기에서는 현지어 그림 지도라도 보여준다
    if (m.getPane('tilePane')) L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM }).addTo(m);
  });
  paint();
  return m;
}

/* ---------- 날씨 ---------- */
// 날짜별로 받아둔 날씨. 아직 없으면 받아온 뒤 화면을 다시 그린다.
const skies = new Map();
// 여행지를 공항으로만 알 때는 바다 위 공항 대신 시내 날씨를 본다. 찾은 위치는 기기에 기억한다.
async function inTown(spot) {
  if (!spot.airport || !spot.name) return spot;
  const known = ls.get('towns', {});
  if (!known[spot.name]) {
    const p = (await searchPlaces(spot.name).catch(() => [])).find(x => distKm(x, spot) < 100);
    if (!p) return spot;
    known[spot.name] = [p.lat, p.lng];
    ls.set('towns', { ...ls.get('towns', {}), ...known });
  }
  const [lat, lng] = known[spot.name];
  return { lat, lng, name: spot.name };
}
let skyTimer;
const towns = new Map();
const town = spot => { const k = spot.name + spot.lat; if (!towns.has(k)) towns.set(k, inTown(spot)); return towns.get(k); };
function weather(day) {
  const spot = weatherSpot(S.trip, day);
  if (!spot) return null;
  const key = `${day}|${spot.lat.toFixed(1)}|${spot.lng.toFixed(1)}`, old = skies.get(key);
  if (!old || Date.now() - old.at > 3600e3) {
    skies.set(key, { at: Date.now(), w: old?.w || null, spot });
    town(spot).then(at => weatherFor(at, day, localDay())).then(w => {
      if (!w) return;
      skies.set(key, { at: Date.now(), w, spot });
      clearTimeout(skyTimer);
      skyTimer = setTimeout(() => { if (ui && S.trip && !ui.dragging) renderTrip(); }, 120);
    }).catch(e => { console.warn(e); skies.set(key, { at: Date.now() - 3540e3, w: old?.w || null, spot }); });
  }
  return skies.get(key).w;
}
const skyMini = w => h('span', { class: 'sky' }, w.past ? '작년 ' : icRaw(skyIcon(sky(w.code)[0])), `${w.max}°`);
const skyChip = (day, w) => w && h('button', { class: 'skychip', 'aria-label': `${dayName(day)} 날씨 자세히 보기`, onclick: () => showWeather(day) },
  w.past ? h('i', {}, '작년') : icRaw(skyIcon(sky(w.code)[0])), h('b', {}, `${w.max}°`), h('span', {}, `${w.min}°`));

function showWeather(first) {
  const ds = days(), body = h('div', { class: 'wx' });
  const draw = day => {
    const w = weather(day), spot = weatherSpot(S.trip, day), place = spot?.name || S.trip.meta.city || '';
    const pick = h('div', { class: 'wxdays' }, ds.map(d => { const x = weather(d); return h('button', { type: 'button', class: d === day ? 'on' : '', 'aria-pressed': String(d === day), onclick: () => draw(d) }, h('small', {}, dayName(d)), x ? (x.past ? h('i', {}, '작년') : icRaw(skyIcon(sky(x.code)[0]))) : h('i', {}, '–'), h('b', {}, x ? `${x.max}°` : ''), h('span', {}, x ? `${x.min}°` : '')); }));
    const fact = (k, v) => h('div', {}, h('small', {}, k), h('b', {}, v));
    const now = !w ? h('p', { class: 'hint' }, '이 날짜의 날씨는 아직 알 수 없어요.')
      : w.past ? [h('div', { class: 'wxnow' }, h('div', {}, h('b', {}, `${w.max}° / ${w.min}°`), h('span', {}, `작년 같은 날 (${w.past.replaceAll('-', '.')}) 기록`))),
        h('p', { class: 'hint' }, `예보는 약 2주 전부터 나와요. 그때까지는 작년 기온을 참고해 옷을 챙기세요. ${w.sum >= 1 ? `작년 이날은 비나 눈이 ${Math.round(w.sum)}mm 왔어요.` : '작년 이날은 비가 거의 없었어요.'}`)]
        : [h('div', { class: 'wxnow' }, icRaw(skyIcon(sky(w.code)[0])), h('div', {}, h('b', {}, `${w.max}° / ${w.min}°`), h('span', {}, [sky(w.code)[1], place].filter(Boolean).join(' · ')))),
          h('div', { class: 'wxfacts' }, fact('낮 비·눈 확률', `${w.pop}%`), fact('하루 강수량', `${w.sum}mm`), fact('최대 바람', `${Math.round(w.wind ?? 0)}m/s`), fact('해 뜸·짐', `${w.rise} · ${w.set}`)),
          w.dawn ? h('p', { class: 'hint dawn' }, '새벽에는 비나 눈이 올 수 있어요.') : null,
          h('div', { class: 'wxhours' }, w.hours.filter(x => x.hour >= 6 && Number.isFinite(x.temp)).map(x => { const night = `${String(x.hour).padStart(2, '0')}:00` < w.rise || `${String(x.hour).padStart(2, '0')}:00` >= w.set; return h('div', {}, h('small', {}, `${x.hour}시`), icRaw(skyIcon(sky(x.code, night)[0])), h('b', {}, `${Math.round(x.temp)}°`), h('span', {}, x.pop >= 10 ? `${x.pop}%` : '')); })),
          day > localDay(new Date(Date.now() + 7 * 864e5)) ? h('p', { class: 'hint' }, '일주일 넘게 남은 예보라 바뀔 수 있어요. 출발 전에 다시 확인하세요.') : null];
    const x = body.querySelector('.wxdays')?.scrollLeft;
    body.replaceChildren(pick, ...[now].flat().filter(Boolean), h('p', { class: 'hint src' }, '날씨 자료: ', link('https://open-meteo.com/', '', 'Open-Meteo.com')));
    if (x !== undefined) pick.scrollLeft = x; else requestAnimationFrame(() => { const on = pick.querySelector('.on'); if (on) pick.scrollLeft = on.offsetLeft - pick.offsetLeft - 40; });
  };
  draw(first);
  openSheet('날씨', [body], '닫기', () => {});
}

function renderTrip() {
  if (!ui) buildTrip();
  const { meta } = S.trip;
  document.title = meta.title;
  ui.title.replaceChildren(h('b', {}, meta.locked ? ic('lock') : null, meta.title), h('small', {}, `${dayName(meta.start)} – ${dayName(meta.end)}`, h('em', {}, dday(meta.start, meta.end))));
  const others = [...new Set(Object.entries(S.trip.online || {}).filter(([id, n]) => id !== uid && n !== S.me).map(([, n]) => String(n)))]; // 같은 이름은 기기가 달라도 한 사람
  ui.people.replaceChildren(...others.slice(0, 4).map(n => h('span', { title: n + ' 보는 중' }, [...n].length > 4 ? [...n].slice(0, 3).join('') + '…' : n)));
  ui.offline.hidden = S.online;
  if (!S.online) ui.offline.replaceChildren(h('b', {}, banner()), h('span', {}, '보기만 가능'));

  const ds = days();
  if (!['all', 'wish', 'book', 'money', 'diary'].includes(S.tab) && !ds.includes(S.tab)) S.tab = ds[0];
  const plan = !['book', 'money', 'diary'].includes(S.tab), wide = ['money', 'diary'].includes(S.tab);
  if (plan) ui.planTab = S.tab;
  const today = localDay();
  const tab = (id, a, b, color, w) => h('button', {
    class: 'tab' + (S.tab === id ? ' on' : ''), 'aria-pressed': String(S.tab === id), style: color ? `--c:${color}` : '',
    onclick: () => { S.tab = id; ui.fitKey = ''; renderTrip(); ui.list.scrollTop = 0; },
  }, h('b', {}, a), b ? h('small', {}, b, w ? skyMini(w) : null) : null);
  const wish = wishItems().length;
  const x = ui.tabs.scrollLeft;
  ui.tabs.hidden = !plan;
  ui.nav.replaceChildren(...[['plan', '일정'], ['book', '예약', 'ticket'], ['money', '가계부·정산', 'won'], ['diary', '기록', 'note']].map(([id, t, i]) => { const on = id === 'plan' ? plan : S.tab === id; return h('button', { class: on ? 'on' : '', 'aria-current': on ? 'page' : null, onclick: () => { const to = id === 'plan' ? ui.planTab || days()[0] : id; if (to === S.tab) return; S.tab = to; ui.fitKey = ''; renderTrip(); ui.list.scrollTop = 0; } }, ic(i || id), t); }));
  ui.tabs.replaceChildren(tab('all', '전체', '한눈에'), tab('wish', '가고 싶은 곳', wish ? wish + '곳' : '날짜 미정'),
    ...ds.map((d, i) => tab(d, `${i + 1}일차`, dayName(d) + (d === today ? ' 오늘' : ''), colorOf(i), weather(d))));
  ui.tabs.scrollLeft = x;
  if (plan && ui.shownTab !== S.tab) {
    ui.shownTab = S.tab;
    const on = ui.tabs.querySelector('.on');
    ui.tabs.scrollLeft = on.offsetLeft - 60;
  }
  if (ui.dragging) return;
  ui.sortable?.destroy(); ui.sortable = null;
  const was = ui.page.classList.contains('nomap');
  ui.page.classList.toggle('nomap', wide);
  if (wide) {
    document.body.classList.remove('bigmap');
    // 내용이 그대로면 다시 그리지 않는다 (계산기에 적던 숫자, 넘기던 사진이 처음으로 돌아가지 않게)
    const t = S.trip, key = JSON.stringify([S.tab, meta, S.me, t.costs, t.pays, t.mates, t.rates, S.tab === 'diary' && [t.diary, t.items, t.bookings, ds.map(d => weather(d)?.code)], ui.extraTick, S.online]);
    if (key === ui.extraKey) return;
    ui.extraKey = key;
    ui.list.replaceChildren(extras[S.tab === 'money' ? 'ledger' : 'diary']());
    return;
  }
  ui.extraKey = '';
  if (was) { ui.map.invalidateSize(); ui.fitKey = ''; }
  if (S.tab === 'all') listAll(ds);
  else if (S.tab === 'wish') listWish();
  else if (S.tab === 'book') listBookings(ds);
  else listDay(S.tab, ds.indexOf(S.tab));
  drawMap();
}

/* ---------- 일정 줄 ---------- */
function rowText(r) {
  const b = r.booking;
  switch (r.kind) {
    case 'place': return { title: r.item.name, sub: r.item.memo };
    case 'dep': return { title: `${b.from?.name || '출발지'} 출발`, sub: [b.name, `${b.to?.name || '도착지'}행`, b.price, b.memo].filter(Boolean).join(' · ') };
    case 'arr': return { title: `${b.to?.name || '도착지'} 도착`, sub: [b.name, b.memo].filter(Boolean).join(' · ') };
    case 'in': return { title: b.name, sub: ['체크인', b.memo].filter(Boolean).join(' · ') };
    case 'out': return { title: b.name, sub: ['체크아웃', b.memo].filter(Boolean).join(' · ') };
    case 'base': return { title: b.name, sub: '숙소에서 출발' };
    default: return { title: b.name, sub: b.memo };
  }
}
const target = r => (r.kind === 'place' ? r.item : r.kind === 'dep' ? r.booking.from : r.kind === 'arr' ? r.booking.to : r.booking) || {};

/* ---------- 사진 ---------- */
const photosOf = o => Object.entries(o?.photos || {}).filter(([, t]) => isPhoto(t)).sort(([a], [b]) => (a < b ? -1 : 1));
const bigPhotos = new Map();

function photoStrip(o) {
  const ps = photosOf(o);
  return ps.length ? h('div', { class: 'photos' }, ps.map(([pid, t], i) => h('button', { type: 'button', 'aria-label': `사진 ${i + 1} 크게 보기`, onclick: () => viewPhotos(ps, i) }, h('img', { src: t, alt: '', loading: 'lazy' })))) : null;
}

function viewPhotos(ps, i) {
  const box = h('dialog', { class: 'viewer' }), img = h('img', { alt: '사진' }), msg = h('p', { role: 'status' }), id = S.id;
  const go = async n => {
    i = (n + ps.length) % ps.length;
    const [pid, thumb, ready] = ps[i];
    img.src = ready || bigPhotos.get(pid) || thumb;
    msg.textContent = ps.length > 1 ? `${i + 1} / ${ps.length}` : '';
    if (ready || bigPhotos.has(pid)) return;
    try {
      const big = await store.getPhoto(id, pid);
      if (!isPhoto(big)) throw new Error('사진 없음');
      bigPhotos.set(pid, big);
      if (ps[i][0] === pid) img.src = big;
    } catch (e) { console.warn(e); if (ps[i][0] === pid) msg.textContent = '큰 사진을 불러오지 못했어요.'; }
  };
  let x0 = null;
  img.addEventListener('pointerdown', e => { x0 = e.clientX; });
  img.addEventListener('pointerup', e => { const d = e.clientX - (x0 ?? e.clientX); x0 = null; if (Math.abs(d) > 40 && ps.length > 1) go(i + (d < 0 ? 1 : -1)); });
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  box.addEventListener('keydown', e => { if (ps.length > 1 && e.key === 'ArrowRight') go(i + 1); if (ps.length > 1 && e.key === 'ArrowLeft') go(i - 1); });
  box.addEventListener('close', () => box.remove());
  img.draggable = false;
  box.append(img, msg, h('button', { type: 'button', class: 'x', 'aria-label': '닫기', onclick: () => box.close() }, '×'),
    ...(ps.length > 1 ? [h('button', { type: 'button', class: 'prev', 'aria-label': '이전 사진', onclick: () => go(i - 1) }, '‹'), h('button', { type: 'button', class: 'next', 'aria-label': '다음 사진', onclick: () => go(i + 1) }, '›')] : []));
  document.body.append(box);
  box.showModal();
  go(i);
}

const MAX_PHOTOS = 8;
let pastePhotos = null;
document.addEventListener('paste', e => {
  const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
  if (files.length && sheet.open && pastePhotos?.(files)) e.preventDefault();
});

function photoField(o) {
  if (store.mode === 'local') return { el: null, commit() {} };
  const list = photosOf(o).map(([pid, thumb]) => ({ pid, thumb })), gone = [];
  let busy = 0;
  const grid = h('div', { class: 'photogrid' }), msg = h('p', { class: 'hint', role: 'status' });
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { add([...file.files]); file.value = ''; } });
  const draw = () => grid.replaceChildren(...list.map((p, i) => h('div', {},
    h('button', { type: 'button', 'aria-label': `사진 ${i + 1} 크게 보기`, onclick: () => viewPhotos(list.map(x => [x.pid, x.thumb, x.full]), i) }, h('img', { src: p.thumb, alt: '' })),
    h('button', { type: 'button', class: 'rm', 'aria-label': `사진 ${i + 1} 빼기`, onclick: () => { list.splice(list.indexOf(p), 1); if (!p.full) gone.push(p.pid); draw(); } }, '×'))),
  list.length < MAX_PHOTOS ? h('button', { type: 'button', class: 'addphoto', onclick: () => file.click() }, '+', h('small', {}, '사진')) : '');
  const add = files => {
    busy++;
    msg.textContent = '사진을 준비하는 중이에요…';
    return (async () => {
      let note = '';
      for (const f of files) {
        if (list.length >= MAX_PHOTOS) { note = `사진은 ${MAX_PHOTOS}장까지 넣을 수 있어요.`; break; }
        try { list.push({ pid: Date.now().toString(36) + newId(5), ...await shrink(f) }); draw(); }
        catch (e) { console.warn(e); note = '열 수 없는 사진이 있어요. 화면을 캡처해서 넣어보세요.'; }
      }
      busy--;
      msg.textContent = note;
    })();
  };
  const paste = async () => {
    try {
      const files = [];
      for (const it of await navigator.clipboard.read()) { const t = it.types.find(x => x.startsWith('image/')); if (t) files.push(await it.getType(t)); }
      if (files.length) add(files); else msg.textContent = '복사해 둔 사진이 없어요. 사진을 먼저 복사해 주세요.';
    } catch { msg.textContent = '붙여넣기를 허용하지 않았어요. 사진 버튼으로 골라주세요.'; }
  };
  draw();
  const el = h('div', { class: 'photobox' }, h('div', { class: 'photohead' }, h('span', {}, '사진'), navigator.clipboard?.read ? h('button', { type: 'button', class: 'btn', onclick: paste }, '붙여넣기') : null), grid, file, msg);
  pastePhotos = files => el.isConnected && (add(files), true);
  return {
    el,
    ready: () => !busy || (toast('사진을 준비하는 중이에요. 잠시만요.'), false),
    // 글을 먼저 저장한 뒤 부른다
    async commit(kind, id) {
      const trip = S.id, fresh = list.filter(p => p.full);
      if (gone.length) {
        save(Object.fromEntries(gone.map(p => [`${kind}/${id}/photos/${p}`, null])));
        store.dropPhotos(trip, gone).catch(e => console.warn(e));
      }
      if (!fresh.length) return;
      toast('사진을 올리는 중이에요…');
      try {
        for (const p of fresh) {
          if (S.id === trip && !S.trip?.[kind]?.[id]) return;
          await store.addPhoto(trip, `${kind}/${id}`, p.pid, p);
          bigPhotos.set(p.pid, p.full);
        }
        toast(`사진 ${fresh.length}장을 넣었어요.`);
      } catch (e) { console.error(e); toast(/permission/i.test(`${e?.code} ${e?.message}`) ? 'Firebase 규칙을 새 내용으로 게시해야 사진을 넣을 수 있어요.' : '사진을 올리지 못했어요. 인터넷 연결을 확인해 주세요.'); }
    },
  };
}

function badgesOf(item) {
  const list = placeBadges(item, days().includes(item.day) ? item.day : '');
  return [item.hours ? h('small', { class: 'hours' }, item.hours) : null, list.length ? h('span', { class: 'badges' }, list.map(b => h('span', { class: 'badge b-' + b.kind }, b.text))) : null, TAGS[item.tag] && item.bookMemo ? h('small', {}, '예약 메모: ' + item.bookMemo) : null];
}
function rowEl(r, n, color, drag, hotels) {
  const t = rowText(r), p = target(r);
  return h('li', { class: 'row' + (r.src === 'booking' ? ' booked' : ''), 'data-key': r.key, style: `--c:${color}` },
    r.src === 'booking' || n ? h('span', { class: 'num' }, r.src === 'booking' ? icRaw(rowIcon(r)) : String(n)) : null,
    h('div', { class: 'place' },
      h('button', { class: 'what', onclick: () => (r.src === 'item' ? editPlace(r.item) : editBooking(r.booking)) },
        r.time ? h('time', {}, r.time) : null, h('b', {}, t.title || '이름 없음'), t.sub ? h('small', {}, t.sub) : null, r.src === 'item' ? badgesOf(r.item) : null, r.src === 'item' && !hasPos(p) ? h('em', { class: 'nopin' }, '지도 핀 없음 · 눌러서 위치 넣기') : null),
      hasPos(p) ? link(gmapDir(p), 'go', ic('go'), '길찾기')
        : p.gurl || r.kind === 'place' || (r.booking?.type === 'move' && p.name) ? link(gmapPlace(p, r.kind === 'place' ? t.title : p.name || t.title), 'go', ic('pin'), '구글맵') : null,
      r.src === 'item' && r.item.by && (S.tab === 'wish' || r.item.by !== S.me) ? h('span', { class: 'by' }, r.item.by) : null,
      drag ? h('button', { class: 'grip', 'aria-label': '끌어서 순서 바꾸기', title: '끌어서 순서 바꾸기' }, '⠿') : null,
      ['place', 'dep', 'in', 'etc'].includes(r.kind) ? photoStrip(r.src === 'item' ? r.item : r.booking) : null,
      hotels ? stayDistances(r.item, hotels) : null));
}

function listDay(day, idx) {
  const rows = composeDay(S.trip, day), color = colorOf(idx);
  const ul = h('ul', { class: 'rows' });
  let n = 0;
  rows.forEach((r, i) => {
    const li = rowEl(r, r.src === 'item' ? ++n : 0, color, S.online);
    const next = rows[i + 1], fly = r.kind === 'dep' && next?.kind === 'arr';
    if (fly && r.id === next.id && r.booking.type === 'move' && duration(r.time, next.time)) li.append(h('span', { class: 'leg' }, `${modeOf(r.booking)[0]} `, h('b', {}, duration(r.time, next.time))));
    if (next && hasPos(r) && hasPos(next)) {
      const km = distKm(r, next);
      if (!fly && km > 0.03) li.append(link(gmapDir(next, r), 'leg', '직선 ', h('b', {}, fmtDist(km)), h('span', {}, '구간 길찾기')));
    }
    ul.append(li);
  });
  const routes = gmapRoutes(mainSegment(rows));
  const stay = entries(S.trip.bookings).find(b => b.type === 'stay' && b.inDate <= day && day < b.outDate);
  ui.list.replaceChildren(
    h('div', { class: 'dayhead2', style: `--c:${color}` }, h('h2', {}, `${idx + 1}일차`), h('span', {}, dayName(day)), skyChip(day, weather(day)),
      h('div', { class: 'sorts' },
        rows.length > 2 ? h('button', { onclick: () => resort(day, sortByDistance, '가까운 순서로 정리했어요.') }, '거리순') : null,
        rows.some(r => r.time) && rows.length > 1 ? h('button', { onclick: () => resort(day, sortByTime, '시간 순서로 정리했어요.') }, '시간순') : null)),
    rows.length ? ul : h('div', { class: 'empty' }, h('b', {}, '아직 비어 있어요'), h('p', {}, '가고 싶은 장소를 추가하면 지도에 동선이 그려져요.')),
    h('div', { class: 'adds' }, h('button', { class: 'btn', onclick: () => editPlace({ day }) }, '장소 추가'), h('button', { class: 'btn', onclick: () => editBooking({ date: day }) }, '예약 추가')),
    routes.length || (stay && hasPos(stay)) ? h('div', { class: 'routes' },
      routes.map((u, i) => link(u, 'btn main', routes.length > 1 ? `구글맵으로 동선 보기 ${i + 1}` : '구글맵으로 하루 동선 보기')),
      stay && hasPos(stay) ? link(gmapDir(stay), 'btn', '숙소로 돌아가기') : null) : '');
  if (rows.length > 1 && S.online) {
    ui.sortable = window.Sortable.create(ul, {
      handle: '.grip', animation: 150, ghostClass: 'ghosted',
      onStart: () => { ui.dragging = true; },
      onEnd: e => {
        ui.dragging = false;
        // 끄는 사이 친구가 고쳤을 수 있으므로 화면의 앞뒤 줄을 기준으로 자리를 다시 찾는다
        const cur = composeDay(S.trip, day), key = e.item.dataset.key;
        const rest = cur.filter(r => r.key !== key).map(r => r.key);
        const before = e.item.previousElementSibling?.dataset.key, after = e.item.nextElementSibling?.dataset.key;
        let to = before ? rest.indexOf(before) + 1 : 0;
        if (before && to === 0) to = after ? Math.max(0, rest.indexOf(after)) : rest.length;
        if (e.oldIndex !== e.newIndex && cur.some(r => r.key === key)) save(moveRow(cur, day, key, to));
        else renderTrip();
      },
    });
  }
}

function resort(day, fn, msg) {
  if (offline()) return;
  const rows = composeDay(S.trip, day), next = fn(rows);
  if (next.every((r, i) => r.key === rows[i].key)) return toast('이미 정리된 순서예요.');
  const undo = reorderPatch(rows, day);
  save(reorderPatch(next, day));
  toast(msg, '되돌리기', () => save(undo));
}

function listAll(ds) {
  ui.list.replaceChildren(...ds.map((d, i) => {
    const rows = composeDay(S.trip, d);
    let n = 0;
    return h('section', { class: 'daybox', style: `--c:${colorOf(i)}` },
      h('button', { class: 'dayhead', onclick: () => { S.tab = d; ui.fitKey = ''; renderTrip(); } }, h('b', {}, `${i + 1}일차`), dayName(d), weather(d) ? skyMini(weather(d)) : null, h('em', {}, '열기 ›')),
      rows.length ? h('ul', { class: 'rows' }, rows.map(r => rowEl(r, r.src === 'item' ? ++n : 0, colorOf(i), false))) : h('p', { class: 'hint' }, '일정 없음'));
  }));
}

// 예약해 둔 숙소들. 숙소마다 색을 달리해 지도 핀과 목록의 거리가 짝이 맞게 한다
const STAY_COLORS = ['#d9660a', '#8257e6', '#c2389f', '#0a9488'];
const stays = () => entries(S.trip.bookings).filter(b => b.type === 'stay' && hasPos(b)).sort((a, b) => (a.inDate || '').localeCompare(b.inDate || ''))
  .filter((b, i, all) => all.findIndex(x => distKm(x, b) < 0.05) === i).map((b, i) => ({ ...b, color: STAY_COLORS[i % STAY_COLORS.length] }));
function stayDistances(item, list) {
  if (!hasPos(item) || !list.length) return null;
  return h('div', { class: 'stayways' }, list.map(b => ({ b, km: distKm(b, item) })).sort((x, y) => x.km - y.km).filter((x, i) => i === 0 || x.km < 30).map(({ b, km }) => // 다른 도시 숙소는 빼고, 근처에 하나도 없으면 가장 가까운 곳만
    link(gmapDir(item, b), 'stayway', h('span', { class: 'sr' }, '숙소 '), h('i', { style: `--c:${b.color}` }, icRaw(BED)), h('span', { class: 'nm' }, b.name || '숙소'), h('b', {}, fmtDist(km)))));
}
function listWish() {
  const w = wishShown(), hotels = stays(), need = wishItems().filter(i => TAGS[i.tag]).length;
  ui.list.replaceChildren(
    h('div', { class: 'tools' }, h('button', { class: 'btn main', onclick: () => editPlace({}) }, '+ 장소'),
      h('button', { class: 'btn toggle' + (S.needBook ? ' on' : ''), 'aria-pressed': String(S.needBook), onclick: () => { S.needBook = !S.needBook; renderTrip(); } }, need ? `예약필요 ${need}` : '예약필요')),
    hotels.length ? h('div', { class: 'staykey' }, hotels.map(b => h('button', { type: 'button', style: `--c:${b.color}`, 'aria-label': `${b.name || '숙소'} 지도에서 보기`, onclick: () => ui.map.setView([b.lat, b.lng], 15) }, icRaw(BED), h('span', {}, b.name || '숙소')))) : '',
    w.length && hotels.length ? h('p', { class: 'hint stayhint' }, '숙소를 누르면 지도에서 보여요. 거리는 직선거리이고, 누르면 구글맵 길찾기가 열려요.') : '',
    w.length ? h('ul', { class: 'rows plain' }, w.map(i => rowEl({ key: 'p:' + i.id, src: 'item', kind: 'place', item: i, time: i.time }, 0, '#5b6472', false, hotels)))
      : S.needBook ? h('div', { class: 'empty' }, h('b', {}, '예약이 필요한 곳이 없어요'), h('p', {}, '장소를 눌러 예약필수나 사전티켓을 고르면 여기에 모여요.'))
      : h('div', { class: 'empty' }, h('b', {}, '가고 싶은 곳을 모아두세요'), h('p', {}, '날짜는 나중에 정해도 돼요. 장소를 눌러 날짜를 고르면 일정으로 옮겨져요.')));
}

const bookStart = b => (b.type === 'move' && !b.depDate ? '~' : b.type === 'flight' || b.type === 'move' ? b.depDate + (b.depTime || '') : b.type === 'stay' ? b.inDate + (b.inTime || '') : b.date + (b.time || '')) || '';
function listBookings(ds) {
  const bs = entries(S.trip.bookings).sort((a, b) => bookStart(a).localeCompare(bookStart(b)));
  const when = (d, t) => (d ? dayName(d) : '날짜 미정') + (t ? ' ' + t : '');
  const card = b => {
    const move = b.type === 'move', took = move && duration(b.depTime, b.arrTime);
    const out = !(move && !b.depDate) && ![b.depDate, b.arrDate, b.inDate, b.outDate, b.date].some(d => ds.includes(d));
    const body = move ? h('div', {}, h('div', { class: 'fly' }, h('div', {}, h('b', {}, b.from?.name || '출발지'), ' ', b.depTime || ''), h('i', {}), h('div', {}, h('b', {}, b.to?.name || '도착지'), ' ', b.arrTime || '')),
      h('div', { class: 'tags' }, h('span', {}, b.depDate ? dayName(b.depDate) : '후보 · 날짜 미정'), took ? h('span', {}, took) : null, b.price ? h('span', { class: 'price' }, b.price) : null))
      : b.type === 'flight'
      ? h('div', { class: 'fly' }, h('div', {}, h('b', {}, b.from?.name || '출발지'), when(b.depDate, b.depTime)), h('i', {}), h('div', {}, h('b', {}, b.to?.name || '도착지'), when(b.arrDate, b.arrTime)))
      : b.type === 'stay' ? h('p', {}, `체크인 ${when(b.inDate, b.inTime)}`, h('br'), `체크아웃 ${when(b.outDate, b.outTime)}`)
        : h('p', {}, when(b.date, b.time));
    const to = b.type === 'flight' || move ? b.from || {} : b;
    return h('article', { class: 'book' },
      h('button', { class: 'what', onclick: () => editBooking(b) }, h('b', { class: 'bname' }, move ? icRaw(modeOf(b)[1]) : ic(b.type === 'flight' ? 'plane' : b.type === 'stay' ? 'bed' : 'ticket'), b.name || (move ? modeOf(b)[0] : '항공편')), body,
        b.memo ? h('small', {}, b.memo) : null, out ? h('small', { class: 'warn' }, '여행 기간 밖의 예약이라 일정에는 보이지 않아요.') : null),
      hasPos(to) ? link(gmapDir(to), 'go', b.type === 'flight' ? '공항 길찾기' : '길찾기') : move && to.name ? link(gmapPlace(to, to.name), 'go', '구글맵') : null, move && safeUrl(b.url) ? link(b.url, 'buy', '예매 페이지 열기') : null, photoStrip(b));
  };
  ui.list.replaceChildren(
    h('div', { class: 'tools' }, ...[['flight', '+ 항공'], ['move', '+ 교통'], ['stay', '+ 숙소'], ['etc', '+ 식당·티켓']].map(([type, t]) => h('button', { class: 'btn', onclick: () => editBooking({ type }) }, t))),
    ...(bs.length ? bs.map(card) : [h('div', { class: 'empty' }, h('b', {}, '예약한 내용을 넣어두세요'), h('p', {}, '항공권과 숙소를 넣으면 해당 날짜 일정과 지도에 자동으로 나타나요.'))]));
}

/* ---------- 지도 ---------- */
function drawMap() {
  const layer = ui.layer;
  layer.clearLayers();
  const ds = days();
  let fit = [];
  const mark = (r, label, color, title, stay) => {
    const icon = stay ? L.divIcon({ className: '', html: h('div', { class: 'staypin', style: `--c:${color}` }, icRaw(BED), h('span', {}, title)), iconSize: [38, 38], iconAnchor: [19, 19] }) : L.divIcon({ className: '', html: `<div class="pin${typeof label === 'number' ? '' : label === HEART ? ' heartpin' : ' booked'}" style="--c:${color}">${label}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
    const p = target(r);
    L.marker([r.lat, r.lng], { icon, title, alt: title, zIndexOffset: stay ? 500 : 0 }).addTo(layer)
      .bindPopup(h('div', { class: 'pop' }, h('b', {}, title), r.time ? h('span', {}, r.time) : null,
        h('div', {}, link(gmapDir(p), 'btn main', '길찾기'), link(gmapPlace(p, title), 'btn', '장소 정보'))));
  };
  const day = (d, i) => {
    const rows = composeDay(S.trip, d), color = colorOf(i);
    let n = 0;
    for (const r of rows) {
      const label = r.src === 'item' ? ++n : rowIcon(r);
      if (hasPos(r)) mark(r, label, color, rowText(r).title || '');
    }
    for (const s of segments(rows)) if (s.length > 1) L.polyline(s.map(r => [r.lat, r.lng]), { color, weight: 4, opacity: 0.75, dashArray: '2 8' }).addTo(layer);
    // 공항은 멀리 있어 시내가 작게 보이므로, 다른 장소가 있으면 화면 맞춤에서 뺀다
    const seg = mainSegment(rows), town = seg.filter(r => r.booking?.type !== 'flight');
    fit.push(...(town.length ? town : seg));
  };
  if (S.tab === 'all') ds.forEach(day);
  else if (S.tab === 'wish') {
    fit = wishShown().filter(hasPos).map(i => ({ ...i, kind: 'place', item: i })); wishShown().forEach(i => { if (hasPos(i)) mark({ ...i, kind: 'place', item: i }, HEART, '#e23b5e', i.name || ''); }); // 순위처럼 보이지 않게 번호 대신 하트
    const hotels = stays();
    for (const b of hotels) mark({ ...b, kind: 'in', booking: b }, 0, b.color, b.name || '숙소', true);
    // 다른 도시의 숙소까지 맞추면 지도가 너무 작아지므로, 모아둔 곳과 가까운 숙소만 화면에 함께 넣는다
    fit.push(...hotels.filter(b => !fit.length || fit.some(p => distKm(p, b) < 30)));
  }
  else if (S.tab === 'book') {
    for (const b of entries(S.trip.bookings)) {
      if (b.type === 'flight' || b.type === 'move') { for (const k of ['from', 'to']) if (hasPos(b[k])) { mark({ ...b[k], kind: k === 'from' ? 'dep' : 'arr', booking: b }, b.type === 'move' ? modeOf(b)[1] : PLANE, '#1d74ea', b[k].name || ''); if (b.type === 'move') fit.push(b[k]); } }
      else if (hasPos(b)) { mark({ ...b, kind: b.type === 'stay' ? 'in' : 'etc', booking: b }, b.type === 'stay' ? BED : TICKET, '#1d74ea', b.name || ''); fit.push(b); }
    }
  } else day(S.tab, ds.indexOf(S.tab));
  const key = S.tab + fit.map(p => `${p.lat},${p.lng}`).sort().join('|');
  if (key === ui.fitKey) return;
  ui.fitKey = key;
  if (fit.length) ui.map.fitBounds(fit.map(p => [p.lat, p.lng]), { paddingTopLeft: [36, 32], paddingBottomRight: [36, 58], maxZoom: 15, animate: false });
  else { const c = near(); if (c) ui.map.setView([c.lat, c.lng], 12, { animate: false }); }
}

let watching = null, meMark = null;
function locate() {
  if (!navigator.geolocation) return toast('이 브라우저에서는 위치를 볼 수 없어요.');
  if (meMark && ui.map.hasLayer(meMark)) return ui.map.setView(meMark.getLatLng(), Math.max(15, ui.map.getZoom()));
  if (watching !== null) navigator.geolocation.clearWatch(watching);
  toast('내 위치를 찾는 중이에요…');
  let first = true;
  watching = navigator.geolocation.watchPosition(p => {
    if (!ui) return;
    const at = [p.coords.latitude, p.coords.longitude];
    if (!meMark || !ui.map.hasLayer(meMark)) meMark = L.marker(at, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }), title: '내 위치', zIndexOffset: 1000 }).addTo(ui.map);
    meMark.setLatLng(at);
    if (first) { first = false; ui.map.setView(at, 15); toastBox.className = ''; }
  }, e => toast(e.code === 1 ? '위치 권한을 허용하면 내 위치가 보여요.' : '지금은 위치를 찾지 못했어요.'), { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
}

/* ---------- 입력 창 ---------- */
function openSheet(title, body, okText, onOk, onDelete) {
  const close = () => sheet.close();
  sheet.replaceChildren(h('form', {
    method: 'dialog', class: 'form', onsubmit: e => { e.preventDefault(); if (okText !== '닫기' && offline(true)) return; if (onOk() !== false) close(); },
  },
  h('div', { class: 'sheethead' }, h('h2', {}, title), h('button', { type: 'button', class: 'x', 'aria-label': '닫기', onclick: close }, '×')),
  h('div', { class: 'sheetbody' }, body),
  h('div', { class: 'sheetfoot' }, onDelete ? h('button', { type: 'button', class: 'btn del', onclick: () => { if (offline(true)) return; onDelete(); close(); } }, '삭제') : null, h('button', { class: 'btn main wide' }, okText))));
  if (!sheet.open) sheet.showModal();
}

let fid = 0;
function field(label, el) {
  el.id ||= 'x' + ++fid;
  return h('div', { class: 'field' }, h('label', { for: el.id }, label), el);
}

// 장소 고르기: 검색 / 지도 누르기 / 구글맵 주소·좌표 붙여넣기
function placePicker(init, onName) {
  const v = { addr: init.addr, lat: init.lat, lng: init.lng, gurl: init.gurl };
  const input = h('input', { type: 'search', enterKeyHint: 'search', placeholder: '이름, 주소, 구글맵 링크', 'aria-label': '장소 검색' });
  const state = h('p', { class: 'hint' }), results = h('ul', { class: 'found' }), mapEl = h('div', { class: 'minimap' });
  let map, pin;
  const show = zoom => {
    if (!hasPos(v) || !map) return;
    if (!pin) pin = L.marker([v.lat, v.lng], { icon: L.divIcon({ className: '', html: '<div class="pin" style="--c:#f0526b">✓</div>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(map);
    pin.setLatLng([v.lat, v.lng]);
    if (zoom) map.setView([v.lat, v.lng], 16);
  };
  const pick = (p, msg) => {
    Object.assign(v, { addr: p.addr || '', lat: p.lat, lng: p.lng, gurl: p.gurl });
    if (p.name && p.addr !== '일본 주소') onName(p.name);
    results.replaceChildren();
    state.textContent = msg;
    show(true);
  };
  const run = async () => {
    const q = input.value.trim();
    if (!q) return;
    results.replaceChildren();
    const g = parsePasted(q);
    if (g && hasPos(g)) return pick(g, '위치를 가져왔어요.');
    if (g) {
      v.gurl = g.gurl;
      if (g.name) onName(g.name);
      state.textContent = '링크를 여는 중이에요…';
      const x = await expandLink(g.gurl, near()).catch(e => { console.warn(e); return null; });
      if (input.value.trim() !== q || v.gurl !== g.gurl) return;
      if (hasPos(x)) return pick({ ...x, gurl: g.gurl }, '위치를 가져왔어요. 핀이 맞는지 봐주세요.');
      if (x?.name) onName(x.name);
      state.textContent = (x?.name ? '이름은 가져왔는데 위치를 못 찾았어요.' : '이 링크에서 위치를 못 찾았어요.') + ' 링크는 저장해 둘게요. 아래 지도를 눌러 위치를 찍어주세요.';
      return;
    }
    state.textContent = '찾는 중이에요…';
    try {
      const got = await searchPlaces(q, near());
      state.textContent = got.length ? '맞는 곳을 골라주세요.' : '찾지 못했어요. 구글맵에서 그 가게의 주소를 복사해 붙여넣으면 정확히 찾아요. 아래 지도를 눌러 찍어도 돼요.';
      results.replaceChildren(...got.map(p => h('li', {}, h('button', { type: 'button', onclick: () => pick(p, '선택했어요: ' + p.name) }, h('b', {}, p.name), h('small', {}, p.addr)))));
      if (!got.length && !pastedAddress(q)) onName(q);
    } catch { state.textContent = '검색이 잠시 안 돼요. 아래 지도를 눌러 위치를 찍어주세요.'; }
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.isComposing) run(); } });
  state.textContent = hasPos(v) ? '위치가 등록돼 있어요. 지도를 누르면 바꿀 수 있어요.' : '검색하거나 지도를 눌러 위치를 정하세요.';
  const el = h('div', { class: 'picker' }, h('div', { class: 'searchbar' }, input, h('button', { type: 'button', class: 'btn', onclick: run }, '검색')), state, results, mapEl);
  requestAnimationFrame(() => {
    if (!mapEl.isConnected) return;
    map = makeMap(mapEl);
    const c = hasPos(v) ? v : near();
    map.setView(c ? [c.lat, c.lng] : [36.5, 131], hasPos(v) ? 16 : c ? 12 : 4);
    show(false);
    map.on('click', e => {
      Object.assign(v, { lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6), addr: '' });
      state.textContent = '지도에서 찍은 위치로 정했어요.';
      show(false);
    });
  });
  return { el, value: v };
}

function autoName(el, start) {
  let auto = !start;
  el.addEventListener('input', () => { auto = !el.value; });
  return name => { if (auto) el.value = name.slice(0, 120); };
}

// 바뀐 칸만 저장해서 친구가 고친 다른 칸을 덮어쓰지 않는다
function diff(base, before, after) {
  const patch = {};
  for (const [k, v] of Object.entries(after)) {
    const a = v === '' || v === undefined ? null : v, b = before[k] === '' || before[k] === undefined ? null : before[k];
    if (JSON.stringify(a) !== JSON.stringify(b)) patch[`${base}/${k}`] = a;
  }
  return patch;
}

function remove(kind, obj) {
  const { id, ...data } = obj;
  save({ [`${kind}/${id}`]: null });
  // 되돌리기를 누를 시간이 지난 뒤 큰 사진도 지운다
  const trip = S.id, pids = Object.keys(data.photos || {});
  if (pids.length) setTimeout(() => { if (S.id === trip && !S.trip?.[kind]?.[id]) store.dropPhotos(trip, pids).catch(e => console.warn(e)); }, 9000);
  toast(`'${data.name || '항목'}' 삭제했어요.`, '되돌리기', () => save({ [`${kind}/${id}`]: data }));
}

const stillThere = (kind, id) => S.trip[kind]?.[id] || (toast('친구가 방금 삭제한 항목이에요.'), false);

function editPlace(item) {
  if (offline()) return;
  const isNew = !item.id, ds = days();
  const name = h('input', { required: true, maxLength: 120, value: item.name || '', placeholder: '예: 도톤보리' });
  const picker = placePicker(item, autoName(name, item.name));
  const day = h('select', {}, h('option', { value: '' }, '날짜 미정'), ds.map((d, i) => h('option', { value: d }, `${i + 1}일차 (${dayName(d)})`)));
  day.value = ds.includes(item.day) ? item.day : '';
  const time = h('input', { type: 'time', value: item.time || '' });
  const memo = h('textarea', { rows: 3, maxLength: 1000, value: item.memo || '', placeholder: '먹을 메뉴, 준비물 등' });
  const hours = h('input', { maxLength: 200, value: item.hours || '', placeholder: '예: 11:00–20:00 (주문 마감 19:30)' });
  const photos = photoField(item);
  let closed = String(item.closed || ''), tag = TAGS[item.tag] ? item.tag : '';
  const clash = h('p', { class: 'clash', role: 'status' }), due = h('input', { type: 'date', value: item.due || '' }), bookMemo = h('input', { maxLength: 200, value: item.bookMemo || '', placeholder: '예: 전화만 가능' });
  const more = h('div', { class: 'two' }, field('마감일 (선택)', due), field('예약 메모 (선택)', bookMemo));
  const offBox = h('div', { class: 'chips week' }), tagBox = h('div', { class: 'chips' });
  const chip = (text, on, run, label) => h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), 'aria-label': label, onclick: run }, text);
  const drawTags = () => {
    offBox.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map(d => { const on = closed.includes(d); return chip(WD[d], on, () => { closed = on ? closed.replace(d, '') : [...closed, d].sort().join(''); drawTags(); }, WD[d] + '요일 휴무'); }));
    tagBox.replaceChildren(...[['', '없음'], ...Object.entries(TAGS)].map(([k, t]) => chip(t, tag === k, () => { tag = k; drawTags(); })));
    more.hidden = !tag;
    clash.textContent = closedOn({ closed }, day.value) ? `이날은 ${weekName(day.value)}이라 쉬는 날이에요.` : '';
  };
  day.addEventListener('change', drawTags);
  drawTags();
  openSheet(isNew ? '장소 추가' : '장소 수정', [picker.el, field('이름', name),
    h('div', { class: 'two' }, field('날짜', day), field('시간 (선택)', time)), clash, field('운영시간 (선택)', hours),
    h('div', { class: 'field' }, h('span', { class: 'lb' }, '쉬는 요일'), offBox), h('div', { class: 'field' }, h('span', { class: 'lb' }, '예약'), tagBox), more, field('메모', memo), photos.el], '저장', () => {
    if (photos.ready?.() === false) return false;
    if (!name.value.trim()) { toast('장소 이름을 적어주세요.'); return false; }
    if (!isNew && !stillThere('items', item.id)) return;
    const id = item.id || newId(10);
    const after = { name: name.value.trim(), day: day.value, time: time.value, memo: memo.value.trim(), hours: hours.value.trim(), closed, tag, due: tag ? due.value : '', bookMemo: tag ? bookMemo.value.trim() : '', ...picker.value };
    const patch = diff('items/' + id, item.id ? item : {}, after);
    if (isNew || `items/${id}/day` in patch) {
      const last = day.value ? composeDay(S.trip, day.value) : wishItems();
      patch[`items/${id}/order`] = (last[last.length - 1]?.order ?? -1) + 1;
    }
    if (isNew) patch[`items/${id}/by`] = S.me || '';
    if (Object.keys(patch).length) save(patch);
    photos.commit('items', id);
  }, isNew ? null : () => remove('items', item));
}

const airLabel = a => `${a[1]} (${a[0]})`;
function airportInput(cur) {
  if (!document.getElementById('airports')) document.body.append(h('datalist', { id: 'airports' }, AIRPORTS.map(a => h('option', { value: airLabel(a) }))));
  const el = h('input', { list: 'airports', maxLength: 60, placeholder: '예: 오사카', value: cur ? (cur.code ? `${cur.name} (${cur.code})` : cur.name) : '' });
  // 목록에 없는 공항도 불러온 좌표를 잃지 않게 들고 있는다
  let known = cur;
  const label = a => (a.code ? `${a.name} (${a.code})` : a.name);
  const read = () => {
    const s = el.value.trim();
    if (!s) return null;
    if (hasPos(known) && s === label(known)) return known;
    const code = s.match(/\(?\b([A-Za-z]{3})\)?$/)?.[1].toUpperCase();
    const a = AIRPORTS.find(x => x[0] === code) || AIRPORTS.find(x => x[1] === s) || (hits => (hits.length === 1 ? hits[0] : null))(AIRPORTS.filter(x => x[1].includes(s)));
    return a ? { name: a[1], code: a[0], lat: a[2], lng: a[3] } : { name: s };
  };
  el.addEventListener('change', () => { const a = read(); if (a?.code) el.value = `${a.name} (${a.code})`; });
  return { el, read, set: a => { known = a; el.value = label(a); } };
}

// 지도 없이 이름으로 찾는 작은 장소 칸 (역, 터미널)
function stopInput(cur, placeholder) {
  let known = cur && { ...cur };
  const el = h('input', { maxLength: 80, placeholder, value: cur?.name || '', enterKeyHint: 'search' }), msg = h('p', { class: 'hint', role: 'status' }), found = h('ul', { class: 'found' });
  const say = () => { msg.textContent = !el.value.trim() ? '' : hasPos(known) && known.name === el.value.trim() ? '지도에 표시돼요.' : '찾기를 누르면 지도와 길찾기에 연결돼요.'; };
  const find = async () => {
    const q = el.value.trim();
    if (!q) return;
    const g = parsePasted(q);
    if (g && hasPos(g)) { el.value = g.name || '지도에서 고른 곳'; known = { name: el.value, lat: g.lat, lng: g.lng }; return say(); }
    if (g) {
      msg.textContent = '링크를 여는 중이에요…';
      const x = await expandLink(g.gurl, near()).catch(e => { console.warn(e); return null; });
      if (el.value.trim() !== q) return;
      if (!hasPos(x)) { msg.textContent = '이 링크에서 위치를 못 찾았어요. 이름을 적어주세요.'; return; }
      el.value = (x.name || '지도에서 고른 곳').slice(0, 80);
      known = { name: el.value, lat: x.lat, lng: x.lng };
      return say();
    }
    found.replaceChildren(); msg.textContent = '찾는 중이에요…';
    try {
      const got = (await searchPlaces(q, near())).slice(0, 5);
      msg.textContent = got.length ? '맞는 곳을 골라주세요.' : '찾지 못했어요. 이름만 저장할게요.';
      found.replaceChildren(...got.map(p => h('li', {}, h('button', { type: 'button', onclick: () => { known = { name: q, lat: p.lat, lng: p.lng }; el.value = q; found.replaceChildren(); say(); } }, h('b', {}, p.name), h('small', {}, p.addr)))));
    } catch { msg.textContent = '검색이 잠시 안 돼요. 이름만 저장할게요.'; }
  };
  el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!e.isComposing) find(); } });
  el.addEventListener('input', say);
  say();
  return {
    el: h('div', { class: 'stop' }, h('div', { class: 'searchbar' }, el, h('button', { type: 'button', class: 'btn', onclick: find }, '찾기')), msg, found),
    read: () => { const name = el.value.trim(); return !name ? null : hasPos(known) && known.name === name ? known : { name }; },
  };
}

function editBooking(b) {
  if (offline()) return;
  const isNew = !b.id, m = S.trip.meta;
  let type = b.type || 'etc', read;
  const box = h('div', {});
  const memo = h('textarea', { rows: 2, maxLength: 1000, value: b.memo || '', placeholder: '좌석, 타는 곳, 찾아본 정보 등' });
  const photos = photoField(b);
  const date = v => h('input', { type: 'date', value: v || '', required: true });
  const time = v => h('input', { type: 'time', value: v || '' });
  const draw = () => {
    if (type === 'flight') {
      const name = h('input', { maxLength: 120, value: b.name || '', placeholder: '편명 (예: KE723)' });
      const from = airportInput(b.from), to = airportInput(b.to);
      const dd = date(b.depDate || b.date || m.start), dt = time(b.depTime), ad = date(b.arrDate || b.date || m.start), at = time(b.arrTime);
      dd.addEventListener('change', () => { if (ad.value < dd.value) ad.value = dd.value; });
      const msg = h('p', { class: 'hint', role: 'status' }), btn = h('button', { type: 'button', class: 'btn' }, '불러오기');
      let asked = '';
      const load = async force => {
        const no = parseFlightNo(name.value);
        if (!no) { if (force) msg.textContent = 'KE723처럼 편명을 적어주세요.'; return; }
        const code = no.airline + no.no;
        if (asked === code || (!force && (from.el.value || to.el.value))) return;
        asked = code; btn.disabled = true; msg.textContent = '노선을 찾는 중이에요…';
        const times = link(`https://www.google.com/search?q=${encodeURIComponent(code + ' 항공편 출발 도착 시간')}`, '', `${code} 시간 찾아보기`);
        try {
          const f = await findFlight(no);
          if (parseFlightNo(name.value)?.no !== no.no) msg.textContent = '';
          else if (!f) msg.replaceChildren('이 편명은 노선 기록이 없어요. 공항을 직접 골라주세요. ', times);
          else {
            // 직접 적은 시간은 건드리지 않고, 빈칸이거나 앞서 자동으로 넣은 시간만 바꾼다
            const fill = (el, v = '') => { if (!el.value || el.value === el.dataset.auto) el.value = el.dataset.auto = v; };
            const put = x => {
              from.set(x.from); to.set(x.to);
              fill(dt, x.depTime); fill(at, x.arrTime);
              msg.replaceChildren(`${x.from.name} → ${x.to.name} 노선으로 넣었어요. ${x.depTime ? '날짜와 시간이 예약 내역과 같은지 확인해 주세요.' : '예약 내역과 같은지 확인하고 시간을 적어주세요.'} `, times);
            };
            name.value = f.name;
            const fixed = routeMismatch(f, m);
            if (!fixed) put(f);
            else {
              const pick = x => h('button', { type: 'button', class: 'btn', onclick: () => put(x) }, `${x.from.name} → ${x.to.name}`);
              from.el.value = to.el.value = '';
              msg.replaceChildren(`노선 기록이 여행지(${fixed.there.name})와 달라요. 예약 내역에 맞는 노선을 골라주세요.`, h('span', { class: 'picks' }, pick(fixed), pick(f)));
            }
          }
        } catch (e) { console.error(e); msg.textContent = '지금은 불러오지 못했어요. 공항을 직접 골라주세요.'; }
        asked = ''; btn.disabled = false;
      };
      btn.addEventListener('click', () => load(true));
      name.addEventListener('change', () => load(false));
      box.replaceChildren(field('항공편', name), h('div', { class: 'lookup' }, btn, msg),
        h('div', { class: 'two' }, field('출발 공항', from.el), field('도착 공항', to.el)),
        h('div', { class: 'two' }, field('출발 날짜', dd), field('출발 시간', dt)),
        h('div', { class: 'two' }, field('도착 날짜', ad), field('도착 시간 (현지)', at)));
      read = () => {
        if (!from.read() || !to.read()) { toast('출발·도착 공항을 적어주세요.'); return null; }
        if (Date.parse(dd.value) - Date.parse(ad.value) > 86400000) { toast('도착 날짜를 확인해 주세요.'); return null; }
        return { name: name.value.trim(), from: from.read(), to: to.read(), depDate: dd.value, depTime: dt.value, arrDate: ad.value, arrTime: at.value };
      };
    } else if (type === 'move') {
      let mode = MODES[b.mode] ? b.mode : 'train';
      const modes = h('div', { class: 'modes' }), drawModes = () => modes.replaceChildren(...Object.entries(MODES).map(([k, [t, i]]) => h('button', { type: 'button', class: mode === k ? 'on' : '', 'aria-pressed': String(mode === k), onclick: () => { mode = k; drawModes(); } }, icRaw(i), t)));
      drawModes();
      const name = h('input', { maxLength: 120, value: b.name || '', placeholder: '예: 특급 히다, 노히버스' });
      const from = stopInput(b.from, '예: 나고야역'), to = stopInput(b.to, '예: 다카야마역');
      const dd = h('input', { type: 'date', value: b.depDate || b.date || '' }), dt = time(b.depTime), at = time(b.arrTime), took = h('p', { class: 'hint' });
      const price = h('input', { maxLength: 40, value: b.price || '', placeholder: '예: 편도 5,940엔' }), url = h('input', { type: 'url', maxLength: 500, value: b.url || '', placeholder: 'https://' });
      const calc = () => { const d = duration(dt.value, at.value); took.textContent = d ? `${d} 걸려요.${at.value < dt.value ? ' 다음 날 도착이에요.' : ''}` : ''; };
      dt.addEventListener('input', calc); at.addEventListener('input', calc); calc();
      box.replaceChildren(modes, field('이름', name), field('출발', from.el), field('도착', to.el), field('날짜', dd),
        h('p', { class: 'hint' }, '아직 고르는 중이면 날짜를 비워두세요. 예약 탭에 후보로 모아 비교할 수 있어요.'),
        h('div', { class: 'two' }, field('출발 시간', dt), field('도착 시간', at)), took, field('요금 (선택)', price), field('예매 페이지 주소 (선택)', url));
      read = () => {
        if (!from.read() || !to.read()) { toast('출발지와 도착지를 적어주세요.'); return null; }
        if (url.value.trim() && !safeUrl(url.value.trim())) { toast('예매 주소는 https:// 로 시작해야 해요.'); return null; }
        return { mode, name: name.value.trim(), from: from.read(), to: to.read(), depDate: dd.value, depTime: dt.value, arrDate: moveArrival({ depDate: dd.value, depTime: dt.value, arrTime: at.value }), arrTime: at.value, price: price.value.trim(), url: url.value.trim() };
      };
    } else {
      const stay = type === 'stay';
      const name = h('input', { required: true, maxLength: 120, value: b.name || '', placeholder: stay ? '예: 호텔 이름' : '예: 유니버설 스튜디오 입장권' });
      const picker = placePicker(b, autoName(name, b.name));
      if (stay) {
        const id = date(b.inDate || b.date || m.start), it = time(b.inTime || (isNew ? '15:00' : '')), od = date(b.outDate || m.end), ot = time(b.outTime || (isNew ? '11:00' : ''));
        box.replaceChildren(picker.el, field('숙소 이름', name),
          h('div', { class: 'two' }, field('체크인 날짜', id), field('체크인 시간', it)),
          h('div', { class: 'two' }, field('체크아웃 날짜', od), field('체크아웃 시간', ot)));
        read = () => {
          if (od.value <= id.value) { toast('체크아웃은 체크인 다음 날부터 가능해요.'); return null; }
          return { name: name.value.trim(), ...picker.value, inDate: id.value, inTime: it.value, outDate: od.value, outTime: ot.value };
        };
      } else {
        const d = date(b.date || m.start), t = time(b.time);
        box.replaceChildren(picker.el, field('예약 이름', name), h('div', { class: 'two' }, field('날짜', d), field('시간', t)));
        read = () => ({ name: name.value.trim(), ...picker.value, date: d.value, time: t.value });
      }
    }
  };
  const seg = h('div', { class: 'seg' });
  const drawSeg = () => seg.replaceChildren(...[['flight', '항공'], ['move', '교통'], ['stay', '숙소'], ['etc', '식당·티켓']].map(([k, t]) => h('button', {
    type: 'button', 'aria-pressed': String(type === k), class: type === k ? 'on' : '', onclick: () => { type = k; drawSeg(); draw(); },
  }, t)));
  drawSeg(); draw();
  openSheet(isNew ? '예약 추가' : '예약 수정', [isNew ? seg : null, box, field('메모', memo), photos.el,
    h('p', { class: 'hint' }, '링크를 아는 사람은 모두 볼 수 있어요. 여권번호, 예약번호, 결제 정보는 적거나 사진으로 올리지 마세요.')], '저장', () => {
    if (photos.ready?.() === false) return false;
    const got = read();
    if (!got) return false;
    if (!isNew && !stillThere('bookings', b.id)) return;
    const id = b.id || newId(10);
    const patch = diff('bookings/' + id, isNew ? {} : b, { type, ...got, memo: memo.value.trim() });
    // 날짜나 시간이 바뀌면 손으로 옮긴 자리를 풀고 새 시간에 맞춰 다시 놓는다
    if (!isNew && b.ord && Object.keys(patch).some(k => /(Date|Time|date|time)$/.test(k))) patch[`bookings/${id}/ord`] = null;
    if (Object.keys(patch).length) save(patch);
    if (isNew) toast(type === 'move' && !got.depDate ? '예약 탭에 후보로 넣었어요.' : '예약을 일정에 넣었어요.');
    photos.commit('bookings', id);
  }, isNew ? null : () => remove('bookings', b));
}

function editTrip() {
  if (offline()) return;
  const m = S.trip.meta;
  const title = h('input', { required: true, maxLength: 60, value: m.title }), start = h('input', { type: 'date', required: true, value: m.start }), end = h('input', { type: 'date', required: true, value: m.end });
  openSheet('여행 정보', [field('여행 이름', title), h('div', { class: 'two' }, field('가는 날', start), field('오는 날', end)),
    h('p', { class: 'hint' }, "기간을 줄여도 장소는 지워지지 않고 '가고 싶은 곳'으로 옮겨져요."),
    h('div', { class: 'opts' }, h('button', { type: 'button', class: 'btn', onclick: () => { sheet.close(); editLock(); } }, ic('lock'), m.locked ? '비밀번호 바꾸기·풀기' : '비밀번호로 잠그기'),
    h('button', { type: 'button', class: 'btn', onclick: () => { sheet.close(); askName(() => S.join()); } }, `내 이름 바꾸기 (${S.me || '없음'})`),
    h('button', { type: 'button', class: 'btn', onclick: () => { sheet.close(); extras.editMates(); } }, '함께 가는 사람')),
    h('p', { class: 'hint code' }, '여행 코드 ', h('b', {}, S.id.slice(-4)), ' · 친구 화면의 코드와 다르면 서로 다른 여행을 보고 있는 거예요. 친구 초대로 링크를 다시 보내주세요.')], '저장', () => {
    if (end.value < start.value) { toast('돌아오는 날이 출발일보다 빨라요.'); return false; }
    const p = diff('meta', m, { title: title.value.trim() || m.title, start: start.value, end: end.value });
    if (Object.keys(p).length) save(p);
  });
}

async function share() {
  if (store.mode === 'local') return toast('체험 모드에서는 친구와 공유할 수 없어요.');
  const data = { title: S.trip.meta.title, text: `${S.trip.meta.title} 일정 같이 짜요${S.trip.meta.locked ? ' (비밀번호는 따로 알려줄게요)' : ''}`, url: location.href };
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { return await navigator.share(data); } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(location.href); toast(S.trip.meta.locked ? '링크를 복사했어요. 비밀번호도 따로 알려주세요.' : '링크를 복사했어요. 친구에게 보내주세요.'); }
  catch { openSheet('친구 초대', [h('p', {}, '아래 주소를 복사해 보내주세요.'), h('input', { readOnly: true, value: location.href })], '닫기', () => {}); }
}

const extras = makeExtras({
  S, h, field, openSheet, toast, save, diff, remove, newId, entries, days, dayName, colorOf, localDay, ls, icRaw, link, near, weather, photosOf, photoField, viewPhotos, bigPhotos, rowText, stillThere, uid, tripNames, offline,
  store: () => store, redraw: () => { if (ui && S.trip) { ui.extraTick = (ui.extraTick || 0) + 1; renderTrip(); } },
});

/* ---------- 시작 ---------- */
function route() {
  document.body.classList.remove('bigmap');
  if (sheet.open) sheet.close();
  const id = location.hash.match(/^#t=([A-Za-z0-9]{22})$/)?.[1];
  if (id) return openTrip(id);
  stopTrip(); stopPresence(); stopTrip = stopPresence = () => {};
  S.id = null;
  renderHome();
}

try {
  store = await openStore(firebaseConfig);
  store.onConnection(on => { linked = on; checkNet(); });
  for (const e of ['online', 'offline']) addEventListener(e, checkNet);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNet(); });
  addEventListener('hashchange', route);
  route();
} catch (e) {
  console.error(e);
  app.replaceChildren(h('main', { class: 'home' }, h('h1', {}, '열지 못했어요'), h('p', { class: 'lead' }, '인터넷 연결을 확인하고 새로고침해 주세요.')));
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
