import crypto from 'crypto';
import { architectAI } from '../backend/core/architect-ai';

/** Values accepted from a vector agent. Nested objects are deliberately not
 * supported: a provider adapter must receive a small, auditable field set. */
export type VerificationFields = Record<string, string | number | boolean>;

/** AES-GCM value stored by an Identity Vector Module. */
export interface EncryptedVectorInput {
  ciphertext: string;
}

export interface ProviderConsent {
  providerId: string;
  purpose: string;
  fields: string[];
  grantedAt: string;
}

export interface ProviderCheckResult {
  status: 'verified' | 'not_verified' | 'inconclusive';
  checks: string[];
  /** Provider-specific identifiers only. Must not contain submitted values. */
  reference?: string;
}

export interface VerificationProvider {
  readonly id: string;
  /** Exact fields this provider adapter may receive. */
  readonly allowedFields: readonly string[];
  verify(fields: VerificationFields, purpose: string): Promise<ProviderCheckResult>;
}

export interface EncryptReceipt {
  /** Encrypts locally with the user's active client-held key. */
  (receipt: VerificationReceipt): Promise<string>;
}

export interface DecryptVectorForVerification {
  /** Implemented at the user-controlled local decrypt boundary. */
  (ciphertext: string, moduleId: string): Promise<VerificationFields>;
}

export interface VerificationReceipt {
  version: 1;
  moduleId: string;
  providerId: string;
  status: ProviderCheckResult['status'];
  checks: string[];
  reference?: string;
  verifiedAt: string;
  digest: string;
}

export interface ProcessVectorOptions {
  consent: ProviderConsent;
  decryptVector: DecryptVectorForVerification;
  encryptReceipt: EncryptReceipt;
}

const PURPOSE_MAX_LENGTH = 160;
const FIELD_MAX_LENGTH = 64;
const MAX_FIELDS = 20;
const MAX_ITEMS = 20;
const MAX_VALUE_LENGTH = 4096;

/**
 * Third Party API Agent (TPA).
 *
 * The agent is a policy gateway, not a generic HTTP proxy. Only explicitly
 * registered adapters can receive data. Provider calls receive a minimized
 * field projection after purpose and field-scoped user consent. Input is the
 * ciphertext stored by an Identity Vector Module. A local decrypt bridge must
 * unlock it for provider validation; providers necessarily see the selected
 * values in plaintext. The reduced receipt is encrypted by the client-held key, then
 * handed to Architect AI. Provider payloads and user values are never logged
 * or persisted by this class.
 */
export abstract class ThirdPartyAgent {
  protected abstract moduleId: string;
  protected abstract availableApis: string[];

  protected constructor(
    private readonly providers: ReadonlyMap<string, VerificationProvider> = new Map(),
  ) {}

  async processUserVector(
    userId: string,
    data: EncryptedVectorInput[],
    options?: ProcessVectorOptions,
  ): Promise<{ success: true; verifiedCount: number; receiptDigest: string } | { success: false; code: string }> {
    if (!options?.consent) return { success: false, code: 'CONSENT_REQUIRED' };
    if (
      typeof options.decryptVector !== 'function' ||
      typeof options.encryptReceipt !== 'function' ||
      !Array.isArray(data)
    ) {
      return { success: false, code: 'INVALID_REQUEST' };
    }

    const { consent, decryptVector, encryptReceipt } = options;
    if (!isValidConsent(consent)) return { success: false, code: 'INVALID_REQUEST' };
    const provider = this.providers.get(consent.providerId);
    if (!provider || !this.availableApis.includes(provider.id)) {
      return { success: false, code: 'PROVIDER_NOT_CONFIGURED' };
    }
    if (data.length === 0 || data.length > MAX_ITEMS) {
      return { success: false, code: 'INVALID_REQUEST' };
    }

    const permitted = new Set(provider.allowedFields);
    if (consent.fields.some((field) => !permitted.has(field))) {
      return { success: false, code: 'CONSENT_SCOPE_MISMATCH' };
    }
    // Send exactly the fields the user selected, never the adapter's full scope.
    const selectedFields = [...consent.fields];
    if (selectedFields.length === 0) {
      return { success: false, code: 'CONSENT_SCOPE_MISMATCH' };
    }

    try {
      // Sequential calls bound the disclosure and avoid unbounded provider fanout.
      const results: ProviderCheckResult[] = [];
      for (const item of data) {
        if (!item || typeof item.ciphertext !== 'string' || item.ciphertext.length === 0) {
          return { success: false, code: 'INVALID_ENCRYPTED_VECTOR' };
        }
        const decrypted = await decryptVector(item.ciphertext, this.moduleId);
        if (!isValidFields(decrypted)) return { success: false, code: 'DECRYPTION_FAILED' };
        const minimized = pickFields(decrypted, selectedFields);
        if (Object.keys(minimized).length !== selectedFields.length) {
          return { success: false, code: 'CONSENTED_FIELD_MISSING' };
        }
        const result = await provider.verify(minimized, consent.purpose);
        results.push(sanitizeProviderResult(result));
      }

      const references = results.flatMap((result) => result.reference ? [result.reference] : []).slice(0, MAX_ITEMS);
      const receiptBody = {
        version: 1 as const,
        moduleId: this.moduleId,
        providerId: provider.id,
        status: results.every((result) => result.status === 'verified')
          ? 'verified' as const
          : results.some((result) => result.status === 'not_verified')
            ? 'not_verified' as const
            : 'inconclusive' as const,
        checks: [...new Set(results.flatMap((result) => result.checks))].slice(0, 20),
        reference: references.length ? references.join(',').slice(0, 512) : undefined,
        verifiedAt: new Date().toISOString(),
      };
      const digest = crypto.createHash('sha256').update(canonicalJson(receiptBody)).digest('hex');
      const receipt: VerificationReceipt = {
        ...receiptBody,
        digest,
      };
      const encryptedData = await encryptReceipt(receipt);
      if (typeof encryptedData !== 'string' || encryptedData.length === 0) {
        return { success: false, code: 'RECEIPT_ENCRYPTION_FAILED' };
      }

      await architectAI.collectPacket(userId, {
        moduleId: this.moduleId,
        encryptedData,
        verificationToken: digest,
        timestamp: receipt.verifiedAt,
      });

      return {
        success: true,
        verifiedCount: results.filter((result) => result.status === 'verified').length,
        receiptDigest: digest,
      };
    } catch {
      // Do not include provider errors in HTTP responses: provider SDK errors
      // commonly echo request bodies, IDs, or submitted PII.
      return { success: false, code: 'VERIFICATION_FAILED' };
    }
  }
}

function isValidConsent(consent: ProviderConsent): boolean {
  return Boolean(
    consent &&
    typeof consent.providerId === 'string' &&
    typeof consent.purpose === 'string' &&
    consent.purpose.trim().length > 0 && consent.purpose.length <= PURPOSE_MAX_LENGTH &&
    typeof consent.grantedAt === 'string' && Number.isFinite(Date.parse(consent.grantedAt)) &&
    Array.isArray(consent.fields) && consent.fields.length > 0 && consent.fields.length <= MAX_FIELDS &&
    consent.fields.every((field) => typeof field === 'string' && field.length <= FIELD_MAX_LENGTH),
  );
}

function pickFields(input: VerificationFields, allowed: readonly string[]): VerificationFields {
  const result: VerificationFields = {};
  for (const field of allowed) {
    if (Object.prototype.hasOwnProperty.call(input, field)) result[field] = input[field];
  }
  return result;
}

function isValidFields(input: unknown): input is VerificationFields {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  return Object.values(input).every((value) =>
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && value.length <= MAX_VALUE_LENGTH),
  );
}

function sanitizeProviderResult(result: ProviderCheckResult): ProviderCheckResult {
  if (!result || !['verified', 'not_verified', 'inconclusive'].includes(result.status)) {
    throw new Error('Invalid provider response');
  }
  const checks = Array.isArray(result.checks)
    ? result.checks.filter((check) => typeof check === 'string').map((check) => check.slice(0, 100)).slice(0, 20)
    : [];
  const reference = typeof result.reference === 'string' && /^[a-zA-Z0-9._:-]{1,128}$/.test(result.reference)
    ? result.reference
    : undefined;
  return { status: result.status, checks, reference };
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}
