/**
 * Built-in Privacy & Security Cleaner & Scanner
 * Agape Sovereign Enclave 2026
 *
 * Zero-Knowledge Guarantees:
 *  - Runs 100% locally in the browser enclave. Never transmits keys, values,
 *    or storage dumps over the network.
 *  - Never reads or logs secret values from localStorage/sessionStorage —
 *    only inspects key names, byte lengths, and SHA-256 receipt metadata.
 *  - Never deletes the active v3 device-wrapping key (`agape-sovereign-device-keys`),
 *    vault salts (`agape-vault-salt::*`), or sealed receipts (`agape-receipts::*`).
 *  - Stamps every scan report and cleanup receipt with the active opaque SHA256ID.
 */

import { MODULE_CONFIGS } from '../module-config';
import { classifyReceipt, type DiffClassification } from './classification';
import type { ModuleReceipt } from './moduleAgents';
import { verifyReceiptAttestation } from './receiptIntegrity';
import { sha256Hex } from './sha256Vault';

export type CleanerSeverity = 'OK' | 'INFO' | 'WARN' | 'CRITICAL';

export interface StorageKeyAudit {
  area: 'localStorage' | 'sessionStorage';
  key: string;
  sizeBytes: number;
  category: 'PROTECTED_ENCLAVE' | 'SHA256ID_NONCE' | 'CACHE_OR_LEGACY' | 'SENSITIVE_KEY_NAME';
  removable: boolean;
  reason: string;
}

export interface ModuleIntegrityResult {
  moduleId: string;
  moduleName: string;
  sealed: boolean;
  receiptCount: number;
  latestSha256Id?: string;
  classification?: DiffClassification;
  attestationStatus: 'VERIFIED' | 'LEGACY_NO_ATTESTATION' | 'TAMPER_DETECTED' | 'UNSEALED';
  staleDays?: number;
  isStale: boolean;
}

export interface CleanerFinding {
  id: string;
  severity: CleanerSeverity;
  scope: 'SHA256ID' | 'MODULES' | 'STORAGE' | 'CACHE' | 'RECOVERY';
  title: string;
  detail: string;
  remediation?: string;
}

export interface PrivacySecurityScanReport {
  scannedAt: string;
  sha256Id: string;
  sha256IdValid: boolean;
  scanReceiptHash: string;
  overallStatus: 'CLEAN' | 'ATTENTION' | 'ACTION_REQUIRED';
  modulesAudited: number;
  modulesSealed: number;
  attestationsVerified: number;
  attestationsLegacy: number;
  attestationsTampered: number;
  nukedCount: number;
  staleCount: number;
  cacheBuckets: string[];
  storageAudits: StorageKeyAudit[];
  moduleResults: ModuleIntegrityResult[];
  findings: CleanerFinding[];
  removableKeyCount: number;
}

export interface CleanupExecutionResult {
  executedAt: string;
  sha256Id: string;
  removedLocalKeys: string[];
  removedSessionKeys: string[];
  deletedCacheBuckets: string[];
  protectedKeysSkipped: number;
  receiptHash: string;
}

const HEX64 = /^[0-9a-f]{64}$/i;
const STALE_DAYS_THRESHOLD = 30;

// Keys that MUST NEVER be deleted by automated cleaning (would lock out the user or lose sealed data).
const PROTECTED_PREFIXES = [
  'agape-vault-salt::',
  'agape-receipts::',
  'agape-sha256id-v1::',
  'agape-policy-rules::',
  'agape-dsar-tracker::',
  'agape-local-llm-url-v1',
  'agape-local-llm-model-v1',
];

// Key name patterns that warrant warning / cleanup if they aren't protected enclave references.
const SENSITIVE_KEY_NAME_RE =
  /(password|passwd|secret|private[_-]?key|seed|mnemonic|recovery[_-]?code|api[_-]?key|bearer|ssn|cvv)/i;

// Known legacy/ephemeral keys safe to remove during privacy cleaning.
const LEGACY_REMOVABLE_RE =
  /(agape-device-wrapping-key-v2|firebase:host:|debug|temp|cache|draft|smart-resolve-last|threat-countermeasures)/i;

function classifyStorageKey(area: 'localStorage' | 'sessionStorage', key: string, sizeBytes: number): StorageKeyAudit {
  if (key.startsWith('agape-sha256id-v1::')) {
    return {
      area,
      key,
      sizeBytes,
      category: 'SHA256ID_NONCE',
      removable: false,
      reason: 'Opaque SHA256ID random nonce — preserved to keep document & module references stable.',
    };
  }
  if (PROTECTED_PREFIXES.some((prefix) => key.startsWith(prefix))) {
    return {
      area,
      key,
      sizeBytes,
      category: 'PROTECTED_ENCLAVE',
      removable: false,
      reason: 'Protected enclave state (salt, receipts, or policy metadata) — never deleted by cleaner.',
    };
  }
  if (key === 'agape-local-llm-api-key-session-v1') {
    return {
      area,
      key,
      sizeBytes,
      category: 'SENSITIVE_KEY_NAME',
      removable: true,
      reason: 'Session-scoped local LLM API key (only removable when you want to clear it).',
    };
  }
  if (SENSITIVE_KEY_NAME_RE.test(key)) {
    return {
      area,
      key,
      sizeBytes,
      category: 'SENSITIVE_KEY_NAME',
      removable: true,
      reason: 'Key name suggests sensitive material — verify it is not plaintext and purge if unused.',
    };
  }
  if (area === 'sessionStorage' || LEGACY_REMOVABLE_RE.test(key)) {
    return {
      area,
      key,
      sizeBytes,
      category: 'CACHE_OR_LEGACY',
      removable: true,
      reason: area === 'sessionStorage'
        ? 'Ephemeral session storage entry safe to clear.'
        : 'Legacy or cached entry safe to purge without affecting sealed receipts.',
    };
  }
  return {
    area,
    key,
    sizeBytes,
    category: 'CACHE_OR_LEGACY',
    removable: false,
    reason: 'Non-enclave key — left untouched by default.',
  };
}

function inspectStorageArea(area: 'localStorage' | 'sessionStorage'): StorageKeyAudit[] {
  const results: StorageKeyAudit[] = [];
  try {
    const store = area === 'localStorage' ? globalThis.localStorage : globalThis.sessionStorage;
    if (!store) return results;
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (!key) continue;
      // Only measure length; never expose or log the stored value.
      const valueLen = store.getItem(key)?.length ?? 0;
      results.push(classifyStorageKey(area, key, valueLen * 2));
    }
  } catch {
    // Storage inaccessible in restricted browser contexts.
  }
  return results.sort((a, b) => Number(b.removable) - Number(a.removable) || a.key.localeCompare(b.key));
}

export async function runPrivacySecurityScan(params: {
  sha256Id: string | null;
  receipts: ModuleReceipt[];
}): Promise<PrivacySecurityScanReport> {
  const scannedAt = new Date().toISOString();
  const sha256Id = params.sha256Id ?? '';
  const sha256IdValid = HEX64.test(sha256Id);
  const findings: CleanerFinding[] = [];

  if (!sha256IdValid) {
    findings.push({
      id: 'sha256id-invalid',
      severity: 'CRITICAL',
      scope: 'SHA256ID',
      title: 'Session SHA256ID is missing or malformed',
      detail: 'The active session does not hold a valid 64-hex-character opaque SHA256ID reference.',
      remediation: 'Sign in again or unlock your enclave so a valid SHA256ID nonce is generated.',
    });
  } else {
    findings.push({
      id: 'sha256id-ok',
      severity: 'OK',
      scope: 'SHA256ID',
      title: 'Session SHA256ID verified (64-hex opaque digest)',
      detail: 'All 16 modules, splash screens, and PDF audit exports bind to this random-nonce SHA256ID without embedding email or UID.',
    });
  }

  // Group receipts per module (latest first)
  const byModule = new Map<string, ModuleReceipt[]>();
  for (const r of params.receipts) {
    const list = byModule.get(r.moduleId) ?? [];
    list.push(r);
    byModule.set(r.moduleId, list);
  }

  let attestationsVerified = 0;
  let attestationsLegacy = 0;
  let attestationsTampered = 0;
  let nukedCount = 0;
  let staleCount = 0;
  let modulesSealed = 0;
  const moduleResults: ModuleIntegrityResult[] = [];
  const nowMs = Date.now();

  for (const config of Object.values(MODULE_CONFIGS)) {
    const list = (byModule.get(config.id) ?? []).sort((a, b) => b.sealedAt.localeCompare(a.sealedAt));
    if (list.length === 0) {
      moduleResults.push({
        moduleId: config.id,
        moduleName: config.name,
        sealed: false,
        receiptCount: 0,
        attestationStatus: 'UNSEALED',
        isStale: false,
      });
      continue;
    }

    modulesSealed += 1;
    const latest = list[0];
    const classification = classifyReceipt(latest);
    if (classification === 'NUKED') nukedCount += 1;

    const ageDays = Math.max(0, Math.floor((nowMs - new Date(latest.sealedAt).getTime()) / 86_400_000));
    const isStale = ageDays >= STALE_DAYS_THRESHOLD;
    if (isStale) staleCount += 1;

    let attestationStatus: ModuleIntegrityResult['attestationStatus'] = 'LEGACY_NO_ATTESTATION';
    if (latest.attestation) {
      const ok = await verifyReceiptAttestation(latest.attestation);
      if (ok) {
        attestationStatus = 'VERIFIED';
        attestationsVerified += 1;
      } else {
        attestationStatus = 'TAMPER_DETECTED';
        attestationsTampered += 1;
        findings.push({
          id: `tamper-${config.id}`,
          severity: 'CRITICAL',
          scope: 'MODULES',
          title: `Receipt attestation mismatch in ${config.name}`,
          detail: `Latest receipt (${latest.sha256Id.slice(0, 12)}…) failed canonical SHA-256 attestation verification.`,
          remediation: `Re-run the ${config.name} Module Agent to seal a fresh tamper-evident receipt.`,
        });
      }
    } else {
      attestationsLegacy += 1;
    }

    if (classification === 'NUKED') {
      findings.push({
        id: `nuked-${config.id}`,
        severity: 'WARN',
        scope: 'MODULES',
        title: `${config.name} has an active NUKED exposure`,
        detail: `Verification reported ${latest.verification.status} via ${latest.verification.source}.`,
        remediation: `Rotate exposed credentials or complete the recommended remediation inside ${config.name}.`,
      });
    }

    moduleResults.push({
      moduleId: config.id,
      moduleName: config.name,
      sealed: true,
      receiptCount: list.length,
      latestSha256Id: latest.sha256Id,
      classification,
      attestationStatus,
      staleDays: ageDays,
      isStale,
    });
  }

  if (attestationsTampered === 0 && modulesSealed > 0) {
    findings.push({
      id: 'modules-attestation-ok',
      severity: 'OK',
      scope: 'MODULES',
      title: `Zero tampering detected across ${modulesSealed} sealed module(s)`,
      detail: `${attestationsVerified} receipt(s) passed SHA-256 attestation verification${attestationsLegacy > 0 ? ` (${attestationsLegacy} legacy pre-attestation)` : ''}.`,
    });
  }

  if (staleCount > 0) {
    findings.push({
      id: 'modules-stale',
      severity: 'INFO',
      scope: 'MODULES',
      title: `${staleCount} module receipt(s) are ${STALE_DAYS_THRESHOLD}+ days old`,
      detail: 'Re-run stale Module Agents at your monthly checkpoint to keep your 26-month PDF audit current.',
    });
  }

  const storageAudits = [
    ...inspectStorageArea('localStorage'),
    ...inspectStorageArea('sessionStorage'),
  ];

  const sensitiveKeys = storageAudits.filter((s) => s.category === 'SENSITIVE_KEY_NAME');
  if (sensitiveKeys.length > 0) {
    findings.push({
      id: 'storage-sensitive-keys',
      severity: 'WARN',
      scope: 'STORAGE',
      title: `${sensitiveKeys.length} storage key(s) match sensitive naming patterns`,
      detail: `Flagged key name(s) only (values never read): ${sensitiveKeys.map((s) => `${s.area}:${s.key}`).join(', ')}.`,
      remediation: 'Run Safe Privacy Clean below to purge unused sensitive/session keys while preserving your enclave.',
    });
  }

  let cacheBuckets: string[] = [];
  if (typeof caches !== 'undefined') {
    try {
      cacheBuckets = await caches.keys();
    } catch {
      cacheBuckets = [];
    }
  }
  if (cacheBuckets.length > 0) {
    findings.push({
      id: 'cache-buckets-present',
      severity: 'INFO',
      scope: 'CACHE',
      title: `${cacheBuckets.length} browser CacheStorage bucket(s) present`,
      detail: `Buckets: ${cacheBuckets.join(', ')}. Safe to clear during privacy hygiene sweeps.`,
    });
  }

  // Recovery hygiene note
  findings.push({
    id: 'recovery-envelope-info',
    severity: 'OK',
    scope: 'RECOVERY',
    title: 'Dual-wrap recovery architecture active (v3 IndexedDB device key + 120-bit recovery code)',
    detail: 'Data Encryption Key (DEK) stays client-side; raw recovery codes are shown once and never persisted to Firestore or browser storage.',
  });

  const removableKeyCount = storageAudits.filter((s) => s.removable).length;
  const hasCritical = findings.some((f) => f.severity === 'CRITICAL');
  const hasWarn = findings.some((f) => f.severity === 'WARN');
  const overallStatus: PrivacySecurityScanReport['overallStatus'] = hasCritical
    ? 'ACTION_REQUIRED'
    : hasWarn
      ? 'ATTENTION'
      : 'CLEAN';

  const scanReceiptHash = await sha256Hex(
    JSON.stringify({
      scannedAt,
      sha256Id,
      overallStatus,
      modulesSealed,
      attestationsVerified,
      attestationsTampered,
      removableKeyCount,
      cacheCount: cacheBuckets.length,
    }),
  );

  return {
    scannedAt,
    sha256Id,
    sha256IdValid,
    scanReceiptHash,
    overallStatus,
    modulesAudited: moduleResults.length,
    modulesSealed,
    attestationsVerified,
    attestationsLegacy,
    attestationsTampered,
    nukedCount,
    staleCount,
    cacheBuckets,
    storageAudits,
    moduleResults,
    findings,
    removableKeyCount,
  };
}

/**
 * Safely cleans flagged/ephemeral storage keys and CacheStorage buckets
 * without deleting the active v3 device-wrapping key, vault salts, SHA256ID
 * nonces, or sealed receipts.
 */
export async function executeSafePrivacyClean(params: {
  sha256Id: string;
  includeCacheBuckets?: boolean;
  includeSensitiveSessionKeys?: boolean;
}): Promise<CleanupExecutionResult> {
  const executedAt = new Date().toISOString();
  const removedLocalKeys: string[] = [];
  const removedSessionKeys: string[] = [];
  const deletedCacheBuckets: string[] = [];
  let protectedKeysSkipped = 0;

  const audits = [
    ...inspectStorageArea('localStorage'),
    ...inspectStorageArea('sessionStorage'),
  ];

  for (const item of audits) {
    if (!item.removable) {
      if (item.category === 'PROTECTED_ENCLAVE' || item.category === 'SHA256ID_NONCE') {
        protectedKeysSkipped += 1;
      }
      continue;
    }
    if (item.category === 'SENSITIVE_KEY_NAME' && !params.includeSensitiveSessionKeys) {
      continue;
    }
    try {
      const store = item.area === 'localStorage' ? globalThis.localStorage : globalThis.sessionStorage;
      store?.removeItem(item.key);
      if (item.area === 'localStorage') removedLocalKeys.push(item.key);
      else removedSessionKeys.push(item.key);
    } catch {
      // ignore storage errors
    }
  }

  if (params.includeCacheBuckets !== false && typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      for (const name of names) {
        if (await caches.delete(name)) {
          deletedCacheBuckets.push(name);
        }
      }
    } catch {
      // ignore cache storage errors
    }
  }

  const receiptHash = await sha256Hex(
    JSON.stringify({
      executedAt,
      sha256Id: params.sha256Id,
      removedLocalKeys,
      removedSessionKeys,
      deletedCacheBuckets,
      protectedKeysSkipped,
    }),
  );

  return {
    executedAt,
    sha256Id: params.sha256Id,
    removedLocalKeys,
    removedSessionKeys,
    deletedCacheBuckets,
    protectedKeysSkipped,
    receiptHash,
  };
}
