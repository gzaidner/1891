// Bridge for the pages embedded from claude.ai (web/public/pages/*.html).
// Those pages were written against claude.ai's `claude.use("db")` / `claude.use("user")` store.
// Here the same API is served from this app's Firestore, so they share its sign-in and access list.
// Each page gets its own namespace (prefix), so its collections never collide with the app's
// (e.g. the שבצק's "config/main" lives at "sz_config/main").
import {
  doc, collection, getDoc, setDoc, deleteDoc, addDoc, getDocs, onSnapshot,
  query, where, orderBy, limit,
} from 'firebase/firestore';
import { getFs, currentEmail } from './fb.js';

// copy into this window's realm (objects made inside an iframe fail Firestore's plain-object check)
const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
// Firestore can't store an array directly inside an array
const enc = v => Array.isArray(v) ? v.map(x => (Array.isArray(x) ? { _a: enc(x) } : enc(x)))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v;
const dec = v => Array.isArray(v) ? v.map(x => (x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 1 && Array.isArray(x._a) ? dec(x._a) : dec(x)))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)])) : v;

const err = e => {
  const c = e && e.code;
  // the pages treat a refused write as "no permission to edit" when it arrives as invalid_argument
  const code = c === 'permission-denied' ? 'invalid_argument'
    : c === 'resource-exhausted' ? 'resource_exhausted'
    : c === 'invalid-argument' ? 'invalid_argument' : 'unavailable';
  return { code, message: (e && e.message) || String(e) };
};

const segs = p => String(p).split('/').filter(Boolean);
// "a/b/c/d" (document) -> collection "<ns>_a__b__c", id "d"; "a" (collection) -> "<ns>_a"
const colName = (ns, parts) => `${ns}_${parts.join('__')}`;
function docPath(ns, path) {
  const s = segs(path);
  if (s.length < 2 || s.length % 2) throw new TypeError('document path needs an even number of segments: ' + path);
  return [colName(ns, s.slice(0, -1)), s[s.length - 1]];
}
function colPath(ns, path) {
  const s = segs(path);
  if (!s.length || s.length % 2 === 0) throw new TypeError('collection path needs an odd number of segments: ' + path);
  return colName(ns, s);
}

const meta = s => ({ fromCache: s.metadata.fromCache, hasPendingWrites: s.metadata.hasPendingWrites });
const docSnap = s => {
  const exists = s.exists();
  const data = exists ? dec(s.data()) : undefined;
  return { id: s.id, exists, data: () => data, metadata: meta(s) };
};
const querySnap = s => {
  const docs = s.docs.map(docSnap);
  return {
    docs, size: docs.length, empty: !docs.length, metadata: meta(s),
    docChanges: () => s.docChanges().map(c => ({ type: c.type, doc: docSnap(c.doc), oldIndex: c.oldIndex, newIndex: c.newIndex })),
  };
};

function makeDb(ns) {
  const fs = getFs();
  const docRef = (path) => {
    const [c, id] = docPath(ns, path);
    const r = doc(fs, c, id);
    return {
      id, path,
      get: () => getDoc(r).then(docSnap, e => { throw err(e); }),
      set: data => setDoc(r, enc(clone(data))).catch(e => { throw err(e); }),
      update: data => setDoc(r, enc(clone(data)), { merge: true }).catch(e => { throw err(e); }),
      delete: () => deleteDoc(r).catch(e => { throw err(e); }),
      acquire: async () => ({ acquired: true }),
      onSnapshot: (ok, bad) => onSnapshot(r, { includeMetadataChanges: true }, s => ok(docSnap(s)), e => bad && bad(err(e))),
      collection: sub => colRef(path + '/' + sub),
    };
  };
  const makeQuery = (cname, cons) => ({
    where: (f, op, v) => makeQuery(cname, [...cons, where(f, op, clone(v))]),
    orderBy: (f, dir) => makeQuery(cname, [...cons, orderBy(f, dir || 'asc')]),
    limit: n => makeQuery(cname, [...cons, limit(n)]),
    get: () => getDocs(query(collection(fs, cname), ...cons)).then(querySnap, e => { throw err(e); }),
    onSnapshot: (ok, bad) => onSnapshot(query(collection(fs, cname), ...cons), { includeMetadataChanges: true }, s => ok(querySnap(s)), e => bad && bad(err(e))),
  });
  const colRef = (path) => {
    const cname = colPath(ns, path);
    return {
      path,
      ...makeQuery(cname, []),
      doc: id => docRef(path + '/' + (id || doc(collection(fs, cname)).id)),
      add: data => addDoc(collection(fs, cname), enc(clone(data))).then(r => docRef(path + '/' + r.id), e => { throw err(e); }),
    };
  };
  return Object.freeze({ doc: docRef, collection: colRef });
}

function makeUser() {
  const me = () => currentEmail() || null;
  return Object.freeze({
    id: async () => me(),
    me: async () => ({ id: me(), name: (me() || '').split('@')[0] }),
    profiles: async ids => Object.fromEntries((ids || []).map(id => [id, { id, name: String(id || '').split('@')[0] }])),
    search: async () => [],
    isOwner: async () => false,
    canEdit: async () => true,
    can: async () => (typeof window.__canWrite === 'boolean' ? window.__canWrite : null), // set by the page shell from the role
  });
}

const dbs = {};
export function installBridge() {
  window.__claudeUse = async (name, ns) => {
    if (!getFs()) return null;
    if (name === 'db') return (dbs[ns] = dbs[ns] || makeDb(ns));
    if (name === 'user') return makeUser();
    return null;
  };
}

// one-time import of data exported from the claude.ai pages: { docs: { "<ns>_<col>/<id>": {...} } }
// only the documents of the given namespaces are written (e.g. ['sz'] on the שבצק page)
export async function importDocs(json, namespaces) {
  const fs = getFs();
  const ok = p => namespaces.some(ns => p.startsWith(ns + '_'));
  const entries = Object.entries(json && json.docs || {}).filter(([p]) => ok(p));
  if (!entries.length) throw new Error('אין בקובץ נתונים לעמוד הזה.');
  for (const [p] of entries) if (segs(p).length !== 2) throw new Error('נתיב לא צפוי בקובץ: ' + p);
  let n = 0;
  for (const [p, data] of entries) {
    const s = segs(p);
    await setDoc(doc(fs, s[0], s[1]), enc(clone(data)));
    n++;
  }
  return n;
}
