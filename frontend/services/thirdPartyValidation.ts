export interface ThirdPartyProvider {
  id: string;
  label: string;
  description: string;
  privacyPolicyUrl: string;
  dataRetention: string;
  allowedFields: string[];
}

export interface ThirdPartyValidationReceipt {
  version: 1;
  runId: string;
  moduleId: string;
  providerId: string;
  providerLabel: string;
  privacyPolicyUrl: string;
  dataRetention: string;
  purpose: string;
  status: 'verified' | 'not_verified' | 'inconclusive';
  fields: string[];
  checks: string[];
  issuedAt: string;
  inputCommitment: string;
  digest: string;
  signature: string;
}

const env = import.meta.env as ImportMetaEnv & { VITE_ARCHITECT_MCP_URL?: string };
const GATEWAY_URL = (env.VITE_ARCHITECT_MCP_URL || 'http://127.0.0.1:3001').replace(/\/$/, '');
export const THIRD_PARTY_VALIDATION_PURPOSE = 'Verify user-selected Architect-processed fields before PDF export.';

async function gatewayRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : `LOCAL_GATEWAY_HTTP_${response.status}`);
  return data as T;
}

export async function listThirdPartyProviders(moduleId: string): Promise<ThirdPartyProvider[]> {
  const response = await gatewayRequest<{ providers: ThirdPartyProvider[] }>(
    `/api/third-party/providers/${encodeURIComponent(moduleId)}`,
  );
  return Array.isArray(response.providers) ? response.providers : [];
}

export async function verifyArchitectOutput(input: {
  runId: string;
  moduleId: string;
  providerId: string;
  fields: string[];
  processedFields: Record<string, string>;
}): Promise<ThirdPartyValidationReceipt> {
  const response = await gatewayRequest<{ pdf_handoff_ready: boolean; receipt: ThirdPartyValidationReceipt }>(
    '/api/third-party/validate-architect-output',
    {
      method: 'POST',
      body: JSON.stringify({
        run_id: input.runId,
        module_id: input.moduleId,
        provider_id: input.providerId,
        purpose: THIRD_PARTY_VALIDATION_PURPOSE,
        consented_fields: input.fields,
        processed_fields: input.processedFields,
      }),
    },
  );
  if (!response.receipt || !['verified', 'not_verified', 'inconclusive'].includes(response.receipt.status) ||
      response.receipt.runId !== input.runId || response.receipt.moduleId !== input.moduleId ||
      response.receipt.providerId !== input.providerId || response.receipt.purpose !== THIRD_PARTY_VALIDATION_PURPOSE ||
      !Array.isArray(response.receipt.fields) ||
      JSON.stringify([...response.receipt.fields].sort()) !== JSON.stringify([...input.fields].sort())) {
    throw new Error(`PROVIDER_RECEIPT_INVALID:${input.moduleId}`);
  }
  // Non-verified and inconclusive receipts are preserved for explicit user review;
  // the PDF must label them accurately and never promote them to verified.
  return response.receipt;
}

export async function validateReceiptsBeforePdf(
  runId: string,
  receipts: ThirdPartyValidationReceipt[],
): Promise<void> {
  const response = await gatewayRequest<{ valid: boolean }>('/api/third-party/validate-receipts', {
    method: 'POST',
    body: JSON.stringify({ run_id: runId, receipts }),
  });
  if (!response.valid) throw new Error('RECEIPT_VALIDATION_FAILED');
}

