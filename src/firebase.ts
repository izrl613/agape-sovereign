import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signOut } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getPerformance } from 'firebase/performance';
import { getAnalytics, isSupported as isAnalyticsSupported, logEvent } from 'firebase/analytics';

const firebaseConfig = {
  apiKey: "mock-api-key",
  authDomain: "sovereign-nyc.firebaseapp.com",
  projectId: "sovereign-nyc",
  storageBucket: "sovereign-nyc.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const perf = typeof window !== 'undefined' ? getPerformance(app) : null;

export const analyticsPromise =
  typeof window !== 'undefined'
    ? isAnalyticsSupported().then((supported) => (supported ? getAnalytics(app) : null))
    : Promise.resolve(null);

export const logWebException = async (description: string, fatal = false) => {
  const analytics = await analyticsPromise;
  if (analytics) {
    logEvent(analytics, 'exception', { description, fatal });
  }
};
export const loginWithGoogle = async () => {
  console.log('Google login triggered');
  return { success: true };
};

export const loginAnonymously = async () => {
  return signInAnonymously(auth);
};

export const logout = async () => {
  return signOut(auth);
};
