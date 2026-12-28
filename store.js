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
export const writeCache = (id, t) => { try { localStorage.setItem(cacheKey(id), JSON.stringify(t)); } catch { /* 저장 공간 부족 시 무시 */ } };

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

async function fireStore(config) {
  const { initializeApp } = await import('./lib/firebase-app.js');
  const f = await import('./lib/firebase-database.js');
  const db = f.getDatabase(initializeApp(config));
  const at = (id, sub = '') => f.ref(db, `trips/${id}${sub}`);
  return {
    mode: 'shared',
    create: (id, trip) => f.set(at(id), trip),
    subscribe: (id, cb, fail) => f.onValue(at(id), s => { const v = s.val(); if (v?.meta) writeCache(id, v); cb(v); }, fail),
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
    onConnection: cb => f.onValue(f.ref(db, '.info/connected'), s => cb(!!s.val())),
  };
}

export const openStore = config => (config?.databaseURL ? fireStore(config) : Promise.resolve(localStore()));
