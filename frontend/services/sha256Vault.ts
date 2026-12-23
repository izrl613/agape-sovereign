/**
 * SHA-256 Vault — zero-knowledge sealing for every identity vector.
 *
 * Real cryptography (Web Crypto), nothing simulated:
 *  - Every module entry is SHA-256 hashed on-device. The hash is the
 *    entry's public "SHA-256 ID" shown lit-up across the whole app.
 *  - The plaintext entry is AES-256-GCM encrypted on-device with a key
 *    derived (PBKDF2-SHA256, 150k iterations) from the user's uid and a
 *    per-user random salt kept only in this browser.
 *  - Only { sha256Id, ciphertext, iv, receipt metadata } ever leave the
 *    device (Firestore `users/{uid}/receipts`). Plaintext never does.
 *
 * Honest limit: SHA-256 is a one-way hash, not encryption by itself —
 * that is why entries get BOTH a SHA-256 ID (integrity/identity) and
 * AES-GCM encryption (confidentiality).
 */

export async function sha256Hex(data: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Session Sovereign ID — the lit-up SHA-256 identity for this user. */
export function sovereignIdFor(uid: string, _email: string, _method: string): Promise<string> {
  // Public session reference is random-nonce-derived; UID/email are never hash input.
  return sha256IdFor('session', uid);
}

function b64(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}

function saltFor(uid: string): Uint8Array<ArrayBuffer> {
  const key = `agape-vault-salt::${uid}`;
  const existing = localStorage.getItem(key);
  if (existing) return new Uint8Array(Uint8Array.from(atob(existing), (c) => c.charCodeAt(0)));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  localStorage.setItem(key, b64(salt));
  return salt;
}

/**
 * PBKDF2 floor. New wraps must use at least this many iterations; older wraps
 * (v1) are still readable at their historical 100k so upgrades never strand a
 * user's sealed data.
 */
const MIN_PBKDF2_ITERATIONS = 210_000;
const LEGACY_RECOVERY_ITERATIONS = 100_000;
const LEGACY_RECOVERY_SALT = new TextEncoder().encode('agape-dek-recovery-salt');

async function vaultKey(uid: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`agape-sovereign-vault::${uid}`),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltFor(uid), iterations: MIN_PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export interface SealedEntry {
  /** SHA-256 of the canonical plaintext — the public, lit-up ID. */
  sha256Id: string;
  /** AES-256-GCM ciphertext (base64). Plaintext never leaves the device. */
  ciphertext: string;
  iv: string;
  sealedAt: string;
}

/** Hash + encrypt one module entry. Values are canonicalised first. */
export async function generateDEK(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function sealEntry(
  uid: string,
  moduleId: string,
  values: Record<string, string>,
  dek: CryptoKey,
): Promise<SealedEntry> {
  const canonical = JSON.stringify(
    Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b))),
  );
  const sha256Id = await sha256Hex(`${moduleId}::${canonical}`);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    dek,
    new TextEncoder().encode(canonical),
  );
  return {
    sha256Id,
    ciphertext: b64(new Uint8Array(cipher)),
    iv: b64(iv),
    sealedAt: new Date().toISOString(),
  };
}

/** Decrypt one stored entry inside the browser enclave using the active DEK. */
export async function openEntry(
  ciphertextB64: string,
  ivB64: string,
  dek: CryptoKey,
): Promise<Record<string, string>> {
  const decode = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(ivB64) },
    dek,
    decode(ciphertextB64),
  );
  const parsed: unknown = JSON.parse(new TextDecoder().decode(plaintext));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
      Object.values(parsed).some((value) => typeof value !== 'string')) {
    throw new Error('Stored module payload has an invalid schema.');
  }
  return parsed as Record<string, string>;
}

/** Re-hash plaintext and compare — proves an entry matches its SHA-256 ID. */
export async function verifyEntryHash(
  moduleId: string,
  values: Record<string, string>,
  expectedSha256Id: string,
): Promise<boolean> {
  const canonical = JSON.stringify(
    Object.fromEntries(Object.entries(values).sort(([a], [b]) => a.localeCompare(b))),
  );
  return (await sha256Hex(`${moduleId}::${canonical}`)) === expectedSha256Id;
}

/** Short display form: ABCD1234…WXYZ (full hash stays one click away). */
export function shortHash(hash: string): string {
  return hash.length > 16 ? `${hash.slice(0, 8)}…${hash.slice(-6)}`.toUpperCase() : hash.toUpperCase();
}

/**
 * Envelope Encryption — "two padlocks" model (client-side only).
 * DEK (Data Encryption Key) encrypts the DIFF module data.
 * Two independent wraps:
 *   1. Local device wrap: a non-extractable AES-GCM CryptoKey persisted in IndexedDB.
 *   2. Recovery-code wrap: a DEK wrap derived from a one-time 120-bit recovery code.
 * Server never receives the naked DEK or recovery code.
 *
 * The Firestore property is still named `passkeyWrap` for schema compatibility,
 * but v3 is NOT a WebAuthn PRF-derived key. The WebAuthn credential authenticates
 * the account; the local device CryptoKey protects the DEK at rest in this browser.
 * Same-origin XSS can still invoke the CryptoKey, so CSP/XSS hardening remains essential.
 * Legacy v1/v2 wraps are read only and upgraded to v3 after a successful unlock.
 */

export interface EnvelopeKeys {
  /** Legacy Firestore field name; current v3 is wrapped by a non-extractable local device key. */
  passkeyWrap: string;
  /** DEK wrapped by recovery code (base64 JSON: {iv, data}) */
  recoveryCodeWrap: string;
}

/** Generate a random 120-bit recovery code (15 bytes) for envelope unwrapping. */
export function generateRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return b64(bytes);
}

const DEVICE_KEY_DB = 'agape-sovereign-device-keys';
const DEVICE_KEY_STORE = 'keys';
const DEVICE_KEY_ID = 'device-wrap-v3';
const LEGACY_DEVICE_WRAP_STORAGE_KEY = 'agape-device-wrapping-key-v2';
const LEGACY_PASSKEY_KEY_MATERIAL = 'agape-dek-master-key';
const LEGACY_PASSKEY_SALT = 'agape-dek-passkey-salt';

function openDeviceKeyDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DEVICE_KEY_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DEVICE_KEY_STORE)) request.result.createObjectStore(DEVICE_KEY_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open the local device-key vault.'));
  });
}

/**
 * A non-extractable AES-GCM device key persisted as a CryptoKey in IndexedDB.
 * The raw key is never exported to localStorage. This is a local-device wrap,
 * not a WebAuthn PRF-derived passkey key; same-origin XSS remains in scope.
 */
export async function getOrCreateDeviceWrappingKey(): Promise<CryptoKey> {
  if (!globalThis.indexedDB) throw new Error('Secure IndexedDB key storage is unavailable.');
  const generated = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  const db = await openDeviceKeyDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DEVICE_KEY_STORE, 'readwrite');
    const store = tx.objectStore(DEVICE_KEY_STORE);
    const request = store.get(DEVICE_KEY_ID);
    let selected: CryptoKey | null = null;
    request.onsuccess = () => {
      if (request.result) selected = request.result as CryptoKey;
      else {
        selected = generated;
        store.put(generated, DEVICE_KEY_ID);
      }
    };
    request.onerror = () => { try { tx.abort(); } catch { /* already closed */ } };
    tx.oncomplete = () => {
      db.close();
      if (selected) resolve(selected);
      else reject(new Error('Device wrapping key was not persisted.'));
    };
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error('Device-key transaction failed.')); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Device-key transaction aborted.')); };
  });
}

/** Read-only compatibility for v2 wraps; successful unlocks are upgraded to v3. */
async function getLegacyDeviceWrappingKeyV2(): Promise<CryptoKey> {
  const existing = localStorage.getItem(LEGACY_DEVICE_WRAP_STORAGE_KEY);
  if (!existing) throw new Error('Legacy device key missing. Use the recovery code to restore this enclave.');
  const raw = Uint8Array.from(atob(existing), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function isCurrentDeviceWrap(passkeyWrapB64: string): boolean {
  try { return JSON.parse(atob(passkeyWrapB64)).v === 3; } catch { return false; }
}

/** Firestore field retains its legacy name; v3 uses a non-extractable local device key. */
export async function wrapDEKWithPasskey(dek: CryptoKey): Promise<string> {
  const deviceKey = await getOrCreateDeviceWrappingKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    deviceKey,
    await crypto.subtle.exportKey('raw', dek),
  );
  return btoa(JSON.stringify({ v: 3, iv: b64(iv), data: b64(new Uint8Array(encrypted)) }));
}

/** Wrap DEK with recovery code-derived key (PBKDF2, v2: per-wrap random salt). */
export async function wrapDEKWithRecoveryCode(dek: CryptoKey, recoveryCodeB64: string): Promise<string> {
  const codeBytes = atob(recoveryCodeB64).split('').map(c => c.charCodeAt(0));
  const codeKey = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(codeBytes),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrappedKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: MIN_PBKDF2_ITERATIONS, hash: 'SHA-256' },
    codeKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    wrappedKey,
    await crypto.subtle.exportKey('raw', dek)
  );
  return btoa(JSON.stringify({ v: 2, iv: b64(iv), data: b64(new Uint8Array(encrypted)), salt: b64(salt) }));
}

/** Unwrap DEK from passkey wrap (called when user presents passkey). */
export async function unwrapDEKFromPasskey(passkeyWrapB64: string): Promise<CryptoKey> {
  const wrap = JSON.parse(atob(passkeyWrapB64)) as { v?: number; iv: string; data: string };
  const encrypted = new Uint8Array(atob(wrap.data).split('').map(c => c.charCodeAt(0)));
  const iv = new Uint8Array(atob(wrap.iv).split('').map(c => c.charCodeAt(0)));

  let wrappingKey: CryptoKey;
  if (wrap.v === 3) {
    wrappingKey = await getOrCreateDeviceWrappingKey();
  } else if (wrap.v === 2) {
    wrappingKey = await getLegacyDeviceWrappingKeyV2();
  } else {
    // Legacy v1 wraps used a shared public constant. Read-only compatibility.
    const material = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(LEGACY_PASSKEY_KEY_MATERIAL),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    wrappingKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: new TextEncoder().encode(LEGACY_PASSKEY_SALT), iterations: 150_000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  const dekRaw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    wrappingKey,
    encrypted
  );
  return crypto.subtle.importKey(
    'raw',
    dekRaw,
    'AES-GCM',
    false,
    ['encrypt', 'decrypt']
  );
}

/** Unwrap DEK from recovery code wrap (called when user presents recovery code). */
export async function unwrapDEKFromRecoveryCode(recoveryCodeB64: string, recoveryCodeWrapB64: string): Promise<CryptoKey> {
  const wrap = JSON.parse(atob(recoveryCodeWrapB64)) as {
    v?: number;
    iv: string;
    data: string;
    salt?: string;
  };
  const encrypted = new Uint8Array(atob(wrap.data).split('').map(c => c.charCodeAt(0)));
  const iv = new Uint8Array(atob(wrap.iv).split('').map(c => c.charCodeAt(0)));

  // v2 wraps carry their own random salt; legacy (v1) wraps used a constant.
  const isV2 = wrap.v === 2 && typeof wrap.salt === 'string';
  const salt = isV2
    ? new Uint8Array(atob(wrap.salt!).split('').map(c => c.charCodeAt(0)))
    : LEGACY_RECOVERY_SALT;
  const iterations = isV2 ? MIN_PBKDF2_ITERATIONS : LEGACY_RECOVERY_ITERATIONS;

  const codeBytes = atob(recoveryCodeB64).split('').map(c => c.charCodeAt(0));
  const codeKey = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(codeBytes),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const recoveredKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    codeKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const dekRaw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    recoveredKey,
    encrypted
  );
  return crypto.subtle.importKey(
    'raw',
    dekRaw,
    'AES-GCM',
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Unwrap DEK from recovery code and immediately re-wrap it with the current
 * device's passkey/device key, returning a non-extractable DEK for runtime use.
 */
export async function rewrapDEKFromRecoveryCode(
  recoveryCodeB64: string,
  recoveryCodeWrapB64: string,
): Promise<{ dek: CryptoKey; passkeyWrap: string }> {
  const wrap = JSON.parse(atob(recoveryCodeWrapB64)) as {
    v?: number;
    iv: string;
    data: string;
    salt?: string;
  };
  const encrypted = new Uint8Array(atob(wrap.data).split('').map(c => c.charCodeAt(0)));
  const iv = new Uint8Array(atob(wrap.iv).split('').map(c => c.charCodeAt(0)));
  const isV2 = wrap.v === 2 && typeof wrap.salt === 'string';
  const salt = isV2
    ? new Uint8Array(atob(wrap.salt!).split('').map(c => c.charCodeAt(0)))
    : LEGACY_RECOVERY_SALT;
  const iterations = isV2 ? MIN_PBKDF2_ITERATIONS : LEGACY_RECOVERY_ITERATIONS;

  const codeBytes = atob(recoveryCodeB64).split('').map(c => c.charCodeAt(0));
  const codeKey = await crypto.subtle.importKey(
    'raw',
    new Uint8Array(codeBytes),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const recoveredKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    codeKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const dekRaw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    recoveredKey,
    encrypted
  );
  const extractableDek = await crypto.subtle.importKey(
    'raw',
    dekRaw,
    'AES-GCM',
    true,
    ['encrypt', 'decrypt']
  );
  const passkeyWrap = await wrapDEKWithPasskey(extractableDek);
  const dek = await crypto.subtle.importKey(
    'raw',
    dekRaw,
    'AES-GCM',
    false,
    ['encrypt', 'decrypt']
  );
  return { dek, passkeyWrap };
}


/**
 * Opaque SHA256ID for UI and document correlation.
 * A random 256-bit nonce is generated locally and scoped by account + purpose.
 * The nonce and account scope never leave this browser; the displayed digest
 * contains no email, Firebase UID, password, or module plaintext.
 *
 * This is a pseudonymous reference, not an identity proof or content hash.
 */
// Fallback for non-browser contexts (tests, SSR) where localStorage is absent.
// Keeps the opaque session ID stable for the lifetime of the process instead of
// regenerating a new nonce on every call.
const sha256IdNonceFallback = new Map<string, string>();

export async function sha256IdFor(namespace: string, accountScope: string): Promise<string> {
  if (!/^[a-z0-9:_-]{1,80}$/i.test(namespace)) throw new Error('Invalid SHA256ID namespace.');
  if (!accountScope) throw new Error('An account scope is required for SHA256ID.');
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) {
    throw new Error('Web Crypto is unavailable; SHA256ID generation is disabled.');
  }
  const scopeKey = await sha256Hex(`agape-sha256id-scope-v1::${accountScope}`);
  const storageKey = `agape-sha256id-v1::${scopeKey}::${namespace}`;
  let nonce: string | null = null;
  try { nonce = globalThis.localStorage?.getItem(storageKey) ?? null; } catch { /* private mode: ephemeral ID */ }
  nonce ??= sha256IdNonceFallback.get(storageKey) ?? null;
  if (!nonce) {
    nonce = b64(crypto.getRandomValues(new Uint8Array(32)));
    sha256IdNonceFallback.set(storageKey, nonce);
    try { globalThis.localStorage?.setItem(storageKey, nonce); } catch { /* ephemeral ID remains valid for this render */ }
  }
  return sha256Hex(`AGAPE-SOVEREIGN|SHA256ID|v1|${namespace}|${nonce}`).then((id) => id.toUpperCase());
}
