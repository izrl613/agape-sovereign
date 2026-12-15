import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type Scalar = string | number | boolean;
export type ProcessedValue = Scalar | null | ProcessedValue[] | { [key: string]: ProcessedValue };
export type ProcessedFields = Record<string, ProcessedValue>;
export type ProviderStatus = 'verified' | 'not_verified' | 'inconclusive';

export interface ProviderConsent {
  /** Explicit provider shown to and selected by the user. */
  providerId: string;
  /** Purpose shown to the user before the call. Keep this generic; no PII. */
  purpose: string;
  /** Exact field names the user approved for this provider. */
  fields: string[];
}

export interface ProviderReceipt {
  version: 1;
  runId: string;
  moduleId: string;
  providerId: string;
  providerLabel: string;
  privacyPolicyUrl: string;
  dataRetention: string;
  purpose: string;
  status: ProviderStatus;
  fields: string[];
  checks: string[];
  issuedAt: string;
  inputCommitment: string;
  digest: string;
  /** HMAC made by the local gateway; the PDF process verifies it before export. */
  signature: string;
}

export interface ProviderManifest {
  id: string;
  label: string;
  description: string;
  privacyPolicyUrl: string;
  dataRetention: string;
  /** `*` enables a provider for any vector; prefer a narrow module list. */
  modules: string[];
  allowedFields: string[];
  endpoint: string;
  /** Name of an environment variable containing an optional Bearer token. */
  bearerTokenEnv?: string;
  /** Request names map provider field names to processed field names. */
  requestFields?: Record<string, string>;
  responseStatusPath: string;
  verifiedValues: Scalar[];
  notVerifiedValues: Scalar[];
  /** Provider response codes mapped to static, non-PII labels. */
  checkLabels?: Record<string, string>;
  responseChecksPath?: string;
}

export interface ProviderAdapter {
  readonly manifest: ProviderManifest;
  verify(fields: ProcessedFields, purpose: string): Promise<{
    status: ProviderStatus;
    checks: string[];
  }>;
}

const MAX_FIELDS = 20;
const MAX_FIELD_BYTES = 4096;
const MAX_RESPONSE_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
export const VALIDATION_PURPOSE = 'Verify user-selected Architect-processed fields before PDF export.';

/**
 * Generic REST/JSON adapter for standards-based vendor APIs. Vendor-specific
 * OAuth, signed requests, or unusual payloads implement ProviderAdapter.
 */
export class RestJsonProviderAdapter implements ProviderAdapter {
  constructor(readonly manifest: ProviderManifest, private readonly allowedHosts: ReadonlySet<string>) {
    const endpoint = new URL(manifest.endpoint);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
        endpoint.search || endpoint.hash || (endpoint.port !== '' && endpoint.port !== '443') ||
        !allowedHosts.has(endpoint.hostname.toLowerCase())) {
      throw new Error(`Provider ${manifest.id} endpoint is not on the HTTPS host allowlist.`);
    }
    if (!manifest.id || !manifest.label || manifest.label.length > 80 || !manifest.description || manifest.description.length > 300 || !manifest.privacyPolicyUrl || manifest.privacyPolicyUrl.length > 2048 ||
        !manifest.dataRetention || manifest.dataRetention.length > 200 || !manifest.allowedFields.length || !manifest.responseStatusPath ||
        !Array.isArray(manifest.modules) || !manifest.verifiedValues.length) {
      throw new Error(`Provider ${manifest.id || '(unknown)'} has an incomplete manifest.`);
    }
    const privacyPolicyUrl = new URL(manifest.privacyPolicyUrl);
    if (privacyPolicyUrl.protocol !== 'https:' || privacyPolicyUrl.username || privacyPolicyUrl.password) {
      throw new Error(`Provider ${manifest.id} must declare an HTTPS privacy policy URL.`);
    }
    if (manifest.allowedFields.some((field) => typeof field !== 'string' || field.length === 0 || field.length > 64) ||
        manifest.modules.some((moduleId) => typeof moduleId !== 'string' || moduleId.length > 64) ||
        Object.entries(manifest.requestFields ?? {}).some(([providerField, localField]) =>
          providerField.length > 64 || typeof localField !== 'string' || localField.length > 64) ||
        Object.entries(manifest.checkLabels ?? {}).some(([code, label]) =>
          code.length > 64 || typeof label !== 'string' || label.length === 0 || label.length > 100)) {
      throw new Error(`Provider ${manifest.id} has invalid module or field scopes.`);
    }
  }

  async verify(fields: ProcessedFields, _purpose: string) {
    const endpoint = new URL(this.manifest.endpoint);
    const bodyFields: ProcessedFields = {};
    const mapping = this.manifest.requestFields ?? Object.fromEntries(
      this.manifest.allowedFields.map((field) => [field, field]),
    );
    for (const [providerField, localField] of Object.entries(mapping)) {
      if (Object.prototype.hasOwnProperty.call(fields, localField)) bodyFields[providerField] = fields[localField];
    }
    if (!Object.keys(bodyFields).length) throw new Error('No approved fields matched provider request mapping.');

    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (this.manifest.bearerTokenEnv) {
      const token = process.env[this.manifest.bearerTokenEnv];
      if (!token) throw new Error(`Provider credential ${this.manifest.bearerTokenEnv} is not configured.`);
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      // Purpose remains local consent metadata; do not send it to vendors.
      body: JSON.stringify({ data: bodyFields }),
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) throw new Error('Provider redirects are disabled.');
    if (!response.ok) throw new Error(`Provider request failed (${response.status}).`);
    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (declaredLength > MAX_RESPONSE_BYTES) throw new Error('Provider response is too large.');
    const responseText = await readLimitedBody(response, MAX_RESPONSE_BYTES);
    const payload: unknown = JSON.parse(responseText);
    const statusValue = getPath(payload, this.manifest.responseStatusPath);
    const status: ProviderStatus = this.manifest.verifiedValues.some((value) => value === statusValue)
      ? 'verified'
      : this.manifest.notVerifiedValues.some((value) => value === statusValue)
        ? 'not_verified'
        : 'inconclusive';
    const checksValue = this.manifest.responseChecksPath
      ? getPath(payload, this.manifest.responseChecksPath)
      : [];
    const checks = Array.isArray(checksValue)
      ? checksValue.filter((item): item is string => typeof item === 'string').slice(0, 20)
      : [];
    return { status, checks };
  }
}

/** Provider registry populated from trusted local configuration/code. */
export class ProviderRegistry {
  private readonly adapters = new Map<string, ProviderAdapter>();

  register(adapter: ProviderAdapter): void {
    const id = adapter.manifest.id;
    if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(id)) throw new Error('Invalid provider ID.');
    if (this.adapters.has(id)) throw new Error(`Provider ${id} is already registered.`);
    this.adapters.set(id, adapter);
  }

  registerAll(adapters: ProviderAdapter[]): void {
    const ids = adapters.map((adapter) => adapter.manifest.id);
    if (new Set(ids).size !== ids.length || ids.some((id) =>
      !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(id) || this.adapters.has(id))) {
      throw new Error('Provider configuration contains a duplicate ID.');
    }
    for (const adapter of adapters) this.adapters.set(adapter.manifest.id, adapter);
  }

  get(id: string): ProviderAdapter | undefined { return this.adapters.get(id); }
  list(moduleId: string): Array<Pick<ProviderManifest, 'id' | 'label' | 'description' | 'privacyPolicyUrl' | 'dataRetention' | 'allowedFields'>> {
    return [...this.adapters.values()]
      .filter(({ manifest }) => manifest.modules.includes('*') || manifest.modules.includes(moduleId))
      .map(({ manifest }) => ({
        id: manifest.id,
        label: manifest.label,
        description: manifest.description,
        privacyPolicyUrl: manifest.privacyPolicyUrl,
        dataRetention: manifest.dataRetention,
        allowedFields: [...manifest.allowedFields],
      }));
  }
}

export interface VerifyProcessedDataInput {
  runId: string;
  moduleId: string;
  /** Structured, transient output produced by Architect AI in the local process. */
  processedFields: ProcessedFields;
  consent: ProviderConsent;
}

export class ThirdPartyApiAgent {
  constructor(private readonly registry: ProviderRegistry, private readonly receiptKey?: Buffer) {}

  listProviders(moduleId: string) { return this.registry.list(moduleId); }

  async verifyProcessedData(input: VerifyProcessedDataInput): Promise<ProviderReceipt> {
    validateInput(input);
    if (!this.receiptKey || this.receiptKey.byteLength < 32) throw new Error('RECEIPT_SIGNING_UNAVAILABLE');
    const adapter = this.registry.get(input.consent.providerId);
    if (!adapter) throw new Error('PROVIDER_NOT_CONFIGURED');
    const { manifest } = adapter;
    if (!manifest.modules.includes('*') && !manifest.modules.includes(input.moduleId)) {
      throw new Error('PROVIDER_MODULE_UNSUPPORTED');
    }
    if (input.consent.fields.some((field) => !manifest.allowedFields.includes(field))) {
      throw new Error('CONSENT_SCOPE_MISMATCH');
    }

    // Disclose exactly the user-approved values. The provider necessarily sees
    // these selected values in plaintext; the local MCP process never logs them.
    const selectedFields: ProcessedFields = {};
    for (const field of input.consent.fields) {
      if (!Object.prototype.hasOwnProperty.call(input.processedFields, field)) {
        throw new Error('CONSENTED_FIELD_MISSING');
      }
      selectedFields[field] = input.processedFields[field];
    }

    const providerResult = sanitizeProviderResult(
      await adapter.verify(selectedFields, input.consent.purpose),
      manifest,
    );
    const receiptBody = {
      version: 1 as const,
      runId: input.runId,
      moduleId: input.moduleId,
      providerId: manifest.id,
      providerLabel: manifest.label,
      privacyPolicyUrl: manifest.privacyPolicyUrl,
      dataRetention: manifest.dataRetention,
      purpose: VALIDATION_PURPOSE,
      status: providerResult.status,
      fields: [...input.consent.fields],
      checks: providerResult.checks.slice(0, 20),
      issuedAt: new Date().toISOString(),
      inputCommitment: createHmac('sha256', this.receiptKey)
        .update(`tpa-input-v1:${canonicalJson(selectedFields)}`).digest('hex'),
    };
    const digest = createHash('sha256').update(canonicalJson(receiptBody)).digest('hex');
    const receiptWithoutSignature = { ...receiptBody, digest };
    const signature = createHmac('sha256', this.receiptKey)
      .update(canonicalJson(receiptWithoutSignature)).digest('hex');
    const receipt: ProviderReceipt = { ...receiptWithoutSignature, signature };

    // Second validation gate: verify structure, binding, and digest before any
    // caller can hand the receipt or processed data to the PDF stage.
    if (!validateReceipt(receipt, input.runId, input.moduleId, this.receiptKey)) throw new Error('RECEIPT_VALIDATION_FAILED');
    return receipt;
  }
}

export function validateReceipt(receipt: ProviderReceipt, runId: string, moduleId: string, receiptKey?: Buffer): boolean {
  if (!receipt || receipt.version !== 1 || receipt.runId !== runId || receipt.moduleId !== moduleId ||
      !['verified', 'not_verified', 'inconclusive'].includes(receipt.status) ||
      !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(receipt.providerId) ||
      typeof receipt.providerLabel !== 'string' || receipt.providerLabel.length > 80 ||
      typeof receipt.privacyPolicyUrl !== 'string' || receipt.privacyPolicyUrl.length > 2048 ||
      typeof receipt.dataRetention !== 'string' || receipt.dataRetention.length > 200 ||
      receipt.purpose !== VALIDATION_PURPOSE ||
      !Array.isArray(receipt.fields) || receipt.fields.length < 1 || receipt.fields.length > MAX_FIELDS ||
      receipt.fields.some((field) => typeof field !== 'string' || field.length > 64) ||
      !Array.isArray(receipt.checks) || receipt.checks.length > 20 ||
      receipt.checks.some((label) => typeof label !== 'string' || label.length > 100) ||
      !/^[a-f0-9]{64}$/.test(receipt.inputCommitment) ||
      !/^[a-f0-9]{64}$/.test(receipt.digest) || !/^[a-f0-9]{64}$/.test(receipt.signature) ||
      !receiptKey || receiptKey.byteLength < 32) return false;
  const { digest, signature, ...body } = receipt;
  const expectedDigest = createHash('sha256').update(canonicalJson(body)).digest('hex');
  if (digest !== expectedDigest) return false;
  const expected = createHmac('sha256', receiptKey).update(canonicalJson({ ...body, digest })).digest();
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function validateInput(input: VerifyProcessedDataInput): void {
  if (!input || !/^[a-f0-9-]{8,80}$/i.test(input.runId) || !/^[a-z0-9_-]{1,64}$/i.test(input.moduleId)) {
    throw new Error('INVALID_RUN_OR_MODULE');
  }
  if (!input.consent || typeof input.consent.providerId !== 'string' ||
      input.consent.purpose !== VALIDATION_PURPOSE || !Array.isArray(input.consent.fields) ||
      input.consent.fields.length === 0 || input.consent.fields.length > MAX_FIELDS ||
      new Set(input.consent.fields).size !== input.consent.fields.length ||
      input.consent.fields.some((field) => typeof field !== 'string' || field.length > 64)) {
    throw new Error('CONSENT_REQUIRED_OR_INVALID');
  }
  if (!input.processedFields || typeof input.processedFields !== 'object' || Array.isArray(input.processedFields) ||
      Object.keys(input.processedFields).length > MAX_FIELDS ||
      Buffer.byteLength(canonicalJson(input.processedFields), 'utf8') > 64 * 1024 ||
      Object.entries(input.processedFields).some(([key, value]) => key.length > 64 || !isValidValue(value, 0))) {
    throw new Error('INVALID_PROCESSED_FIELDS');
  }
}

function isValidValue(value: unknown, depth: number): value is ProcessedValue {
  if (depth > 4) return false;
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return Buffer.byteLength(value, 'utf8') <= MAX_FIELD_BYTES;
  if (Array.isArray(value)) return value.length <= 50 && value.every((item) => isValidValue(item, depth + 1));
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    return entries.length <= MAX_FIELDS && entries.every(([key, item]) => key.length <= 64 && isValidValue(item, depth + 1));
  }
  return false;
}

function sanitizeProviderResult(
  result: { status: ProviderStatus; checks: string[] },
  manifest: ProviderManifest,
) {
  if (!result || !['verified', 'not_verified', 'inconclusive'].includes(result.status) || !Array.isArray(result.checks)) {
    throw new Error('INVALID_PROVIDER_RESPONSE');
  }
  return {
    status: result.status,
    checks: result.checks.filter((check): check is string => typeof check === 'string')
      .map((code) => manifest.checkLabels?.[code])
      .filter((label): label is string => typeof label === 'string')
      .slice(0, 20),
  };
}

async function readLimitedBody(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Provider response is too large.');
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(body);
}

function getPath(payload: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, segment) => {
    if (!current || typeof current !== 'object') return undefined;
    return (current as Record<string, unknown>)[segment];
  }, payload);
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}
