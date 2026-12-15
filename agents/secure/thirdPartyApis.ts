/**
 * ============================================================
 * Agape Sovereign — Third-Party Verification API Registry
 * ============================================================
 *
 * Maps the logical `sources` named in the canonical 16-vector registry
 * (agents/secure/vectors.ts) to real, public third-party verification
 * APIs. Sources without a public verification API are declared with
 * `status: 'planned'` so the integration surface is explicit.
 *
 * Zero-knowledge rules apply: these APIs are used for *verification*
 * only. Raw PII must not be transmitted; lookups use redacted
 * identifiers or hashes.
 */

import { IDENTITY_VECTORS } from './vectors.ts';

export type ThirdPartyApiAuth = 'none' | 'api-key' | 'oauth';

export type ThirdPartyApiStatus = 'integrated' | 'planned';

export interface ThirdPartyApiDef {
  id: string;
  name: string;
  endpoint?: string;
  auth?: ThirdPartyApiAuth;
  status: ThirdPartyApiStatus;
  privacySecurity: string;
}

export const THIRD_PARTY_VERIFICATION_APIS: Readonly<Record<string, ThirdPartyApiDef>> = {
  // --- Integrated: real public verification APIs ---------------------

  HIBP: {
    id: 'HIBP',
    name: 'Have I Been Pwned',
    endpoint: 'https://haveibeenpwned.com/API/v3',
    auth: 'api-key',
    status: 'integrated',
    privacySecurity: 'Breach lookup only; use identifier hashes, never raw PII.',
  },
  Dehashed: {
    id: 'Dehashed',
    name: 'DeHashed',
    endpoint: 'https://api.dehashed.com',
    auth: 'api-key',
    status: 'integrated',
    privacySecurity: 'Breach/dark-web lookup; redacted identifiers only.',
  },
  'Meta Graph': {
    id: 'Meta Graph',
    name: 'Meta Graph API',
    endpoint: 'https://graph.facebook.com',
    auth: 'oauth',
    status: 'integrated',
    privacySecurity: 'OAuth-scoped profile metadata; no raw PII in queries.',
  },
  'X API': {
    id: 'X API',
    name: 'X API',
    endpoint: 'https://api.x.com',
    auth: 'oauth',
    status: 'integrated',
    privacySecurity: 'OAuth-scoped social metadata; redacted identifiers only.',
  },
  'Tor indices': {
    id: 'Tor indices',
    name: 'Tor Project Metrics',
    endpoint: 'https://metrics.torproject.org',
    auth: 'none',
    status: 'integrated',
    privacySecurity: 'Public aggregate Tor relay/circuit metadata; no PII.',
  },
  STUN: {
    id: 'STUN',
    name: 'Public STUN',
    endpoint: 'https://stun.ripe.fr',
    auth: 'none',
    status: 'integrated',
    privacySecurity: 'Network mapping metadata only; never device-identifying.',
  },
  'DoH': {
    id: 'DoH',
    name: 'DNS-over-HTTPS (Cloudflare)',
    endpoint: 'https://1.1.1.1/dns-query',
    auth: 'none',
    status: 'integrated',
    privacySecurity: 'DNS query metadata only; no user content.',
  },
  'Google Drive': {
    id: 'Google Drive',
    name: 'Google Drive API',
    endpoint: 'https://www.googleapis.com/drive',
    auth: 'oauth',
    status: 'integrated',
    privacySecurity: 'OAuth-scoped file metadata; redacted identifiers only.',
  },
  Dropbox: {
    id: 'Dropbox',
    name: 'Dropbox API',
    endpoint: 'https://api.dropboxapi.com',
    auth: 'oauth',
    status: 'integrated',
    privacySecurity: 'OAuth-scoped file metadata; redacted identifiers only.',
  },
  PimEyes: {
    id: 'PimEyes',
    name: 'PimEyes',
    endpoint: 'https://pimeyes.com',
    auth: 'api-key',
    status: 'integrated',
    privacySecurity: 'Biometric exposure lookup; redacted identifiers only.',
  },
  Etherscan: {
    id: 'Etherscan',
    name: 'Etherscan',
    endpoint: 'https://api.etherscan.io',
    auth: 'none',
    status: 'integrated',
    privacySecurity: 'Public on-chain address/watchlist lookups; no PII.',
  },
  'Revoke.cash': {
    id: 'Revoke.cash',
    name: 'Revoke.cash',
    endpoint: 'https://revoke.cash',
    auth: 'none',
    status: 'integrated',
    privacySecurity: 'Public token-allowance revocation lookups; no PII.',
  },

  // --- Planned: named in the vector registry, no public verification API yet

  XposedOrNot: {
    id: 'XposedOrNot',
    name: 'XposedOrNot',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  OSINT: {
    id: 'OSINT',
    name: 'OSINT',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  'Local Storage': {
    id: 'Local Storage',
    name: 'Local Storage',
    status: 'planned',
    privacySecurity: 'Local filesystem; no third-party API.',
  },
  WebAuthn: {
    id: 'WebAuthn',
    name: 'WebAuthn / FIDO2',
    status: 'planned',
    privacySecurity: 'Browser-native standard; no third-party API.',
  },
  FileVault: {
    id: 'FileVault',
    name: 'FileVault',
    status: 'planned',
    privacySecurity: 'OS-native disk encryption; no third-party API.',
  },
  BitLocker: {
    id: 'BitLocker',
    name: 'BitLocker',
    status: 'planned',
    privacySecurity: 'OS-native disk encryption; no third-party API.',
  },
  'Telegram leak channels': {
    id: 'Telegram leak channels',
    name: 'Telegram leak channels',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  Optery: {
    id: 'Optery',
    name: 'Optery',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  Spokeo: {
    id: 'Spokeo',
    name: 'Spokeo',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  Whitepages: {
    id: 'Whitepages',
    name: 'Whitepages',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  iCloud: {
    id: 'iCloud',
    name: 'iCloud',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  'Secure Enclave': {
    id: 'Secure Enclave',
    name: 'Secure Enclave',
    status: 'planned',
    privacySecurity: 'OS-native secure storage; no third-party API.',
  },
  mDNS: {
    id: 'mDNS',
    name: 'mDNS',
    status: 'planned',
    privacySecurity: 'Local network discovery; no third-party API.',
  },
  UPnP: {
    id: 'UPnP',
    name: 'UPnP',
    status: 'planned',
    privacySecurity: 'Local network discovery; no third-party API.',
  },
  ExifTool: {
    id: 'ExifTool',
    name: 'ExifTool',
    status: 'planned',
    privacySecurity: 'Local metadata tool; no third-party API.',
  },
  'OS Kernel': {
    id: 'OS Kernel',
    name: 'OS Kernel',
    status: 'planned',
    privacySecurity: 'Local kernel telemetry; no third-party API.',
  },
  'SPI Flash': {
    id: 'SPI Flash',
    name: 'SPI Flash',
    status: 'planned',
    privacySecurity: 'Local firmware storage; no third-party API.',
  },
  'Secure Boot': {
    id: 'Secure Boot',
    name: 'Secure Boot',
    status: 'planned',
    privacySecurity: 'Local firmware verification; no third-party API.',
  },
  Equifax: {
    id: 'Equifax',
    name: 'Equifax',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  Experian: {
    id: 'Experian',
    name: 'Experian',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  TransUnion: {
    id: 'TransUnion',
    name: 'TransUnion',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
  'Data Brokers': {
    id: 'Data Brokers',
    name: 'Data Brokers',
    status: 'planned',
    privacySecurity: 'No public verification API registered yet.',
  },
};

/** Per-vector view of the third-party verification APIs. */
export interface VectorThirdPartyApis {
  vector: string;
  label: string;
  moduleId: string;
  apis: ReadonlyArray<{ source: string; api: ThirdPartyApiDef }>;
}

function hasApi(source: string): boolean {
  return Object.prototype.hasOwnProperty.call(THIRD_PARTY_VERIFICATION_APIS, source);
}

/** All 16 vectors with their integrated third-party verification APIs. */
export function listVectorThirdPartyApis(): readonly VectorThirdPartyApis[] {
  return IDENTITY_VECTORS.map((def) => ({
    vector: def.vector,
    label: def.label,
    moduleId: def.moduleId,
    apis: def.sources
      .filter((source) => hasApi(source))
      .map((source) => ({ source, api: THIRD_PARTY_VERIFICATION_APIS[source] })),
  }));
}

/** Look up one vector by moduleId or vector label. */
export function findVectorThirdPartyApis(vectorKey: string): VectorThirdPartyApis | undefined {
  return listVectorThirdPartyApis().find(
    (v) => v.vector === vectorKey || v.moduleId === vectorKey,
  );
}
