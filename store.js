// 저장소: Firebase(함께 쓰기) 또는 이 기기(체험 모드). 두 쪽 모두 같은 함수를 제공한다.
export function setPath(root, path, value) {
  const keys = path.split('/');
  let o = root;
  for (const k of keys.slice(0, -1)) o = o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {});
  const last = keys[keys.length - 1];
  if (value === null || value === undefined) delete o[last];
  else o[last] = value;
}

const cacheKey = id => 'trip:' + id;
export const readCache = id => { try { return JSON.parse(localStorage.getItem(cacheKey(id))); } catch { return null; } };
export const dropCache = id => { try { localStorage.removeItem(cacheKey(id)); localStorage.removeItem('sync:' + id); } catch { /* 무시 */ } };
// 자리가 모자라면 작은 사진을 빼고라도 일정 글은 남긴다
export const writeCache = (id, t) => {
  for (const drop of [false, true]) {
    try { localStorage.setItem(cacheKey(id), JSON.stringify(t, drop ? (k, v) => (k === 'photos' ? undefined : v) : undefined)); return true; } catch { /* 다음 방법 */ }
  }
  return false;
};
// 이 기기에 저장된 일정이 언제 것인지
export const stampSync = id => { try { localStorage.setItem('sync:' + id, String(Date.now())); } catch { /* 무시 */ } };
export const syncedAt = id => { try { return Number(localStorage.getItem('sync:' + id)) || 0; } catch { return 0; } };

function localStore() {
  const subs = new Map();
  const emit = id => subs.get(id)?.(readCache(id));
  addEventListener('storage', e => { if (e.key?.startsWith('trip:')) emit(e.key.slice(5)); });
  return {
    mode: 'local',
    async create(id, trip) { writeCache(id, trip); },
    subscribe(id, cb) { subs.set(id, cb); emit(id); return () => subs.delete(id); },
    async update(id, patch) {
      const t = readCache(id) || {};
      for (const [k, v] of Object.entries(patch)) setPath(t, k, v);
      writeCache(id, t);
      emit(id);
    },
    presence() { return () => {}; },
    onConnection(cb) { cb(true); },
  };
}

// 비밀번호 원문은 어디에도 저장하지 않고, 여행 주소를 섞어 만든 값만 보낸다
async function lockHash(id, pw) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pw.trim().normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('trip:' + id), iterations: 300000 }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const AUTH_FLAG = 'tripAuth';

async function fireStore(config) {
  const { initializeApp } = await import('./lib/firebase-app.js');
  const f = await import('./lib/firebase-database.js');
  const fb = initializeApp(config);
  // 기기마다 익명 표를 하나 받는다. 비밀번호를 쓰는 여행이 있을 때만 필요하다.
  let auth, mod;
  const ready = async () => {
    mod ||= await import('./lib/firebase-auth.js');
    auth ||= mod.getAuth(fb);
    await Promise.race([auth.authStateReady(), new Promise(r => setTimeout(r, 4000))]);
  };
  const signIn = async () => {
    await ready();
    if (!auth.currentUser) await mod.signInAnonymously(auth);
    localStorage.setItem(AUTH_FLAG, '1');
    return auth.currentUser.uid;
  };
  if (localStorage.getItem(AUTH_FLAG)) await ready().catch(() => {});
  const db = f.getDatabase(fb);
  const at = (id, sub = '') => f.ref(db, `trips/${id}${sub}`);
  return {
    mode: 'shared',
    create: (id, trip) => f.set(at(id), trip),
    subscribe: (id, cb, fail) => f.onValue(at(id), s => { const v = s.val(); if (v?.meta && writeCache(id, v)) stampSync(id); cb(v); }, fail),
    update: (id, patch) => f.update(at(id), Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? null : v]))),
    presence(id, uid, name) {
      const me = at(id, '/online/' + uid);
      const stop = f.onValue(f.ref(db, '.info/connected'), s => {
        if (!s.val()) return;
        f.onDisconnect(me).remove().catch(() => {});
        f.set(me, name).catch(() => {});
      });
      return () => { stop(); f.remove(me).catch(() => {}); };
    },
    // 작은 사진은 일정 안에, 큰 사진은 따로 둔다 (일정을 열 때마다 큰 사진까지 받지 않도록)
    addPhoto: (id, path, pid, { thumb, full }) => f.update(f.ref(db), { [`photos/${id}/${pid}`]: full, [`trips/${id}/${path}/photos/${pid}`]: thumb }),
    getPhoto: (id, pid) => new Promise((ok, no) => f.onValue(f.ref(db, `photos/${id}/${pid}`), s => ok(s.val()), no, { onlyOnce: true })),
    dropPhotos: (id, pids) => f.update(f.ref(db, 'photos/' + id), Object.fromEntries(pids.map(p => [p, null]))),
    // 비밀번호를 새로 걸거나 바꾼다. 바꾸면 나머지 사람은 새 비밀번호를 다시 넣어야 한다.
    async lock(id, pw) {
      const [me, hash] = await Promise.all([signIn(), lockHash(id, pw)]);
      await f.update(f.ref(db), { [`locks/${id}`]: hash, [`members/${id}/${me}`]: hash, [`trips/${id}/meta/locked`]: true });
    },
    async unlock(id) {
      const me = await signIn();
      await f.update(f.ref(db), { [`locks/${id}`]: null, [`members/${id}/${me}`]: null, [`trips/${id}/meta/locked`]: null });
    },
    async enter(id, pw) {
      const [me, hash] = await Promise.all([signIn(), lockHash(id, pw)]);
      await f.set(f.ref(db, `members/${id}/${me}`), hash);
    },
    onConnection: cb => f.onValue(f.ref(db, '.info/connected'), s => cb(!!s.val())),
  };
}

export const openStore = config => (config?.databaseURL ? fireStore(config) : Promise.resolve(localStore()));
