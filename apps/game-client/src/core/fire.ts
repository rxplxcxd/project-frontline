/**
 * The account service (Firebase, free plan). Loaded only when somebody signs in or has done so before: nobody else pays for it with download or talks
 * to it. The values below are the public ones every page of such a project carries; what may be read and written is decided by `firestore.rules`.
 */
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, GoogleAuthProvider, indexedDBLocalPersistence, initializeAuth,
  onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, runTransaction, serverTimestamp } from 'firebase/firestore/lite';
import type { Profile } from '@frontline/game-core';
import type { Remote, Stored } from './sync';

const CONFIG = {
  apiKey: 'AIzaSyCZSxNceGgtbjSSwa0Lj3UZNDxs5Ac-n-k',
  authDomain: 'frontline-9c8d5.firebaseapp.com',
  projectId: 'frontline-9c8d5',
  storageBucket: 'frontline-9c8d5.firebasestorage.app',
  messagingSenderId: '806997439408',
  appId: '1:806997439408:web:914b39394cec98ea171c75',
  measurementId: 'G-WLVS41YV3E'
};

const app = initializeApp(CONFIG), auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver }), db = getFirestore(app);
// the tests bring their own service
const local = import.meta.env.VITE_ACCOUNTS as string | undefined;
if (local) {
  const [a, d] = local.split(',').map(Number) as [number, number];
  connectAuthEmulator(auth, `http://127.0.0.1:${a}`, { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', d);
}

export interface Who { uid: string; email: string; checked: boolean }
const who = (u: User | null): Who | null => (u ? { uid: u.uid, email: u.email ?? '', checked: u.emailVerified } : null);

export const watch = (f: (w: Who | null) => void): void => void onAuthStateChanged(auth, (u) => f(who(u)));
export const enter = async (mail: string, pass: string): Promise<void> => void (await signInWithEmailAndPassword(auth, mail, pass));
export async function register(mail: string, pass: string): Promise<void> {
  const c = await createUserWithEmailAndPassword(auth, mail, pass);
  await sendEmailVerification(c.user).catch(() => undefined);
}
export async function google(): Promise<void> {
  const g = new GoogleAuthProvider();
  g.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, g);
}
export const forgot = (mail: string): Promise<void> => sendPasswordResetEmail(auth, mail);
export const leave = (): Promise<void> => signOut(auth);

const at = (uid: string) => doc(db, 'profiles', uid);
/** Everything the account holds, then the account itself. */
export async function erase(): Promise<void> {
  const u = auth.currentUser;
  if (!u) return;
  // the service deletes only for somebody who came in just now: asked before the first thing is gone, not after it
  const t = await u.getIdTokenResult();
  if (Date.now() - Date.parse(t.authTime) > 4 * 60_000) throw Object.assign(new Error(), { code: 'auth/requires-recent-login' });
  await deleteDoc(at(u.uid));
  await deleteUser(u);
}
/** Is there still an account? Deleted on another device, this one goes on being let in for up to an hour. */
export async function alive(): Promise<boolean> {
  try {
    await auth.currentUser?.reload();
    return !!auth.currentUser;
  } catch (e) {
    if (/user-not-found|user-token-expired|user-disabled|invalid-user-token/.test((e as { code?: string }).code ?? '')) return false;
    throw e;
  }
}

export const remote = (uid: string): Remote => ({
  alive,
  async read() {
    const d = await getDoc(at(uid));
    return d.exists() ? (d.data() as Stored) : null;
  },
  write: (rev: number, profile: Profile) => runTransaction(db, async (t) => {
    const d = await t.get(at(uid));
    if (((d.data() as Stored | undefined)?.rev ?? 0) !== rev) return false;
    t.set(at(uid), { rev: rev + 1, saved: serverTimestamp(), profile });
    return true;
  }),
});
