import { doc, setDoc } from 'firebase/firestore';
import { auth, db, fbSignOut } from '../firebase';
import { canonicalJson } from './receiptIntegrity';
import { sha256Hex } from './sha256Vault';

export type SecurityAuditAction =
  | 'PANIC_LOCKDOWN_STARTED'
  | 'PANIC_LOCKDOWN_COMPLETE'
  | 'POLICY_RULE_SAVED'
  | 'POLICY_ACTION_EXECUTED'
  | 'DSAR_DISPATCHED'
  | 'DSAR_RESPONSE_SIGNED'
  | 'DSAR_ESCALATED'
  | 'THREAT_FEED_INGESTED';

export interface SecurityAuditRecord {
  action: SecurityAuditAction;
  issuedAt: string;
  receipt: string;
  metadata: Record<string, string | number | boolean | null>;
}

/**
 * Writes metadata-only audit records. PII, access tokens, raw feed entries,
 * and plaintext file contents are intentionally not accepted by this helper.
 */
export async function recordSecurityAudit(
  uid: string,
  action: SecurityAuditAction,
  metadata: Record<string, string | number | boolean | null> = {},
): Promise<{ receipt: string; firestorePersisted: boolean }> {
  const issuedAt = new Date().toISOString();
  const digest = await sha256Hex(canonicalJson({ action, issuedAt, metadata }));
  const record: SecurityAuditRecord = { action, issuedAt, receipt: digest, metadata };

  try {
    await setDoc(doc(db, 'users', uid, 'securityAudit', digest), record);
    return { receipt: digest, firestorePersisted: true };
  } catch {
    // The caller receives the receipt even when Firestore is unavailable. The
    // UI must say LOCAL ONLY rather than implying the event was cloud-sealed.
    return { receipt: digest, firestorePersisted: false };
  }
}

/** Revoke the currently-held Google access token when one exists. */
export async function revokeCurrentOAuthSession(accessToken: string | null): Promise<boolean> {
  if (!accessToken) return false;
  try {
    const response = await fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(accessToken)}`,
      { method: 'POST', mode: 'cors' },
    );
    return response.ok;
  } catch {
    return false;
  }
}

export interface CachePurgeResult {
  localStorage: boolean;
  sessionStorage: boolean;
  cacheStorage: number;
  indexedDb: number;
  serviceWorkers: number;
}

/**
 * Remove browser-resident volatile state. This is deliberately explicit about
 * the databases owned by the enclave and never touches unrelated origins.
 */
export async function purgeVolatileClientState(options: { full?: boolean } = {}): Promise<CachePurgeResult> {
  const full = options.full !== false;
  let localStorageCleared = false;
  let sessionStorageCleared = false;

  try {
    localStorage.clear();
    localStorageCleared = true;
  } catch {
    // Storage can be disabled in private browsing.
  }
  try {
    sessionStorage.clear();
    sessionStorageCleared = true;
  } catch {
    // Storage can be disabled in private browsing.
  }

  let cacheStorage = 0;
  if (typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      await Promise.all(names.map(async (name) => {
        if (await caches.delete(name)) cacheStorage += 1;
      }));
    } catch {
      // CacheStorage is optional.
    }
  }

  const enclaveDatabases = ['agape-sovereign-db', 'agape-sovereign-vault', 'agape-sovereign-policy'];
  let indexedDb = 0;
  if (typeof indexedDB !== 'undefined') {
    for (const name of enclaveDatabases) {
      try {
        await new Promise<void>((resolve) => {
          const request = indexedDB.deleteDatabase(name);
          request.onsuccess = () => { indexedDb += 1; resolve(); };
          request.onerror = () => resolve();
          request.onblocked = () => resolve();
        });
      } catch {
        // Continue purging the remaining owned stores.
      }
    }
  }

  let serviceWorkers = 0;
  if (full && typeof navigator !== 'undefined' && navigator.serviceWorker) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      const results = await Promise.all(registrations.map((registration) => registration.unregister()));
      serviceWorkers = results.filter(Boolean).length;
    } catch {
      // Service workers are not available in every browser context.
    }
  }

  // Inform sibling tabs before the local channel disappears with the storage.
  try {
    const channel = new BroadcastChannel('agape-sovereign-lockdown');
    channel.postMessage({ type: 'PANIC_LOCKDOWN', issuedAt: new Date().toISOString() });
    channel.close();
  } catch {
    // BroadcastChannel is optional.
  }

  return {
    localStorage: localStorageCleared,
    sessionStorage: sessionStorageCleared,
    cacheStorage,
    indexedDb,
    serviceWorkers,
  };
}

export async function executePanicLockdown(params: {
  uid: string;
  accessToken: string | null;
}): Promise<{ receipt: string; firestorePersisted: boolean; steps: string[] }> {
  const steps: string[] = [];
  const started = await recordSecurityAudit(params.uid, 'PANIC_LOCKDOWN_STARTED', {
    scope: 'current-browser-enclave',
    biometric: true,
  });
  steps.push(started.firestorePersisted ? 'START_AUDIT_SEALED' : 'START_AUDIT_LOCAL_ONLY');

  const oauthRevoked = await revokeCurrentOAuthSession(params.accessToken);
  steps.push(oauthRevoked ? 'GOOGLE_OAUTH_TOKEN_REVOKED' : 'GOOGLE_OAUTH_TOKEN_NOT_PRESENT_OR_UNREACHABLE');

  const purged = await purgeVolatileClientState({ full: true });
  steps.push(`VOLATILE_STATE_PURGED:${Object.values(purged).filter(Boolean).length}`);
  steps.push('FIREBASE_SESSION_TERMINATION_REQUESTED');

  const completed = await recordSecurityAudit(params.uid, 'PANIC_LOCKDOWN_COMPLETE', {
    scope: 'current-browser-enclave',
    steps: steps.join('|'),
    oauthRevoked,
    localStorageCleared: purged.localStorage,
    sessionStorageCleared: purged.sessionStorage,
    cacheStoragePurged: purged.cacheStorage,
    indexedDbPurged: purged.indexedDb,
    serviceWorkersUnregistered: purged.serviceWorkers,
  });
  steps.push(completed.firestorePersisted ? 'COMPLETE_AUDIT_SEALED' : 'COMPLETE_AUDIT_LOCAL_ONLY');

  try {
    await fbSignOut(auth);
    steps.push('FIREBASE_SESSION_TERMINATED');
  } catch {
    steps.push('FIREBASE_SESSION_TERMINATION_FAILED');
  }

  return { receipt: completed.receipt, firestorePersisted: completed.firestorePersisted, steps };
}

/** Used by policy NUKE rules; does not terminate auth or unregister the app. */
export async function executePolicyNuke(uid: string): Promise<{ receipt: string; firestorePersisted: boolean }> {
  const purged = await purgeVolatileClientState({ full: false });
  return recordSecurityAudit(uid, 'POLICY_ACTION_EXECUTED', {
    action: 'NUKE',
    localStorageCleared: purged.localStorage,
    sessionStorageCleared: purged.sessionStorage,
    cacheStoragePurged: purged.cacheStorage,
    indexedDbPurged: purged.indexedDb,
  });
}
