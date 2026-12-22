/**
 * Firebase client — Agape Sovereign (project: agape-sovereign).
 *
 * Real authentication only. No fallbacks, no invented users:
 *  - Method 1: Passkey / WebAuthn via Cloud Functions (/api/auth/*)
 *  - Method 2: Sign in with Google (federated) — dual protection and
 *    grants the drive.file scope used to save the 26-month Identity
 *    Audit PDF into the user's own Google Drive.
 *  - Guest: real Firebase Anonymous auth (limited: no Drive save).
 *
 * The web API key below is a public client identifier (it also lives in
 * firebase-applet-config.json); access is governed by Firestore rules
 * and Google provider policy, not by hiding this value.
 */
import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInAnonymously,
  signInWithCustomToken,
  linkWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  getToken as getAppCheckToken,
  type AppCheck,
} from 'firebase/app-check';
import appletConfig from '../firebase-applet-config.json';

const firebaseConfig = {
  apiKey: appletConfig.apiKey,
  authDomain: appletConfig.authDomain,
  projectId: appletConfig.projectId,
  storageBucket: appletConfig.storageBucket,
  messagingSenderId: appletConfig.messagingSenderId,
  appId: appletConfig.appId,
  measurementId: appletConfig.measurementId,
};

export const app: FirebaseApp = getApps()[0] ?? initializeApp(firebaseConfig);

/**
 * Firebase App Check (reCAPTCHA Enterprise) — the project enforces App Check
 * on Identity Platform, Firestore, Storage and the auth/architect APIs.
 * Must be initialized before any Auth/Firestore call so the SDK attaches
 * a valid X-Firebase-AppCheck token.
 */
const APP_CHECK_SITE_KEY = '6Ld9cnAtAAAAAMkuGPJvIvp5S2cuWKlVzxxzyK4h';
let appCheckInstance: AppCheck | null = null;
if (typeof window !== 'undefined') {
  try {
    appCheckInstance = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn('Firebase App Check initialization failed:', err);
  }
}

/** Returns the current App Check token header, or {} if unavailable. */
export async function getAppCheckHeaders(): Promise<Record<string, string>> {
  if (!appCheckInstance) return {};
  try {
    const result = await getAppCheckToken(appCheckInstance, false);
    return result.token ? { 'X-Firebase-AppCheck': result.token } : {};
  } catch (err) {
    console.warn('Unable to obtain Firebase App Check token:', err);
    return {};
  }
}

export const auth = getAuth(app);
export const db = getFirestore(app, appletConfig.firestoreDatabaseId);

/** Thrown when the user closes a Google popup before completing it. */
export const GOOGLE_CANCELLED = 'GOOGLE_SIGNIN_CANCELLED';

function googleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  // drive.file: least-privilege scope — the app can only see/manage
  // files it created (the audit PDF), never the user's whole Drive.
  provider.addScope('https://www.googleapis.com/auth/drive.file');
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export interface GoogleSignInResult {
  user: User;
  accessToken: string | null;
}

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  try {
    const credential = await signInWithPopup(auth, googleProvider());
    const oauth = GoogleAuthProvider.credentialFromResult(credential);
    return { user: credential.user, accessToken: oauth?.accessToken ?? null };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(GOOGLE_CANCELLED);
    }
    throw err;
  }
}

/** Link Google onto an existing anonymous session (upgrade, keeps data). */
export async function linkGoogleToCurrentUser(): Promise<GoogleSignInResult> {
  if (!auth.currentUser) return signInWithGoogle();
  try {
    const credential = await linkWithPopup(auth.currentUser, googleProvider());
    const oauth = GoogleAuthProvider.credentialFromResult(credential);
    return { user: credential.user, accessToken: oauth?.accessToken ?? null };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/credential-already-in-use') {
      // Google account already has its own Agape account — sign into it.
      return signInWithGoogle();
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(GOOGLE_CANCELLED);
    }
    throw err;
  }
}

export async function signInGuest(): Promise<User> {
  const credential = await signInAnonymously(auth);
  return credential.user;
}

export { onAuthStateChanged, fbSignOut, signInWithCustomToken };
export type { User };
