// 가계부와 여행 기록 화면. 공통 도구는 app.js 가 넘겨준다.
import { CATS, CURRENCIES, fmt, isOwn, krwOf, money, num, shares, summary, totalIn, transfers, withRate, won } from './money.js';
import { composeDay, hasPos } from './logic.js';
import { sky, skyIcon } from './weather.js';
import { isPhoto } from './photos.js';

export function makeExtras(t) {
  const { S, h, field, openSheet, toast, save, diff, remove, newId, entries, days, dayName, colorOf, localDay, ls, icRaw, link, near, weather, photosOf, photoField, viewPhotos, bigPhotos, rowText, stillThere, uid, tripNames, offline } = t;

  /* ---------- 환율 ---------- */
  let rates = ls.get('rates', null), asking = 0;
  function loadRates() {
    if (rates && Date.now() - rates.at < 6 * 3600e3) return;
    if (Date.now() - asking < 60e3) return;
    asking = Date.now();
    fetch('https://open.er-api.com/v6/latest/KRW', { signal: AbortSignal.timeout(10000) }).then(r => r.json()).then(j => {
      if (!(j.rates?.JPY > 0)) throw new Error('환율 없음');
      rates = { at: Date.now(), day: localDay(new Date(j.time_last_update_unix * 1000)), krw: Object.fromEntries(Object.keys(CURRENCIES).filter(c => j.rates[c] > 0).map(c => [c, 1 / j.rates[c]])) };
      ls.set('rates', rates);
      t.redraw();
    }).catch(e => console.warn(e));
  }
  // 가계부를 켜둔 채 날이 바뀌어도 다시 볼 때 새 환율을 받는다
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.trip && S.tab === 'money') loadRates(); });
  const ours = cur => S.trip.rates?.[cur];
  const rateOf = cur => (cur === 'KRW' ? 1 : ours(cur) > 0 ? ours(cur) : rates?.krw?.[cur] || 0);
  const costsNow = () => entries(S.trip.costs).map(c => withRate(c, S.trip.rates));
  const homeCur = () => entries(S.trip.costs).sort((a, b) => (b.at || 0) - (a.at || 0)).find(c => c.cur !== 'KRW')?.cur || placeCur();
  // 맨 위 기준 환율과 합계에 쓰는 통화: 여행지 돈 (국내 여행이면 마지막에 쓴 외화)
  const mainCur = () => { const c = placeCur() === 'KRW' ? homeCur() : placeCur(); return c === 'KRW' ? 'JPY' : c; };
  const placeCur = () => {
    const p = near();
    if (!hasPos(p)) return 'JPY';
    const box = { KRW: [33, 38.7, 124, 129.7], JPY: [24, 46, 129.7, 146], TWD: [21.8, 25.4, 119.9, 122.1], HKD: [22.1, 22.6, 113.8, 114.5], VND: [8.3, 23.4, 104.4, 109.6], THB: [5.6, 20.5, 97.3, 104.4], SGD: [1.1, 1.5, 103.6, 104.1], PHP: [5, 19, 117, 126.7], USD: [18, 49, -161, -66], GBP: [50, 59, -8, 1.7], EUR: [36, 55, -9.5, 24], AUD: [-44, -10, 112, 154] };
    return Object.entries(box).find(([, [a, b, c, d]]) => p.lat >= a && p.lat <= b && p.lng >= c && p.lng <= d)?.[0] || 'USD';
  };
  const curSelect = v => { const s = h('select', { 'aria-label': '통화' }, Object.entries(CURRENCIES).map(([k, [n]]) => h('option', { value: k }, `${n} ${k}`))); s.value = v; return s; };
  const rateText = cur => { const u = CURRENCIES[cur][1], r = rateOf(cur); return r ? `${fmt(u)}${CURRENCIES[cur][0]} = ${fmt(r * u, 2)}원` : '환율을 아직 못 받았어요'; };

  const calc = { cur: null, a: '', side: 'cur' };
  function calculator() {
    let cur = calc.cur && calc.cur !== 'KRW' ? calc.cur : homeCur();
    if (cur === 'KRW') cur = 'JPY';
    const sel = curSelect(cur);
    sel.querySelector('option[value=KRW]').remove();
    const a = h('input', { inputMode: 'decimal', placeholder: '0', 'aria-label': '현지 금액' }), b = h('input', { inputMode: 'numeric', placeholder: '0', 'aria-label': '원화 금액' });
    const info = h('p', { class: 'hint' });
    const run = () => {
      const r = rateOf(sel.value), n = num(calc.a);
      const from = calc.side === 'cur' ? a : b, to = calc.side === 'cur' ? b : a;
      if (document.activeElement !== from) from.value = calc.a;
      to.value = r && Number.isFinite(n) ? (calc.side === 'cur' ? fmt(n * r) : fmt(n / r, sel.value === 'JPY' || sel.value === 'VND' ? 0 : 2)) : '';
      info.replaceChildren(`${rateText(sel.value)} · ${ours(sel.value) ? '우리가 정한 환율' : rates ? `${rates.day.slice(5).replace('-', '/')} 환율 · 매일 자동 갱신` : ''} `, h('button', { type: 'button', class: 'textbtn', onclick: () => editRate(sel.value) }, '환율 바꾸기'));
    };
    a.addEventListener('input', () => { calc.a = a.value; calc.side = 'cur'; run(); });
    b.addEventListener('input', () => { calc.a = b.value; calc.side = 'krw'; run(); });
    sel.addEventListener('change', () => { calc.cur = sel.value; run(); });
    run();
    return h('section', { class: 'fx' }, h('h3', {}, '환율 계산'), h('div', { class: 'fxrow' }, h('div', { class: 'fxbox' }, a, sel), h('span', { class: 'eq' }, '='), h('div', { class: 'fxbox' }, b, h('span', {}, '원'))), info);
  }
  let draft = null; // 환율을 적는 사이 친구가 지출을 넣어 화면이 다시 그려져도 적던 숫자를 지킨다
  function baseRate() {
    const cur = mainCur(), [unitName, unit] = CURRENCIES[cur], set = ours(cur) > 0, now = rateOf(cur), shown = now ? String(+(now * unit).toFixed(2)) : '';
    if (draft && draft.cur !== cur) draft = null;
    const input = h('input', { id: 'f-rate', inputMode: 'decimal', value: draft ? draft.text : shown, placeholder: '예: 920', disabled: !S.online });
    input.addEventListener('input', () => { draft = { cur, text: input.value }; });
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) input.blur(); });
    input.addEventListener('blur', () => setTimeout(() => { if (input.isConnected) draft = null; }));
    input.addEventListener('change', () => {
      const text = input.value.trim(), n = num(text);
      draft = null;
      if (text === shown) return;
      if (text && !(n > 0)) { input.value = shown; return toast('환율은 숫자로 적어주세요.'); }
      save({ [`rates/${cur}`]: text ? n / unit : null });
      if (S.online) toast(text ? '기준 환율을 바꿨어요. 모든 금액을 다시 계산했어요.' : '오늘 환율로 돌아갔어요.');
    });
    if (draft) requestAnimationFrame(() => { if (input.isConnected) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } });
    return h('section', { class: 'base' }, h('label', { for: 'f-rate' }, '기준 환율'), h('div', { class: 'baserow' }, h('span', {}, `${fmt(unit)}${unitName} =`), input, h('span', {}, '원'),
      set ? h('button', { type: 'button', class: 'textbtn', onclick: () => { if (offline()) return; draft = null; save({ [`rates/${cur}`]: null }); toast('오늘 환율로 돌아갔어요.'); } }, '오늘 환율로') : null),
    h('p', { class: 'hint' }, set ? '우리가 정한 환율이에요. 모든 금액을 이 환율로 계산해요.' : rates ? `${rates.day.slice(5).replace('-', '/')} 환율이에요. 숫자를 고치면 모든 금액이 그 환율로 바뀌어요.` : '환율을 아직 못 받았어요. 직접 적어도 돼요.'));
  }
  function editRate(cur) {
    if (offline()) return;
    const unit = CURRENCIES[cur][1], r = h('input', { inputMode: 'decimal', value: ours(cur) ? String(+(ours(cur) * unit).toFixed(4)) : '', placeholder: rateOf(cur) ? fmt(rateOf(cur) * unit, 2) : '예: 830' });
    openSheet('환율 바꾸기', [h('p', { class: 'hint' }, '실제로 환전한 환율이 있으면 적어주세요. 이 통화로 쓴 지출이 모두 이 환율로 계산되고 친구들에게도 똑같이 보여요. 비우면 원래대로 돌아가요.'),
      field(`${fmt(unit)}${CURRENCIES[cur][0]}은 몇 원인가요?`, r)], '저장', () => {
      const n = num(r.value);
      if (r.value.trim() && !(n > 0)) { toast('숫자로 적어주세요.'); return false; }
      save({ [`rates/${cur}`]: r.value.trim() ? n / unit : null });
    });
  }

  /* ---------- 함께 가는 사람 ---------- */
  const mates = () => Object.fromEntries(Object.entries(S.trip.mates || {}).filter(([, m]) => m?.name));
  const sorted = m => Object.entries(m).sort(([a, x], [b, y]) => (x.at || 0) - (y.at || 0) || (a < b ? -1 : 1));
  const myId = m => sorted(m).find(([, x]) => x.name === S.me)?.[0];
  function editMates(then) {
    if (offline()) return;
    const before = mates(), list = sorted(before).map(([id, m]) => ({ id, name: m.name, at: m.at }));
    const box = h('div', { class: 'mates' }), guess = h('div', { class: 'chips' });
    const seen = [...new Set([S.me, ...tripNames()].filter(Boolean))];
    const add = name => { list.push({ id: newId(6), name, at: Date.now() + list.length, fresh: true }); draw(); };
    const used = id => entries(S.trip.costs).some(c => c.payer === id || c.who?.[id]) || entries(S.trip.pays).some(p => p.from === id || p.to === id);
    const draw = () => {
      box.replaceChildren(...list.map(m => h('div', {}, h('input', { value: m.name, maxLength: 12, 'aria-label': '이름', oninput: e => { m.name = e.target.value; } }),
        h('button', { type: 'button', class: 'x', 'aria-label': `${m.name || '이 사람'} 빼기`, onclick: () => { if (!m.fresh && used(m.id)) return toast(`${m.name}님이 들어간 지출이 있어서 뺄 수 없어요.`); list.splice(list.indexOf(m), 1); draw(); } }, '×'))),
      h('button', { type: 'button', class: 'btn', onclick: () => { add(''); box.querySelector('div:last-of-type input').focus(); } }, '+ 사람'));
      const more = seen.filter(n => !list.some(m => m.name.trim() === n));
      guess.replaceChildren(...more.map(n => h('button', { type: 'button', onclick: () => add(n) }, '+ ' + n)));
    };
    if (!list.length && S.me) add(S.me); else draw();
    openSheet('함께 가는 사람', [h('p', { class: 'hint' }, '같이 가는 사람을 모두 넣어주세요. 처음 들어오는 친구는 이 중에서 자기 이름을 고르고, 정산도 이 이름으로 해요. 이름을 고치면 그 친구가 남긴 것도 같이 바뀌어요.'), box, guess], '저장', () => {
      const names = list.map(m => m.name.trim()).filter(Boolean);
      if (!names.length) { toast('한 명 이상 넣어주세요.'); return false; }
      if (new Set(names).size !== names.length) { toast('같은 이름이 있어요. 다르게 적어주세요.'); return false; }
      const patch = {};
      for (const m of list) if (m.name.trim()) { 
        const name = m.name.trim(), b = before[m.id];
        if (m.fresh) patch[`mates/${m.id}`] = { name, at: m.at, ...(seen.includes(name) && { in: true }) };
        else if (b.name !== name) { patch[`mates/${m.id}/name`] = name; patch[`mates/${m.id}/was`] = [...new Set([...Object.values(b.was || {}), b.name])].filter(x => x !== name); }
      }
      for (const id of Object.keys(before)) if (!list.some(m => m.id === id && m.name.trim())) { if (used(id)) { toast('지출에 들어간 사람은 뺄 수 없어요.'); return false; } patch[`mates/${id}`] = null; }
      if (Object.keys(patch).length) save(patch);
      if (then) setTimeout(then, 60);
    });
  }

  /* ---------- 지출 넣기 ---------- */
  const pick = (list, value, set, multi) => {
    const box = h('div', { class: 'chips' });
    const draw = () => box.replaceChildren(...list.map(([id, name, color]) => { const on = multi ? value().has(id) : value() === id; return h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), style: color ? `--c:${color}` : '', onclick: () => { set(id); draw(); } }, name); }));
    draw();
    return Object.assign(box, { redraw: draw });
  };
  function editCost(c = {}) {
    if (offline()) return;
    const m = mates();
    if (!Object.keys(m).length) return editMates(() => editCost(c));
    const isNew = !c.id, ds = days(), people = sorted(m).map(([id, x]) => [id, x.name]), today = localDay();
    let cat = c.cat || 'food', payer = m[c.payer] ? c.payer : isNew ? myId(m) || people[0][0] : '', who = new Set(c.who ? Object.keys(c.who).filter(id => m[id]) : people.map(p => p[0]));
    const amount = h('input', { inputMode: 'decimal', required: true, value: c.amount ? fmt(c.amount, 2) : '', placeholder: '0', 'aria-label': '금액' }), cur = curSelect(c.cur || homeCur());
    const name = h('input', { maxLength: 60, value: c.name || '', placeholder: '예: 미소카츠 점심' }), as = h('p', { class: 'aswon', role: 'status' });
    const day = h('select', {}, h('option', { value: '' }, '여행 전 준비'), ds.map((d, i) => h('option', { value: d }, `${i + 1}일차 (${dayName(d)})`)));
    day.value = ds.includes(c.day) ? c.day : isNew && ds.includes(today) ? today : '';
    const memo = h('textarea', { rows: 2, maxLength: 500, value: c.memo || '', placeholder: '예: 카드 결제, 세금 포함' });
    const kept = () => (!isNew && cur.value === c.cur ? c.rate : rateOf(cur.value)) || 0; // 지출에 저장할 환율
    const rate = () => ours(cur.value) || kept(); // 화면 계산에 쓰는 환율
    const calcWon = () => {
      const n = num(amount.value);
      const all = krwOf({ amount: n, cur: cur.value, rate: rate() });
      as.textContent = cur.value !== 'KRW' && !rate() ? '환율을 아직 못 받았어요. 환율 바꾸기에서 직접 넣을 수 있어요.' : all ? [cur.value === 'KRW' ? '' : `약 ${won(all)}`, who.size > 1 ? `한 사람당 ${won(all / who.size)}` : ''].filter(Boolean).join(' · ') : '';
    };
    amount.addEventListener('input', calcWon); cur.addEventListener('change', calcWon);
    const whoBox = pick(people, () => who, id => { if (who.has(id)) who.delete(id); else who.add(id); calcWon(); }, true);
    calcWon();
    openSheet(isNew ? '지출 넣기' : '지출 고치기', [
      h('div', { class: 'amount' }, amount, cur), as, field('무엇에 썼나요?', name),
      h('div', { class: 'field' }, h('span', { class: 'lb' }, '분류'), pick(Object.entries(CATS).map(([k, [n, col]]) => [k, n, col]), () => cat, k => { cat = k; })),
      h('div', { class: 'field' }, h('span', { class: 'lb' }, '낸 사람'), pick(people, () => payer, id => { payer = id; })),
      h('div', { class: 'field' }, h('span', { class: 'lb' }, '누구 몫인가요?', h('button', { type: 'button', class: 'textbtn', onclick: () => { who = new Set(people.map(p => p[0])); whoBox.redraw(); calcWon(); } }, '모두'), h('button', { type: 'button', class: 'textbtn', onclick: () => { who = new Set([payer]); whoBox.redraw(); calcWon(); } }, '낸 사람만')), whoBox,
        h('p', { class: 'hint' }, '한 사람만 고르면 개인 경비로 따로 표시돼요.')),
      field('날짜', day), field('메모 (선택)', memo)], '저장', () => {
      const n = num(amount.value);
      if (!(n > 0) || n > 1e12) { toast('금액을 적어주세요.'); return false; }
      if (cur.value !== 'KRW' && !rate()) { toast('환율을 아직 못 받았어요. 잠시 후 다시 해주세요.'); return false; }
      if (!payer) { toast('낸 사람을 골라주세요.'); return false; }
      if (!who.size) { toast('누구 몫인지 골라주세요.'); return false; }
      if (!isNew && !stillThere('costs', c.id)) return;
      const id = c.id || newId(10);
      const after = { name: name.value.trim() || CATS[cat][0], cat, amount: n, cur: cur.value, rate: cur.value === 'KRW' ? 1 : kept() || rate(), day: day.value, memo: memo.value.trim(), payer, who: Object.fromEntries([...who].sort().map(x => [x, true])) };
      const patch = diff('costs/' + id, isNew ? {} : c, after);
      if (isNew) Object.assign(patch, { [`costs/${id}/at`]: Date.now(), [`costs/${id}/by`]: S.me || '' });
      if (Object.keys(patch).length) save(patch);
    }, isNew ? null : () => remove('costs', c));
  }

  /* ---------- 가계부 화면 ---------- */
  function ledger() {
    loadRates();
    const m = mates(), costs = costsNow(), pays = entries(S.trip.pays), sum = summary(costs, pays, m), me = myId(m), ds = days(), cur = mainCur(), inCur = totalIn(costs, cur, rateOf(cur));
    const who = id => m[id]?.name || '알 수 없음';
    const cats = Object.entries(sum.cats).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
    const head = h('section', { class: 'total' }, h('small', {}, '총 지출'), h('b', {}, won(sum.total)), inCur ? h('p', { class: 'incur' }, `${costs.every(c => c.cur === cur) ? '' : '약 '}${fmt(inCur, cur === 'JPY' || cur === 'VND' ? 0 : 2)}${CURRENCIES[cur][0]}`) : null,
      h('p', {}, me ? `내 몫 ${won(sum.share[me])}` : '', me && sum.total ? ' · ' : '', sum.total ? `공동 ${won(sum.shared)} · 개인 ${won(sum.total - sum.shared)}` : '쓴 돈을 넣으면 여기에 모여요.'),
      cats.length ? h('div', { class: 'catbar', 'aria-hidden': 'true' }, cats.map(([k, n]) => h('i', { style: `flex:${n};background:${CATS[k][1]}` }))) : null,
      cats.length ? h('ul', { class: 'catlist' }, cats.map(([k, n]) => h('li', {}, h('i', { style: `background:${CATS[k][1]}` }), CATS[k][0], h('b', {}, won(n))))) : null);
    const todo = transfers(sum.balance);
    const settle = Object.keys(m).length ? h('section', { class: 'settle' }, h('div', { class: 'h3row' }, h('h3', {}, '정산'), h('button', { class: 'textbtn', onclick: () => editMates() }, `${Object.keys(m).length}명 · 바꾸기`)),
      costs.length ? h('table', { class: 'people2' }, h('thead', {}, h('tr', {}, ['이름', '낸 돈', '부담할 돈', '남은 정산'].map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, sorted(m).map(([id, x]) => { const b = sum.balance[id]; return h('tr', {}, h('th', { scope: 'row' }, x.name), h('td', {}, won(sum.paid[id])), h('td', {}, won(sum.share[id])), h('td', { class: b > 0 ? 'get' : b < 0 ? 'give' : '' }, b ? [won(Math.abs(b)), h('small', {}, b > 0 ? '받기' : '보내기')] : '없음')); }))) : null,
      todo.length ? h('ul', {}, todo.map(p => h('li', {}, h('span', {}, h('b', {}, who(p.from)), ' → ', h('b', {}, who(p.to))), h('strong', {}, won(p.amount)),
        h('button', { class: 'btn', onclick: () => { if (offline()) return; const id = newId(10); save({ [`pays/${id}`]: { ...p, at: Date.now(), day: localDay() } }); toast('보낸 걸로 적었어요.', '되돌리기', () => save({ [`pays/${id}`]: null })); } }, '보냈어요'))))
        : h('p', { class: 'hint' }, costs.length ? '주고받을 돈이 없어요.' : '지출을 넣으면 누가 누구에게 보낼지 계산해 드려요.'),
      pays.length ? h('details', {}, h('summary', {}, `보낸 내역 ${pays.length}건`), h('ul', {}, pays.sort((a, b) => b.at - a.at).map(p => h('li', {}, h('span', {}, `${p.day ? dayName(p.day) + ' ' : ''}${who(p.from)} → ${who(p.to)}`), h('strong', {}, won(p.amount)), h('button', { class: 'textbtn', onclick: () => { if (offline()) return; const { id, ...data } = p; save({ [`pays/${id}`]: null }); toast('보낸 내역을 지웠어요.', '되돌리기', () => save({ [`pays/${id}`]: data })); } }, '지우기'))))) : null) : null;
    const group = (label, list) => list.length ? h('section', { class: 'costday' }, h('div', { class: 'h3row' }, h('h3', {}, label), h('span', { class: 'hint' }, won(list.reduce((n, c) => n + krwOf(c), 0)))),
      h('ul', {}, list.sort((a, b) => (a.at || 0) - (b.at || 0)).map(c => h('li', {}, h('button', { onclick: () => editCost({ id: c.id, ...S.trip.costs[c.id] }) }, h('i', { style: `background:${(CATS[c.cat] || CATS.etc)[1]}` }),
        h('span', {}, h('b', {}, c.name || CATS.etc[0]), h('small', {}, `${who(c.payer)} 결제 · ${isOwn(c) ? '개인' : Object.keys(shares(c, m)).length === Object.keys(m).length ? '모두' : Object.keys(shares(c, m)).map(who).join(', ')}`), c.memo ? h('small', { class: 'cmemo' }, c.memo) : null),
        h('span', { class: 'amt' }, h('b', {}, c.cur === 'KRW' ? won(krwOf(c)) : money(c.amount, c.cur)), c.cur === 'KRW' ? null : h('small', {}, won(krwOf(c))))))))) : null;
    return h('div', { class: 'ledger' }, baseRate(), head, h('button', { class: 'btn main wide', onclick: () => editCost() }, '+ 지출 넣기'), settle, calculator(),
      group('여행 전 준비', costs.filter(c => !ds.includes(c.day))), ds.map((d, i) => group(`${i + 1}일차 · ${dayName(d)}`, costs.filter(c => c.day === d))),
      h('p', { class: 'hint src' }, '환율: ', link('https://www.exchangerate-api.com', '', 'Rates By Exchange Rate API'), ' · 카드사 환율과 조금 다를 수 있어요.'));
  }

  /* ---------- 여행 기록 ---------- */
  const MOODS = ['😆', '🥰', '😋', '🥹', '😎', '🥱', '😵‍💫', '🥶'];
  const watch = 'IntersectionObserver' in window ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { watch.unobserve(e.target); e.target.sharpen?.(); } }, { rootMargin: '300px' }) : null;
  const queue = new Map();
  function polaroid(ps, i, tilt) {
    const [pid, thumb] = ps[i], trip = S.id, img = h('img', { src: bigPhotos.get(pid) || thumb, alt: `사진 ${i + 1}`, class: bigPhotos.has(pid) ? '' : 'soft' });
    if (!bigPhotos.has(pid)) {
      img.sharpen = () => {
        if (!queue.has(pid)) queue.set(pid, t.store().getPhoto(trip, pid).finally(() => queue.delete(pid)));
        queue.get(pid).then(big => { if (!isPhoto(big)) return; bigPhotos.set(pid, big); img.src = big; img.classList.remove('soft'); }).catch(e => console.warn(e));
      };
      if (watch) watch.observe(img); else img.sharpen();
    }
    return h('button', { type: 'button', class: 'pola', style: `--r:${tilt}deg`, 'aria-label': `사진 ${i + 1} 크게 보기`, onclick: () => viewPhotos(ps, i) }, img);
  }
  const TILT = [-2.2, 1.6, -1.1, 2.4, -1.8, 1.2, -2.6, 1.9];
  function editNote(n = {}) {
    if (offline()) return;
    const isNew = !n.id, ds = days();
    let mood = n.mood || '';
    const text = h('textarea', { rows: 5, maxLength: 1000, value: n.text || '', placeholder: '오늘 제일 좋았던 순간은?', class: 'pen' });
    const day = h('select', {}, ds.map((d, i) => h('option', { value: d }, `${i + 1}일차 (${dayName(d)})`)));
    day.value = ds.includes(n.day) ? n.day : ds.includes(localDay()) ? localDay() : ds[0];
    const photos = photoField(n);
    openSheet(isNew ? '오늘을 남겨요' : '기록 고치기', [photos.el, field('한 줄이어도 좋아요', text),
      h('div', { class: 'field' }, h('span', { class: 'lb' }, '오늘의 기분'), pick(MOODS.map(x => [x, x]), () => mood, x => { mood = mood === x ? '' : x; })), field('날짜', day)], '남기기', () => {
      if (photos.ready?.() === false) return false;
      if (!text.value.trim() && !photos.el?.querySelector('.photogrid img')) { toast('사진이나 글을 하나 남겨주세요.'); return false; }
      if (!isNew && !stillThere('diary', n.id)) return;
      const id = n.id || newId(10), patch = diff('diary/' + id, isNew ? {} : n, { text: text.value.trim(), mood, day: day.value });
      if (isNew) {
        const w = weather(day.value);
        Object.assign(patch, { [`diary/${id}/at`]: Date.now(), [`diary/${id}/by`]: S.me || '' });
        if (w && !w.past) patch[`diary/${id}/w`] = `${sky(w.code)[0]}|${w.max}|${w.min}`; // 나중에 예보가 사라져도 그날 날씨가 남도록
      }
      if (Object.keys(patch).length) save(patch);
      photos.commit('diary', id);
    }, isNew ? null : () => remove('diary', { ...n, name: '기록' }));
  }
  function note(n) {
    const ps = photosOf(n), all = Object.entries(n.hearts || {}), myHearts = all.filter(([id, x]) => id === uid || (S.me && x === S.me)), mine = myHearts.length > 0;
    const hearts = [...new Set(all.map(([, x]) => x))]; // 같은 이름은 기기가 달라도 하트 하나
    const at = n.at ? new Date(n.at) : null;
    return h('article', { class: 'note' },
      ps.length ? h('div', { class: 'polas' + (ps.length === 1 ? ' one' : '') }, ps.map((p, i) => polaroid(ps, i, TILT[(i + String(n.id).charCodeAt(0)) % TILT.length]))) : null,
      n.text ? h('p', { class: 'pen' }, n.text) : null,
      h('div', { class: 'notefoot' }, n.mood ? h('span', { class: 'mood' }, n.mood) : null, h('span', { class: 'sign' }, n.by || '누군가', at ? h('small', {}, `${at.getHours() < 12 ? '오전' : '오후'} ${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')}`) : null),
        h('button', { class: 'textbtn', onclick: () => editNote(n) }, '고치기'),
        h('button', { class: 'heart' + (mine ? ' on' : ''), 'aria-pressed': String(mine), 'aria-label': mine ? '하트 취소' : '하트 누르기', title: hearts.join(', '), onclick: () => save(mine ? Object.fromEntries(myHearts.map(([id]) => [`diary/${n.id}/hearts/${id}`, null])) : { [`diary/${n.id}/hearts/${uid}`]: S.me || '친구' }) }, mine ? '♥' : '♡', hearts.length ? h('small', {}, hearts.slice(0, 3).join(', ') + (hearts.length > 3 ? ` 외 ${hearts.length - 3}` : '')) : null)));
  }
  function diary() {
    const ds = days(), all = entries(S.trip.diary).sort((a, b) => (a.at || 0) - (b.at || 0)), today = localDay(), shots = all.flatMap(photosOf);
    const cover = shots.at(-1);
    const head = h('section', { class: 'cover' + (cover ? ' photo' : '') });
    if (cover) { const img = h('img', { src: bigPhotos.get(cover[0]) || cover[1], alt: '' }); head.append(img); if (!bigPhotos.has(cover[0])) t.store().getPhoto(S.id, cover[0]).then(b => { if (isPhoto(b)) { bigPhotos.set(cover[0], b); img.src = b; } }).catch(e => console.warn(e)); }
    head.append(h('div', {}, h('h2', { class: 'pen' }, S.trip.meta.title), h('p', {}, `${ds[0].replaceAll('-', '.')} – ${ds.at(-1).slice(5).replace('-', '.')}`), h('p', {}, shots.length || all.length ? `사진 ${shots.length}장, 이야기 ${all.length}개` : '사진 한 장, 한 줄이면 충분해요')));
    const old = all.filter(n => !ds.includes(n.day));
    const page = (d, i, notes) => {
      const seen = notes.find(n => /^\w+\|-?\d+\|-?\d+$/.test(n.w || ''))?.w.split('|'), live = weather(d);
      const w = seen && skyIcon(seen[0]) ? [skyIcon(seen[0]), seen[1]] : live && !live.past ? [skyIcon(sky(live.code)[0]), live.max] : null;
      const way = composeDay(S.trip, d).filter(r => r.kind === 'place' || r.kind === 'etc').map(r => rowText(r).title).filter(Boolean);
      return h('section', { class: 'page' + (d > today && !notes.length ? ' later' : ''), style: `--c:${colorOf(i)}` },
        h('div', { class: 'pagehead' }, h('b', { class: 'pen' }, `Day ${i + 1}`), h('span', {}, dayName(d)), w ? h('span', { class: 'sky' }, icRaw(w[0]), `${w[1]}°`) : null, h('button', { class: 'write', onclick: () => editNote({ day: d }) }, '+ 남기기')),
        way.length ? h('p', { class: 'way' }, way.join(' → ')) : null,
        notes.length ? notes.map(note) : h('p', { class: 'pen blank' }, d > today ? '아직 오지 않은 하루' : '이 날은 어떤 하루였나요?'));
    };
    return h('div', { class: 'diary' }, head, ds.map((d, i) => page(d, i, all.filter(n => n.day === d))), old.length ? h('section', { class: 'page' }, h('div', { class: 'pagehead' }, h('b', { class: 'pen' }, '그리고')), old.map(note)) : null);
  }

  return { ledger, diary, editCost, editNote, editMates };
}
