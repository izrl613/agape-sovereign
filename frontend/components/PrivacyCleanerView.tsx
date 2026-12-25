import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  HardDrive,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { FONTS, GRADIENT_BORDER, NEON } from '../theme';
import { useSovereign } from '../context/SovereignContext';
import { Sha256Badge } from './Sha256Badge';
import { downloadStructuredPdf } from '../services/localVaultService';
import { recordSecurityAudit } from '../services/securityOperationsService';
import {
  executeSafePrivacyClean,
  runPrivacySecurityScan,
  type CleanupExecutionResult,
  type PrivacySecurityScanReport,
} from '../services/privacyCleanerService';

interface Props {
  onSelectModule?: (moduleId: string) => void;
}

const SEVERITY_COLOR = {
  OK: NEON.green,
  INFO: NEON.blue,
  WARN: NEON.orange,
  CRITICAL: NEON.magenta,
} as const;

const ATTESTATION_COLOR = {
  VERIFIED: NEON.green,
  LEGACY_NO_ATTESTATION: NEON.blue,
  TAMPER_DETECTED: NEON.magenta,
  UNSEALED: NEON.textMuted,
} as const;

export const PrivacyCleanerView: React.FC<Props> = ({ onSelectModule }) => {
  const { user, sovereignId, receipts } = useSovereign();
  const [report, setReport] = useState<PrivacySecurityScanReport | null>(null);
  const [cleanupResult, setCleanupResult] = useState<CleanupExecutionResult | null>(null);
  const [includeCache, setIncludeCache] = useState(true);
  const [includeSensitiveKeys, setIncludeSensitiveKeys] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Ready to scan all 16 modules, SHA256ID bindings, and browser storage.');

  const runScan = useCallback(async () => {
    setScanning(true);
    try {
      const next = await runPrivacySecurityScan({
        sha256Id: sovereignId,
        receipts,
      });
      setReport(next);
      setStatusMsg(
        `Scan complete · Status: ${next.overallStatus} · ${next.attestationsVerified} attestation(s) verified · ${next.removableKeyCount} cleanable storage item(s)`,
      );
    } finally {
      setScanning(false);
    }
  }, [sovereignId, receipts]);

  useEffect(() => {
    void runScan();
  }, [runScan]);

  const handleClean = async () => {
    if (!sovereignId || cleaning) return;
    setCleaning(true);
    try {
      const res = await executeSafePrivacyClean({
        sha256Id: sovereignId,
        includeCacheBuckets: includeCache,
        includeSensitiveSessionKeys: includeSensitiveKeys,
      });
      setCleanupResult(res);
      if (user?.id) {
        await recordSecurityAudit(user.id, 'POLICY_ACTION_EXECUTED', {
          action: 'PRIVACY_CLEANER',
          removedLocalKeys: res.removedLocalKeys.length,
          removedSessionKeys: res.removedSessionKeys.length,
          deletedCacheBuckets: res.deletedCacheBuckets.length,
          protectedKeysSkipped: res.protectedKeysSkipped,
          receiptHash: res.receiptHash,
        });
      }
      setStatusMsg(
        `Safe clean complete · Removed ${res.removedLocalKeys.length + res.removedSessionKeys.length} key(s) & ${res.deletedCacheBuckets.length} cache bucket(s) · ${res.protectedKeysSkipped} protected enclave key(s) preserved.`,
      );
      await runScan();
    } finally {
      setCleaning(false);
    }
  };

  const handleExportPdf = async () => {
    if (!report) return;
    await downloadStructuredPdf(
      `agape-privacy-cleaner-scan-${new Date().toISOString().slice(0, 10)}.pdf`,
      'AGAPE SOVEREIGN — PRIVACY & SECURITY CLEANER CERTIFICATE',
      `SHA256ID: ${report.sha256Id || 'UNAVAILABLE'} · Scan Receipt: ${report.scanReceiptHash}`,
      [
        {
          heading: '1. Executive Integrity Summary',
          lines: [
            `Overall Status: ${report.overallStatus}`,
            `SHA256ID Valid (64-hex opaque digest): ${report.sha256IdValid ? 'YES' : 'NO'}`,
            `Modules Sealed: ${report.modulesSealed} / ${report.modulesAudited}`,
            `Attestations Verified: ${report.attestationsVerified}`,
            `Legacy Receipts (pre-attestation): ${report.attestationsLegacy}`,
            `Tamper Detected: ${report.attestationsTampered}`,
            `NUKED Exposures: ${report.nukedCount}`,
            `Stale Receipts (30+ days): ${report.staleCount}`,
            `Cleanable Storage Items: ${report.removableKeyCount}`,
            `CacheStorage Buckets: ${report.cacheBuckets.length}`,
          ],
        },
        {
          heading: '2. 16-Module Integrity & SHA256ID Verification',
          lines: report.moduleResults.map(
            (m) =>
              `${m.moduleName}: ${m.sealed ? `${m.classification} · Attestation: ${m.attestationStatus} · Receipt: ${m.latestSha256Id}` : 'UNSEALED'}`,
          ),
        },
        {
          heading: '3. Findings & Recommendations',
          lines: report.findings.map((f) => `[${f.severity}] (${f.scope}) ${f.title} — ${f.detail}`),
        },
      ],
    );
  };

  const statusColor =
    report?.overallStatus === 'CLEAN'
      ? NEON.green
      : report?.overallStatus === 'ATTENTION'
        ? NEON.orange
        : NEON.magenta;

  return (
    <div className="arena-scope" style={{ maxWidth: 1180, margin: '0 auto', paddingBottom: 88 }}>
      {/* Hero Banner */}
      <div style={{ padding: 1, borderRadius: 16, background: GRADIENT_BORDER, marginBottom: 18 }}>
        <div
          style={{
            background: NEON.bg,
            borderRadius: 15,
            padding: '18px 22px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ fontFamily: FONTS.mono, fontSize: '0.62rem', color: NEON.green, letterSpacing: '0.2em', marginBottom: 6 }}>
              ZERO-KNOWLEDGE HYGIENE · SHA256ID INTEGRITY AUDITOR
            </div>
            <h1
              style={{
                fontFamily: FONTS.orbitron,
                fontSize: 'clamp(1.25rem, 2.4vw, 1.65rem)',
                fontWeight: 900,
                color: NEON.blue,
                margin: '0 0 8px',
                textShadow: `0 0 16px ${NEON.blue}44`,
              }}
            >
              PRIVACY &amp; SECURITY CLEANER
            </h1>
            <p style={{ color: NEON.textMuted, fontSize: '0.84rem', lineHeight: 1.55, maxWidth: 740 }}>
              Verifies cryptographic attestations across all 16 identity vectors, audits browser storage key hygiene without
              ever reading secret values, and safely clears ephemeral caches while protecting your v3 device key, SHA256ID
              nonce, vault salt, and sealed receipts.
            </p>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
              {sovereignId && <Sha256Badge hash={sovereignId} label="ACTIVE SHA256ID" size="md" />}
              {report && <Sha256Badge hash={report.scanReceiptHash} label="SCAN RECEIPT" />}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
            <span
              style={{
                fontFamily: FONTS.orbitron,
                fontSize: '0.66rem',
                fontWeight: 800,
                color: statusColor,
                border: `1px solid ${statusColor}66`,
                background: `${statusColor}14`,
                borderRadius: 999,
                padding: '6px 14px',
              }}
            >
              {report ? `POSTURE: ${report.overallStatus}` : 'SCANNING…'}
            </span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => void runScan()} disabled={scanning} style={btnStyle(NEON.blue)}>
                <RefreshCw size={13} className={scanning ? 'animate-spin' : ''} />
                {scanning ? 'SCANNING…' : 'RE-SCAN ENCLAVE'}
              </button>
              <button type="button" onClick={() => void handleExportPdf()} disabled={!report} style={btnStyle(NEON.orange)}>
                <Download size={13} /> EXPORT CERTIFICATE PDF
              </button>
            </div>
            <div style={{ fontFamily: FONTS.mono, fontSize: '0.6rem', color: NEON.textMuted }}>{statusMsg}</div>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 18 }}>
        <Kpi label="ATTESTATIONS VERIFIED" value={`${report?.attestationsVerified ?? 0}/${report?.modulesSealed ?? 0}`} color={NEON.green} />
        <Kpi label="TAMPER ALERTS" value={String(report?.attestationsTampered ?? 0)} color={(report?.attestationsTampered ?? 0) > 0 ? NEON.magenta : NEON.green} />
        <Kpi label="CLEANABLE STORAGE ITEMS" value={String(report?.removableKeyCount ?? 0)} color={NEON.orange} />
        <Kpi label="CACHE BUCKETS" value={String(report?.cacheBuckets.length ?? 0)} color={NEON.blue} />
      </div>

      {/* Safe Cleanup Control Panel */}
      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18, marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: FONTS.orbitron, fontSize: '0.74rem', fontWeight: 800, color: NEON.text }}>
            <Sparkles size={15} color={NEON.green} />
            SAFE PRIVACY CLEANER (FAIL-CLOSED KEY PROTECTION)
          </div>
          <span style={{ fontFamily: FONTS.mono, fontSize: '0.58rem', color: NEON.green }}>
            <Lock size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            DEVICE KEY, SALTS &amp; RECEIPTS NEVER DELETED
          </span>
        </div>

        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.8rem', color: NEON.text, cursor: 'pointer' }}>
            <input type="checkbox" checked={includeCache} onChange={(e) => setIncludeCache(e.target.checked)} />
            Clear browser CacheStorage buckets ({report?.cacheBuckets.length ?? 0})
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.8rem', color: NEON.orange, cursor: 'pointer' }}>
            <input type="checkbox" checked={includeSensitiveKeys} onChange={(e) => setIncludeSensitiveKeys(e.target.checked)} />
            Also clear flagged session/sensitive key names (e.g. session LLM API key)
          </label>
        </div>

        <button type="button" onClick={() => void handleClean()} disabled={cleaning || !sovereignId} style={btnStyle(NEON.green)}>
          <Trash2 size={13} />
          {cleaning ? 'CLEANING…' : 'RUN SAFE PRIVACY CLEAN'}
        </button>

        {cleanupResult && (
          <div role="status" style={{ marginTop: 14, border: `1px solid ${NEON.green}55`, background: 'rgba(0,255,135,0.06)', borderRadius: 10, padding: 12, fontSize: '0.76rem', color: NEON.text }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <CheckCircle2 size={14} color={NEON.green} />
              <strong style={{ color: NEON.green, fontFamily: FONTS.orbitron, fontSize: '0.64rem' }}>CLEANUP SEALED</strong>
              <Sha256Badge hash={cleanupResult.receiptHash} label="CLEAN RECEIPT" />
            </div>
            <div style={{ marginTop: 5, fontFamily: FONTS.mono, fontSize: '0.6rem', color: NEON.textMuted }}>
              Removed {cleanupResult.removedLocalKeys.length} local key(s), {cleanupResult.removedSessionKeys.length} session key(s), {cleanupResult.deletedCacheBuckets.length} cache bucket(s) · Skipped {cleanupResult.protectedKeysSkipped} protected enclave key(s).
            </div>
          </div>
        )}
      </section>

      {/* Scanner Findings */}
      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: FONTS.orbitron, fontSize: '0.74rem', fontWeight: 800, color: NEON.text, marginBottom: 12 }}>
          <ShieldCheck size={15} color={NEON.blue} />
          SCANNER FINDINGS ({report?.findings.length ?? 0})
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(report?.findings ?? []).map((f) => {
            const c = SEVERITY_COLOR[f.severity];
            return (
              <div key={f.id} style={{ border: `1px solid ${c}44`, borderLeft: `3px solid ${c}`, borderRadius: 9, padding: '10px 13px', background: 'rgba(6,13,31,0.72)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: FONTS.mono, fontSize: '0.56rem', color: c, border: `1px solid ${c}55`, borderRadius: 999, padding: '1px 7px' }}>
                    {f.severity} · {f.scope}
                  </span>
                  <span style={{ fontFamily: FONTS.rajdhani, fontWeight: 700, fontSize: '0.88rem', color: NEON.text }}>{f.title}</span>
                </div>
                <div style={{ fontSize: '0.76rem', color: NEON.textMuted, marginTop: 4 }}>{f.detail}</div>
                {f.remediation && <div style={{ fontSize: '0.72rem', color: NEON.blue, marginTop: 3 }}>Next action: {f.remediation}</div>}
              </div>
            );
          })}
        </div>
      </section>

      {/* 16-Module Attestation Grid */}
      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: FONTS.orbitron, fontSize: '0.74rem', fontWeight: 800, color: NEON.text, marginBottom: 12 }}>
          <Lock size={15} color={NEON.magenta} />
          16-MODULE RECEIPT &amp; ATTESTATION INTEGRITY
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(245px, 1fr))', gap: 9 }}>
          {(report?.moduleResults ?? []).map((m, idx) => {
            const c = ATTESTATION_COLOR[m.attestationStatus];
            return (
              <div key={m.moduleId} style={{ border: `1px solid ${c}44`, borderRadius: 10, padding: 12, background: 'rgba(6,13,31,0.72)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <span style={{ fontFamily: FONTS.mono, fontSize: '0.56rem', color: NEON.textMuted }}>V-{String(idx + 1).padStart(2, '0')}</span>
                  <span style={{ fontFamily: FONTS.mono, fontSize: '0.54rem', color: c }}>{m.attestationStatus.replace(/_/g, ' ')}</span>
                </div>
                <div style={{ fontFamily: FONTS.rajdhani, fontWeight: 700, fontSize: '0.86rem', color: NEON.text }}>{m.moduleName}</div>
                <div style={{ fontFamily: FONTS.mono, fontSize: '0.56rem', color: NEON.textMuted, marginTop: 4 }}>
                  {m.sealed ? `${m.classification} · ${m.receiptCount} receipt(s)${m.isStale ? ` · STALE (${m.staleDays}d)` : ''}` : 'Not sealed yet'}
                </div>
                {onSelectModule && (
                  <button
                    type="button"
                    onClick={() => onSelectModule(m.moduleId)}
                    style={{ marginTop: 8, background: 'none', border: 'none', color: NEON.blue, cursor: 'pointer', padding: 0, fontFamily: FONTS.mono, fontSize: '0.56rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    OPEN AGENT <ExternalLink size={10} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Browser Storage Key Hygiene Table */}
      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: FONTS.orbitron, fontSize: '0.74rem', fontWeight: 800, color: NEON.text, marginBottom: 12 }}>
          <HardDrive size={15} color={NEON.orange} />
          BROWSER STORAGE KEY AUDIT ({report?.storageAudits.length ?? 0} KEYS · VALUES NEVER READ)
        </div>
        {(report?.storageAudits ?? []).length === 0 ? (
          <div style={{ fontSize: '0.78rem', color: NEON.textMuted }}>No browser storage keys detected.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${NEON.blue}33`, color: NEON.blue, fontFamily: FONTS.mono, fontSize: '0.58rem', textAlign: 'left' }}>
                  <th style={{ padding: '7px 8px' }}>AREA</th>
                  <th style={{ padding: '7px 8px' }}>KEY NAME</th>
                  <th style={{ padding: '7px 8px' }}>CATEGORY</th>
                  <th style={{ padding: '7px 8px' }}>SIZE</th>
                  <th style={{ padding: '7px 8px' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {(report?.storageAudits ?? []).map((item) => {
                  const catColor =
                    item.category === 'SENSITIVE_KEY_NAME'
                      ? NEON.magenta
                      : item.category === 'PROTECTED_ENCLAVE' || item.category === 'SHA256ID_NONCE'
                        ? NEON.green
                        : NEON.orange;
                  return (
                    <tr key={`${item.area}:${item.key}`} style={{ borderBottom: `1px solid ${NEON.blue}14` }}>
                      <td style={{ padding: '7px 8px', fontFamily: FONTS.mono, fontSize: '0.6rem', color: NEON.textMuted }}>{item.area}</td>
                      <td style={{ padding: '7px 8px', fontFamily: FONTS.mono, fontSize: '0.62rem', color: NEON.text, wordBreak: 'break-all' }}>{item.key}</td>
                      <td style={{ padding: '7px 8px', fontFamily: FONTS.mono, fontSize: '0.58rem', color: catColor }}>{item.category}</td>
                      <td style={{ padding: '7px 8px', fontFamily: FONTS.mono, fontSize: '0.6rem', color: NEON.textMuted }}>{item.sizeBytes} B</td>
                      <td style={{ padding: '7px 8px', fontSize: '0.7rem', color: item.removable ? NEON.orange : NEON.green }}>
                        {item.removable ? 'Cleanable' : 'Protected'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 6, color: NEON.textMuted, fontSize: '0.7rem' }}>
          <AlertTriangle size={12} color={NEON.orange} />
          Cleaner inspects key names and lengths only — raw values are never displayed, serialized, or uploaded.
        </div>
      </section>
    </div>
  );
};

function Kpi({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{ background: NEON.bgCard, border: `1px solid ${color}44`, borderRadius: 12, padding: 14 }}>
      <div style={{ fontFamily: FONTS.mono, fontSize: '0.58rem', color: NEON.textMuted }}>{label}</div>
      <div style={{ fontFamily: FONTS.orbitron, fontSize: '1.4rem', fontWeight: 900, color, marginTop: 6 }}>{value}</div>
    </div>
  );
}

const btnStyle = (color: string): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  border: `1px solid ${color}77`,
  background: `${color}14`,
  color,
  borderRadius: 8,
  padding: '8px 13px',
  cursor: 'pointer',
  fontFamily: FONTS.orbitron,
  fontSize: '0.62rem',
  fontWeight: 800,
  letterSpacing: '0.07em',
});
