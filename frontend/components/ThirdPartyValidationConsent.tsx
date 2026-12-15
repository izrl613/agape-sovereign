import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { listThirdPartyProviders, THIRD_PARTY_VALIDATION_PURPOSE, validateReceiptsBeforePdf, verifyArchitectOutput, type ThirdPartyProvider, type ThirdPartyValidationReceipt } from '../services/thirdPartyValidation';

export interface ArchitectPreparedModule {
  moduleId: string;
  moduleName: string;
  fields: Record<string, string>;
}

interface Props {
  modules: ArchitectPreparedModule[];
  onCancel: () => void;
  onVerified: (runId: string, receipts: ThirdPartyValidationReceipt[], fieldsByModule: Record<string, Record<string, string>>) => void;
}

/** Explicit per-provider and per-field consent gate for the local TPA. */
export function ThirdPartyValidationConsent({ modules, onCancel, onVerified }: Props) {
  const [providers, setProviders] = useState<Record<string, ThirdPartyProvider[]>>({});
  const [providerIds, setProviderIds] = useState<Record<string, string>>({});
  const [selectedFields, setSelectedFields] = useState<Record<string, string[]>>({});
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [loadingProviders, setLoadingProviders] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const runId = useMemo(() => crypto.randomUUID(), []);

  useEffect(() => {
    let active = true;
    Promise.all(modules.map(async (module) => [module.moduleId, await listThirdPartyProviders(module.moduleId)] as const))
      .then((entries) => { if (active) setProviders(Object.fromEntries(entries)); })
      .catch(() => { if (active) setError('The local Architect gateway is unavailable. Start the local MCP server to load provider disclosures.'); })
      .finally(() => { if (active) setLoadingProviders(false); });
    return () => { active = false; };
  }, [modules]);

  const ready = !loadingProviders && modules.length > 0 && modules.every((module) =>
    Boolean(providerIds[module.moduleId] && selectedFields[module.moduleId]?.length && consents[module.moduleId]),
  );

  const verify = async () => {
    if (!ready || running) return;
    setRunning(true);
    setError('');
    try {
      const receipts: ThirdPartyValidationReceipt[] = [];
      const fieldsByModule: Record<string, Record<string, string>> = {};
      for (const module of modules) {
        const fields = Object.fromEntries(selectedFields[module.moduleId].map((key) => [key, module.fields[key]]));
        const receipt = await verifyArchitectOutput({
          runId,
          moduleId: module.moduleId,
          providerId: providerIds[module.moduleId],
          fields: selectedFields[module.moduleId],
          processedFields: fields,
        });
        receipts.push(receipt);
        fieldsByModule[module.moduleId] = fields;
      }
      await validateReceiptsBeforePdf(runId, receipts);
      onVerified(runId, receipts, fieldsByModule);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Provider verification failed. PDF export is blocked.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-[#020611]/95 p-4 backdrop-blur">
      <section role="dialog" aria-modal="true" aria-labelledby="tpa-consent-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#00D4FF]/40 bg-[#081229] p-5 text-[#F8FAFC] shadow-2xl">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-1 h-6 w-6 shrink-0 text-[#00D4FF]" />
          <div>
            <h2 id="tpa-consent-title" className="font-orbitron text-lg font-bold text-[#00D4FF]">THIRD-PARTY VALIDATION CONSENT</h2>
            <p className="mt-1 text-sm leading-relaxed text-[#A9BDD0]">
              Architect prepares these values locally. For ordinary public APIs, selected values are sent to the named provider in plaintext over HTTPS; stored ciphertext cannot be checked by those APIs. Review the provider, exact fields, purpose, privacy policy, and retention for every module.
            </p>
          </div>
        </div>

        {loadingProviders && <div className="mt-5 flex items-center gap-2 text-sm text-[#A9BDD0]"><Loader2 className="h-4 w-4 animate-spin" /> Loading local provider disclosures…</div>}
        <div className="mt-5 space-y-3">
          {modules.map((module) => {
            const choices = providers[module.moduleId] || [];
            const selected = choices.find((provider) => provider.id === providerIds[module.moduleId]);
            const allowed = selected?.allowedFields.filter((field) => Object.hasOwn(module.fields, field)) || [];
            return (
              <article key={module.moduleId} className="rounded-xl border border-[#00D4FF]/20 bg-[#060D1F] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-orbitron text-xs font-bold">{module.moduleName}</h3>
                  <select
                    aria-label={`Provider for ${module.moduleName}`}
                    disabled={loadingProviders || running}
                    value={providerIds[module.moduleId] || ''}
                    className="rounded border border-slate-600 bg-slate-900 px-2 py-1.5 text-xs text-white"
                    onChange={(event) => {
                      const providerId = event.target.value;
                      setProviderIds((current) => ({ ...current, [module.moduleId]: providerId }));
                      setSelectedFields((current) => ({ ...current, [module.moduleId]: [] }));
                      setConsents((current) => ({ ...current, [module.moduleId]: false }));
                    }}
                  >
                    <option value="">{choices.length ? 'Choose a provider' : 'No compatible provider configured'}</option>
                    {choices.map((provider) => <option value={provider.id} key={provider.id}>{provider.label}</option>)}
                  </select>
                </div>
                {selected && <>
                  <p className="mt-2 text-xs text-[#A9BDD0]">{selected.description}</p>
                  <p className="mt-1 text-xs text-[#A9BDD0]">Purpose: {THIRD_PARTY_VALIDATION_PURPOSE}</p>
                  <p className="mt-1 text-xs text-[#A9BDD0]">Retention: {selected.dataRetention} · <a className="text-[#00D4FF] underline" href={selected.privacyPolicyUrl} target="_blank" rel="noreferrer">Privacy policy</a></p>
                  <div className="mt-3 space-y-2">
                    {allowed.map((field) => (
                      <label key={field} className="flex items-start gap-2 rounded border border-white/10 p-2 text-xs">
                        <input
                          type="checkbox"
                          checked={selectedFields[module.moduleId]?.includes(field) || false}
                          disabled={running}
                          onChange={(event) => {
                            setSelectedFields((current) => {
                              const next = new Set(current[module.moduleId] || []);
                              event.target.checked ? next.add(field) : next.delete(field);
                              return { ...current, [module.moduleId]: [...next] };
                            });
                            setConsents((prior) => ({ ...prior, [module.moduleId]: false }));
                          }}
                        />
                        <span><strong>{field}</strong><br /><code className="break-all text-[#A9BDD0]">{module.fields[field]}</code></span>
                      </label>
                    ))}
                    {allowed.length === 0 && <p className="text-xs text-amber-300">This provider has no allowed fields matching Architect's output for this module.</p>}
                  </div>
                  {allowed.length > 0 && <label className="mt-3 flex items-start gap-2 text-xs text-amber-200">
                    <input
                      type="checkbox"
                      checked={consents[module.moduleId] || false}
                      disabled={running || !selectedFields[module.moduleId]?.length}
                      onChange={(event) => setConsents((current) => ({ ...current, [module.moduleId]: event.target.checked }))}
                    />
                    I consent to send only the checked fields to {selected.label} for accuracy verification before PDF export.
                  </label>}
                </>}
              </article>
            );
          })}
        </div>

        {error && <div role="alert" className="mt-4 flex gap-2 rounded-lg border border-rose-400/40 bg-rose-400/10 p-3 text-xs text-rose-200"><AlertTriangle className="h-4 w-4 shrink-0" />{error}</div>}
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" onClick={onCancel} disabled={running} className="rounded-lg border border-slate-600 px-4 py-2 text-xs text-slate-200 disabled:opacity-50">Cancel export</button>
          <button type="button" onClick={() => void verify()} disabled={!ready || running} className="flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-40">
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {running ? 'VERIFYING…' : 'VERIFY AND CONTINUE'}
          </button>
        </div>
      </section>
    </div>
  );
}
