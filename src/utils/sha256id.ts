/**
 * SHA256ID: a non-identifying, per-origin integrity reference.
 * Entropy is random and namespace-scoped; no UID, email, password or user payload
 * is used as hash input. An ID is a reference, not proof of identity or truth.
 */
export interface SHA256IDRecord { id: string; fullHash: string; }
const PREFIX = "agape_sha256id_v1:";
export async function createSHA256ID(namespace: string): Promise<SHA256IDRecord> {
  if (!namespace || !/^[a-z0-9:_-]{1,80}$/i.test(namespace)) throw new Error("Invalid SHA256ID namespace.");
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) throw new Error("Web Crypto unavailable; secure SHA256ID generation disabled.");
  const key = PREFIX + namespace;
  let nonce: string | null = null;
  try { nonce = globalThis.localStorage?.getItem(key) ?? null; } catch { /* private mode: ephemeral */ }
  if (!nonce) {
    nonce = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2,"0")).join("");
    try { globalThis.localStorage?.setItem(key, nonce); } catch { /* ephemeral ID */ }
  }
  const bytes = new TextEncoder().encode("AGAPE-SOVEREIGN|SHA256ID|v1|" + namespace + "|" + nonce);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const fullHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("").toUpperCase();
  return { id: "AGP-" + fullHash.slice(0,20).match(/.{1,4}/g)!.join("-"), fullHash };
}
