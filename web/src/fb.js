// Firebase: Google sign-in + a thin Firestore adapter with the same shape backend.js
// used against the claude.ai shared store (doc(path).get/set/delete/onSnapshot, collection().onSnapshot).
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, signInWithCredential, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut as fbSignOut, getRedirectResult } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, doc, collection, getDoc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import { firebaseConfig } from './firebase-config.js';

// test builds only (VITE_EMULATOR=1): talk to the local Firebase emulators
const EMU = import.meta.env.VITE_EMULATOR === '1';
const cfg = EMU ? { apiKey: 'demo', authDomain: 'localhost', projectId: 'demo-hr1891', appId: 'demo' } : firebaseConfig;
export const configured = !!(cfg.apiKey && cfg.projectId);
let app, auth, fs;
if (configured) {
  app = initializeApp(cfg);
  auth = getAuth(app);
  auth.languageCode = 'he';
  fs = initializeFirestore(app, { ignoreUndefinedProperties: true });
  if (EMU) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(fs, '127.0.0.1', 8080);
    window.__testSignIn = email => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true }))); }
  getRedirectResult(auth).catch(() => {});
}

export const getFs = () => fs || null;

export function watchUser(fn) {
  if (!configured) { fn(null); return () => {}; }
  return onAuthStateChanged(auth, fn);
}
export async function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    // No redirect fallback: the Google page lives on firebaseapp.com, and browsers that split storage per site
    // (iPhone Safari, in-app browsers such as WhatsApp's) lose the sign-in on the way back ("missing initial state").
    if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment' || e.code === 'auth/web-storage-unsupported')) throw { code: 'app/google-blocked' };
    if (e && (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request')) return;
    throw e;
  }
}
// any e-mail address: e-mail + password, verified by a link sent to the address
const actionSettings = () => ({ url: location.origin + location.pathname });
// pasted addresses often carry invisible direction marks or spaces (Firebase then says the address is invalid)
export const cleanEmail = e => String(e || '').replace(/[\s\u00a0\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/^mailto:/i, '').toLowerCase();
export const signInEmail = (email, pw) => signInWithEmailAndPassword(auth, cleanEmail(email), pw);
export async function signUpEmail(email, pw) {
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail(email), pw);
  await sendEmailVerification(cred.user, actionSettings()).catch(() => sendEmailVerification(cred.user));
}
export const resendVerification = () => sendEmailVerification(auth.currentUser, actionSettings()).catch(() => sendEmailVerification(auth.currentUser));
export const resetPassword = email => sendPasswordResetEmail(auth, cleanEmail(email), actionSettings()).catch(() => sendPasswordResetEmail(auth, cleanEmail(email)));
export async function reloadUser() { await auth.currentUser?.reload(); await auth.currentUser?.getIdToken(true); return auth.currentUser; }
export const signOut = () => fbSignOut(auth).then(() => location.reload());

const err = e => { const x = new Error(e?.message || String(e)); x.code = (e?.code || '').replace(/-/g, '_'); return x; };
// Firestore can't store an array directly inside an array: wrap inner arrays as { _a: [...] }
const enc = v => Array.isArray(v) ? v.map(x => (Array.isArray(x) ? { _a: enc(x) } : enc(x)))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v;
const dec = v => Array.isArray(v) ? v.map(x => (x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 1 && Array.isArray(x._a) ? dec(x._a) : dec(x)))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec(x)])) : v;
const snap = s => ({ exists: s.exists(), id: s.id, data: () => dec(s.data()) });
export const db = {
  doc(path) {
    const r = doc(fs, path);
    return {
      get: () => getDoc(r).then(snap, e => { throw err(e); }),
      set: data => setDoc(r, enc(data)).catch(e => { throw err(e); }),
      delete: () => deleteDoc(r).catch(e => { throw err(e); }),
      onSnapshot: (ok, bad) => onSnapshot(r, s => ok(snap(s)), e => bad && bad(err(e))),
    };
  },
  collection(name) {
    return {
      onSnapshot: (ok, bad) => onSnapshot(collection(fs, name), s => ok({ docs: s.docs.map(snap) }), e => bad && bad(err(e))),
    };
  },
};

// ---------- access list: access/main { admins: [emails], users: [emails] } ----------
export const currentEmail = () => (auth?.currentUser?.email || '').toLowerCase();
export async function readAccess() {
  const s = await getDoc(doc(fs, 'access/main'));
  return s.exists() ? s.data() : { admins: [], users: [] };
}
// merge: the reports app writes only admins/users, the 1891 admin page also writes m1 (מחלקה 1 editors)
export const writeAccess = data => setDoc(doc(fs, 'access/main'), data, { merge: true });
// מחלקה 1 editors have a marker role_m1/<email>, kept by the admin page next to access/main.m1 (the rules check access/main)
export async function isM1Editor() {
  const e = (auth && auth.currentUser && auth.currentUser.email || '').toLowerCase();
  if (!e) return false;
  try { return (await getDoc(doc(fs, 'role_m1', e))).exists(); } catch { return false; }
}
// a read that succeeds means the security rules let this user in
export async function checkAccess() {
  try { await getDoc(doc(fs, 'config/main')); return true; }
  catch (e) { if (e?.code === 'permission-denied') return false; throw e; }
}
