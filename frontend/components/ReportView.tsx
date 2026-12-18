import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileDown, FolderUp, HardDrive, Trash2, Download, FileCheck2 } from 'lucide-react';
import { NEON } from '../theme';
import { useSovereign } from '../context/SovereignContext';
import { MODULE_CONFIGS } from '../module-config';
import {
  AUDIT_MONTHS,
  auditExpiry,
  buildAuditPdf,
  checkpointSchedule,
  downloadPdf,
  savePdfToGoogleDrive,
} from '../services/auditPdf';
import {
  deleteVaultReport,
  downloadTextArtifact,
  listVaultReports,
  pruneOldVaultReports,
  saveReportToVault,
  type VaultReportMetadata,
} from '../services/localVaultService';
import { Sha256Badge } from './Sha256Badge';
import { SaveExportWarningModal } from './SaveExportWarningModal';
import { classifyReceipt } from '../services/classification';
import { GOOGLE_CANCELLED } from '../firebase';
import { openEntry, sha256IdFor } from '../services/sha256Vault';
import { processIdentityFieldsLocally } from '../services/architect';
import type { ArchitectPreparedModule } from './ThirdPartyValidationConsent';
import { ThirdPartyValidationConsent } from './ThirdPartyValidationConsent';
import type { ThirdPartyValidationReceipt } from '../services/thirdPartyValidation';
import { verifyReceiptAttestation } from '../services/receiptIntegrity';

/**
 * 26-Month Identity Audit. Generated on-device from real receipts.
 * Google (federated) users save it directly to their own Google Drive;
 * passkey/guest users download it, or attach Google for Drive saving.
 * Also supports local IndexedDB 26-month zero-PII DPC snapshot archiving.
 */
export const ReportView: React.FC = () => {
  const { user, sovereignId, receipts, sessionEntries, googleAccessToken, attachGoogle, loginWithGoogle, dek } = useSovereign();
  const [busy, setBusy] = useState<'DOWNLOAD' | 'DRIVE' | 'VAULT' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [driveLink, setDriveLink] = useState<string | null>(null);
  const [documentHash, setDocumentHash] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [vaultReports, setVaultReports] = useState<VaultReportMetadata[]>([]);
  const [preparedModules, setPreparedModules] = useState<ArchitectPreparedModule[] | null>(null);
  const [pendingExport, setPendingExport] = useState<'DOWNLOAD' | 'DRIVE' | null>(null);

  const sensitiveKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const mod of Object.values(MODULE_CONFIGS)) {
      for (const f of mod.dataFields) if (f.sensitive) keys.add(f.key);
    }
    return keys;
  }, []);

  const refreshVault = useCallback(async () => {
    if (!user) return;
    try {
      await pruneOldVaultReports(user.id);
      const items = await listVaultReports(user.id, 'dpc_report');
      setVaultReports(items);
    } catch {
      setVaultReports([]);
    }
  }, [user]);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  const build = async (postArchitectVerification: { runId: string; receipts: ThirdPartyValidationReceipt[]; reviewedByUser: boolean; skippedModules: Array<{ moduleId: string; moduleName: string; reason: string }> }) => {
    if (!user || !sovereignId) throw new Error('Not signed in.');
    return buildAuditPdf({
      email: user.email,
      method: user.method,
      sovereignId,
      sha256Id: await sha256IdFor('report:pdf', user.id),
      receipts,
      sessionEntries,
      sensitiveKeys,
      postArchitectVerification,
    });
  };

  const beginVerifiedExport = async (target: 'DOWNLOAD' | 'DRIVE') => {
    setError(null); setStatus(null); setDriveLink(null);
    if (!user || !sovereignId || !dek) {
      setError('Unlock the local encryption enclave before generating a verified PDF.');
      return;
    }
    setBusy(target);
    try {
      const latest = new Map<string, (typeof receipts)[number]>();
      for (const receipt of receipts) {
        const prior = latest.get(receipt.moduleId);
        if (!prior || receipt.sealedAt > prior.sealedAt) latest.set(receipt.moduleId, receipt);
      }
      if (latest.size === 0) throw new Error('Seal at least one module before export.');
      const prepared: ArchitectPreparedModule[] = [];
      for (const receipt of latest.values()) {
        if (receipt.attestation && !(await verifyReceiptAttestation(receipt.attestation))) {
          throw new Error(`Receipt integrity failed for ${receipt.moduleName}.`);
        }
        const config = MODULE_CONFIGS[receipt.moduleId];
        if (!config) throw new Error(`No field schema is available for ${receipt.moduleName}.`);
        const plaintext = sessionEntries[receipt.sha256Id] ?? await openEntry(receipt.ciphertext, receipt.iv, dek);
        const safeFields = Object.fromEntries(config.dataFields
          .filter((field) => !field.sensitive && field.type !== 'hidden')
          .map((field) => [field.key, (plaintext[field.key] ?? '').trim()])
          .filter(([, value]) => Boolean(value)));
        if (!Object.keys(safeFields).length) {
          prepared.push({ moduleId: config.id, moduleName: config.name, fields: {} });
          continue;
        }
        const processed = await processIdentityFieldsLocally(config.id, config.name, safeFields);
        prepared.push({ moduleId: config.id, moduleName: config.name, fields: processed });
      }
      setPendingExport(target);
      setPreparedModules(prepared);
    } catch (err: any) {
      setError(err?.message ?? 'Local Architect preparation failed. PDF export is blocked.');
      setBusy(null);
    }
  };

  const finishVerifiedExport = async (
    runId: string,
    validationReceipts: ThirdPartyValidationReceipt[],
    _fieldsByModule: Record<string, Record<string, string>>,
    skippedModules: Array<{ moduleId: string; moduleName: string; reason: string }>,
  ) => {
    const target = pendingExport;
    if (!target) return;
    setError(null); setStatus(null); setDriveLink(null);
    try {
      if (target === 'DRIVE') {
        let token = googleAccessToken;
        if (!token) token = user?.method === 'GOOGLE' ? await loginWithGoogle() : await attachGoogle();
        if (!token) throw new Error('Google did not return a Drive access token. Nothing was uploaded.');
        const { blob, filename, documentHash: hash } = await build({ runId, receipts: validationReceipts, reviewedByUser: true, skippedModules });
        const saved = await savePdfToGoogleDrive(blob, filename, token);
        setDocumentHash(hash);
        if (saved.webViewLink) setDriveLink(saved.webViewLink);
        setStatus(`Saved to Google Drive (file ${saved.id}) after third-party verification and local receipt revalidation.`);
      } else {
        const { blob, filename, documentHash: hash } = await build({ runId, receipts: validationReceipts, reviewedByUser: true, skippedModules });
        downloadPdf(blob, filename);
        setDocumentHash(hash);
        setStatus(`Audit downloaded: ${filename}. Provider receipts were revalidated before PDF generation.`);
      }
    } catch (err: any) {
      if (err?.message === GOOGLE_CANCELLED) setError('Google sign-in was cancelled — nothing was uploaded.');
      else if (err?.message === 'DRIVE_TOKEN_EXPIRED') setError('Your Google session token expired. Re-consent and retry.');
      else setError(err?.message ?? 'Could not finish the verified PDF export.');
    } finally {
      setBusy(null);
      setPendingExport(null);
      setPreparedModules(null);
    }
  };

  const buildDpcSnapshotJson = () => {
    const sealedCount = new Set(receipts.map((r) => r.moduleId)).size;
    const verifiedCount = receipts.filter((r) =>
      ['VERIFIED', 'CHECKED_NO_MATCH', 'LOCAL_CHECK_PASSED', 'ARTEFACT_GENERATED'].includes(r.verification.status),
    ).length;
    const sovereignScore = receipts.length === 0 ? 0 : Math.round((sealedCount / 16) * 100);
    return {
      sealedCount,
      verifiedCount,
      sovereignScore,
      payloadJson: JSON.stringify(
        {
          system: 'AGAPE SOVEREIGN ENCLAVE 2026',
          compliance: ['ECRA 2026', 'GDPR Article 16', 'UDHR Article 12', 'CCPA Right to Correct'],
          generatedAt: new Date().toISOString(),
          sovereignId,
          sealedVectors: sealedCount,
          verifiedReceipts: verifiedCount,
          totalReceipts: receipts.length,
          receipts: receipts.map((r) => ({
            moduleId: r.moduleId,
            sha256Id: r.sha256Id,
            status: r.verification.status,
            classification: classifyReceipt(r),
            source: r.verification.source,
            sealedAt: r.sealedAt,
            storage: r.storage,
          })),
        },
        null,
        2,
      ),
    };
  };

  const onDownload = () => void beginVerifiedExport('DOWNLOAD');
  const onDrive = () => void beginVerifiedExport('DRIVE');

  const handleConfirmVaultExport = async (target: 'local' | 'drive' | 'download') => {
    setShowExportModal(false);
    if (target === 'drive') {
      await onDrive();
      return;
    }
    const snapshot = buildDpcSnapshotJson();
    if (target === 'download') {
      downloadTextArtifact(`agape-sovereign-dpc-${Date.now()}.json`, snapshot.payloadJson);
      setStatus('Zero-PII DPC snapshot JSON downloaded to your device.');
      return;
    }
    if (!user) return;
    setError(null);
    setBusy('VAULT');
    try {
      const saved = await saveReportToVault(user.id, {
        kind: 'dpc_report',
        title: `DIFF Audit Snapshot · ${snapshot.sealedCount}/16 Vectors`,
        sovereignScore: snapshot.sovereignScore,
        hdiScore: snapshot.sovereignScore,
        sealedCount: snapshot.sealedCount,
        verifiedCount: snapshot.verifiedCount,
        storageTarget: 'local',
        payloadJson: snapshot.payloadJson,
      });
      await refreshVault();
      setStatus(`Archived ${saved.id} in encrypted IndexedDB Local Vault (26-month rolling retention).`);
    } catch (err: any) {
      setError(err?.message ?? 'Could not save snapshot to IndexedDB Local Vault.');
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteVault = async (id: string) => {
    await deleteVaultReport(id);
    await refreshVault();
  };

  const expiry = auditExpiry();
  const checkpoints = checkpointSchedule();
  const isGoogle = user?.method === 'GOOGLE';

  return (
    <div style={{ maxWidth: 880, margin: '0 auto', paddingBottom: 90 }}>
      <div style={{ fontFamily: "'Share Tech Mono', monospace", fontSize: '0.6rem', color: NEON.orange, letterSpacing: '0.18em' }}>
        IDENTITY AUDIT · {AUDIT_MONTHS}-MONTH WINDOW
      </div>
      <h1 style={{ margin: '6px 0 6px', fontFamily: "'Orbitron', sans-serif", fontSize: '1.5rem', fontWeight: 900, color: NEON.blue, textShadow: `0 0 14px ${NEON.blue}55` }}>
        26-MONTH IDENTITY AUDIT PDF
      </h1>
      <p style={{ color: NEON.textMuted, fontSize: '0.86rem', lineHeight: 1.6, maxWidth: 680 }}>
        Generated on this device from your <strong style={{ color: NEON.text }}>{receipts.length} real sealed receipt(s)</strong> across{' '}
        {new Set(receipts.map((r) => r.moduleId)).size} of 16 modules — every SHA-256 ID, every named verification
        source, and a monthly re-verification schedule until <strong style={{ color: NEON.green }}>{expiry.toISOString().slice(0, 10)}</strong>.
        Sensitive values are masked in the document; nothing is invented.
      </p>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '16px 0 22px' }}>
        {sovereignId && <Sha256Badge hash={sovereignId} label="AUDIT SOVEREIGN SHA-256" size="md" />}
        {documentHash && <Sha256Badge hash={documentHash} label="DOCUMENT SHA-256" size="md" />}
      </div>

      {receipts.length === 0 && (
        <div style={{ border: `1px dashed ${NEON.orange}77`, borderRadius: 12, padding: '14px 16px', marginBottom: 20, fontSize: '0.84rem', color: NEON.text }}>
          <strong style={{ color: NEON.orange }}>Honest empty state:</strong> you have no sealed modules yet, so this audit would
          contain only your Sovereign ID and the schedule. Seal at least the Communication module first for a meaningful report —
          we will not pad it with template findings.
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
        <button
          type="button" onClick={() => void onDownload()} disabled={busy !== null}
          style={{ display: 'inline-flex', gap: 8, alignItems: 'center', padding: '13px 22px', borderRadius: 10, border: `1px solid ${NEON.blue}`, background: 'rgba(0,212,255,0.1)', color: NEON.blue, cursor: 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800, opacity: busy ? 0.6 : 1 }}
        >
          <FileDown size={15} /> {busy === 'DOWNLOAD' ? 'GENERATING…' : 'DOWNLOAD AUDIT PDF'}
        </button>
        <button
          type="button" onClick={() => void onDrive()} disabled={busy !== null}
          style={{ display: 'inline-flex', gap: 8, alignItems: 'center', padding: '13px 22px', borderRadius: 10, border: `1px solid ${NEON.green}`, background: 'rgba(0,255,135,0.09)', color: NEON.green, cursor: 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800, boxShadow: '0 0 16px rgba(0,255,135,0.15)', opacity: busy ? 0.6 : 1 }}
        >
          <FolderUp size={15} /> {busy === 'DRIVE' ? 'SAVING TO DRIVE…' : isGoogle ? 'SAVE TO MY GOOGLE DRIVE' : 'ATTACH GOOGLE · SAVE TO DRIVE'}
        </button>
        <button
          type="button" onClick={() => setShowExportModal(true)} disabled={busy !== null}
          style={{ display: 'inline-flex', gap: 8, alignItems: 'center', padding: '13px 22px', borderRadius: 10, border: `1px solid ${NEON.orange}`, background: 'rgba(255,122,24,0.1)', color: NEON.orange, cursor: 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800, opacity: busy ? 0.6 : 1 }}
        >
          <FileCheck2 size={15} /> {busy === 'VAULT' ? 'ARCHIVING…' : 'ARCHIVE TO LOCAL VAULT'}
        </button>
      </div>

      <p style={{ fontSize: '0.74rem', color: NEON.textMuted, lineHeight: 1.55, maxWidth: 680 }}>
        {isGoogle
          ? 'You are signed in with Google (federated). Saving uses the least-privilege drive.file scope: Agape can only create this file in your Drive; it cannot read the rest of it. That is the dual-protection path — Google account security around your long-term audit archive.'
          : user?.method === 'PASSKEY'
            ? 'Passkey sessions are maximally private but have no cloud archive. Attaching Google gives you dual protection (device passkey + federated Google account) and lets the audit PDF live in your own Drive. Your sealed receipts on this device are untouched either way.'
            : 'Guest sessions are ephemeral. Attach Google to upgrade this same account (your receipts carry over) and save the audit PDF to your federated Drive, or download it now before you close the session.'}
      </p>

      {status && <div role="status" style={{ marginTop: 14, border: `1px solid ${NEON.green}66`, background: 'rgba(0,255,135,0.06)', borderRadius: 10, padding: '11px 14px', fontSize: '0.8rem', color: NEON.text }}>{status} {driveLink && <a href={driveLink} target="_blank" rel="noreferrer" style={{ color: NEON.blue }}>Open in Google Drive →</a>}</div>}
      {error && <div role="alert" style={{ marginTop: 14, border: `1px solid ${NEON.magenta}66`, background: 'rgba(255,46,159,0.07)', borderRadius: 10, padding: '11px 14px', fontSize: '0.8rem', color: '#ffb3d9' }}>⚠ {error}</div>}

      {/* IndexedDB 26-Month Local Vault */}
      <div className="arena-scope" style={{ marginTop: 26 }}>
        <div className="rounded-xl border border-[#00D4FF]/20 bg-[#0A1226]/85 p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[#FF7A18]" />
              <h2 className="font-orbitron text-xs font-bold tracking-wider text-[#FF7A18]">
                LOCAL PROFILE VAULT (INDEXEDDB · 26-MONTH ARCHIVE)
              </h2>
            </div>
            <span className="font-mono-tech text-xs text-[#7B9BB5]">{vaultReports.length} stored</span>
          </div>

          {vaultReports.length === 0 ? (
            <p className="font-mono-tech py-2 text-xs text-[#7B9BB5]">
              No DPC snapshots archived locally yet. Click &ldquo;ARCHIVE TO LOCAL VAULT&rdquo; above to store a zero-PII 26-month snapshot.
            </p>
          ) : (
            <div className="space-y-2.5">
              {vaultReports.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-[#00D4FF]/20 bg-[#060D1F]/70 p-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="font-orbitron text-xs font-bold text-[#00D4FF]">
                      {r.id} · {r.title}
                    </div>
                    <div className="font-mono-tech mt-0.5 text-[11px] text-[#7B9BB5]">
                      Created: {new Date(r.createdAt).toLocaleString()} · Expires: {new Date(r.expiresAt).toLocaleDateString()} · Hash: {r.auditHash.slice(0, 14)}…
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => downloadTextArtifact(`${r.id}.json`, r.payloadJson)}
                      className="font-orbitron inline-flex items-center gap-1.5 rounded-lg border border-[#00D4FF]/40 bg-[#00D4FF]/10 px-3 py-1.5 text-[11px] font-bold text-[#00D4FF] hover:bg-[#00D4FF]/20"
                    >
                      <Download className="h-3.5 w-3.5" />
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteVault(r.id)}
                      aria-label={`Delete report ${r.id}`}
                      className="rounded-lg border border-[#FF2E9F]/35 bg-[#FF2E9F]/10 px-2.5 py-1.5 text-[#FF2E9F] hover:bg-[#FF2E9F]/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <h2 style={{ fontFamily: "'Orbitron', monospace", fontSize: '0.74rem', color: NEON.textMuted, letterSpacing: '0.1em', marginTop: 30 }}>
        RE-VERIFICATION CHECKPOINTS ({AUDIT_MONTHS})
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 7 }}>
        {checkpoints.map((d, i) => (
          <div key={d.toISOString()} style={{ border: '1px solid rgba(0,212,255,0.14)', borderRadius: 9, padding: '8px 11px', fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem', color: NEON.textMuted }}>
            MONTH {String(i + 1).padStart(2, '0')} · <span style={{ color: NEON.text }}>{d.toISOString().slice(0, 10)}</span>
          </div>
        ))}
      </div>

      {user && (
        <SaveExportWarningModal
          open={showExportModal}
          authMethod={user.method}
          onConfirm={(target) => void handleConfirmVaultExport(target)}
          onCancel={() => setShowExportModal(false)}
        />
      )}
      {preparedModules && (
        <ThirdPartyValidationConsent
          modules={preparedModules}
          onCancel={() => { setPreparedModules(null); setPendingExport(null); setBusy(null); }}
          onVerified={(runId, validationReceipts, fieldsByModule, skippedModules) => {
            void finishVerifiedExport(runId, validationReceipts, fieldsByModule, skippedModules);
          }}
        />
      )}
    </div>
  );
};
