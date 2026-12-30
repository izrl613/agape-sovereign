import React, { useEffect, useState } from 'react';
import { NEON } from '../theme';
import { MODULE_CONFIGS } from '../module-config';
import { ModuleReceipt } from '../services/moduleAgents';
import { CLASSIFICATION_META, classifyReceipt, type DiffClassification } from '../services/classification';
import { Sha256Badge } from './Sha256Badge';
import {
  FrontendSmartResolveSummary,
  isFrontendDailyScheduleDue,
  runFrontendSmartResolveScan,
} from '../services/smartResolveService';
import { Sparkles, X, Scale, Cpu, FileSignature, Radar, ShieldCheck } from 'lucide-react';
import { SovereignScoreRing } from './ui';
import { DsarTrackerModal } from './DsarTrackerModal';
import { useSovereign } from '../context/SovereignContext';
import { runAutomatedDsarSweep, type DsarTrackerSummary } from '../services/dsarTrackerService';
import { recordSecurityAudit } from '../services/securityOperationsService';

interface Props {
  receipts: ModuleReceipt[];
  sovereignId: string | null;
  onSelectModule: (moduleId: string) => void;
  onOpenDignity?: () => void;
  onOpenPipeline?: () => void;
  onOpenThreatRadar?: () => void;
  onOpenCleaner?: () => void;
  onOpenAlpha?: () => void;
}

const STATUS_COLOR: Record<string, string> = {
  MATCH_FOUND: NEON.magenta,
  VERIFIED: NEON.green,
  CHECKED_NO_MATCH: NEON.blue,
  LOCAL_CHECK_PASSED: NEON.green,
  LOCAL_CHECK_FAILED: NEON.magenta,
  ARTEFACT_GENERATED: NEON.blue,
  SELF_ATTESTED: NEON.orange,
  API_UNREACHABLE: NEON.orange,
};

/** Real posture only: counts derive exclusively from actual receipts. */
export const DashboardView: React.FC<Props> = ({
  receipts,
  sovereignId,
  onSelectModule,
  onOpenDignity,
  onOpenPipeline,
  onOpenThreatRadar,
  onOpenCleaner,
  onOpenAlpha,
}) => {
  const { user, sessionEntries } = useSovereign();
  const [smartResolveSummary, setSmartResolveSummary] = useState<FrontendSmartResolveSummary | null>(null);
  const [showDsarTracker, setShowDsarTracker] = useState(false);
  const [dsarSummary, setDsarSummary] = useState<DsarTrackerSummary | null>(null);

  useEffect(() => {
    if (!sovereignId || receipts.length === 0) return;
    if (isFrontendDailyScheduleDue()) {
      runFrontendSmartResolveScan(receipts, sovereignId).then((res) => {
        setSmartResolveSummary(res);
      });
    }
  }, [receipts, sovereignId]);

  useEffect(() => {
    if (!user?.id || !sovereignId) return;
    let active = true;
    const sweep = async () => {
      const res = await runAutomatedDsarSweep({
        uid: user.id,
        sovereignId,
        receipts,
        sessionEntries,
      });
      if (!active) return;
      setDsarSummary(res.summary);
      for (const log of res.newPenalLogs) {
        await recordSecurityAudit(user.id, 'DSAR_ESCALATED', {
          dispatchId: log.dispatchId,
          logId: log.logId,
          triggerMode: log.triggerMode,
          daysOverdue: log.daysOverdue,
          noticeSha256: log.noticeSha256,
          chainHash: log.chainHash,
        });
      }
    };
    void sweep();
    const timer = window.setInterval(() => void sweep(), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user?.id, sovereignId, receipts, sessionEntries]);

  const modules = Object.values(MODULE_CONFIGS);
  const latestByModule = new Map<string, ModuleReceipt>();
  for (const r of receipts) latestByModule.set(r.moduleId, r);
  const sealedCount = latestByModule.size;
  const sealedPct = Math.round((sealedCount / 16) * 100);
  const matches = receipts.filter((r) => r.verification.status === 'MATCH_FOUND').length;
  const verified = receipts.filter((r) => ['VERIFIED', 'CHECKED_NO_MATCH', 'LOCAL_CHECK_PASSED'].includes(r.verification.status)).length;
  const selfAttested = receipts.filter((r) => r.verification.status === 'SELF_ATTESTED').length;

  // NUKED / KNOXED / MONITORED posture — latest receipt per module only.
  const posture: Record<DiffClassification, number> = { NUKED: 0, KNOXED: 0, MONITORED: 0 };
  for (const r of latestByModule.values()) posture[classifyReceipt(r)] += 1;

  const kpis = [
    { label: 'VECTORS SEALED', value: `${sealedCount}/16`, sub: 'Agent-gated receipts', color: NEON.blue },
    { label: 'THIRD-PARTY / DEVICE VERIFIED', value: String(verified), sub: 'Real checks, named sources', color: NEON.green },
    { label: 'EXPOSURES CONFIRMED', value: String(matches), sub: 'MATCH_FOUND receipts', color: NEON.magenta },
    { label: 'SELF-ATTESTED (HONEST)', value: String(selfAttested), sub: 'No free API exists — stated', color: NEON.orange },
  ];

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', paddingBottom: 80 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 22 }}>
        <div>
          <div style={{ fontFamily: "'Share Tech Mono', monospace", fontSize: '0.6rem', color: NEON.orange, letterSpacing: '0.2em', marginBottom: 6 }}>
            DIGITAL IDENTITY FEDERATED FOOTPRINT
          </div>
          <h1 style={{ margin: 0, fontFamily: "'Orbitron', sans-serif", fontSize: '1.6rem', fontWeight: 900, color: NEON.blue, textShadow: `0 0 16px ${NEON.blue}55` }}>
            DIFF COMMAND CENTER
          </h1>
          <p style={{ color: NEON.textMuted, fontSize: '0.85rem', marginTop: 6, maxWidth: 620 }}>
            16 identity vectors, each gated by a Module Agent: validate → SHA-256 → AES-256-GCM →
            third-party verify where a free API honestly exists → sealed receipt. No simulated data — ever.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12, alignItems: 'center' }}>
            {sovereignId && <Sha256Badge hash={sovereignId} label="YOUR SOVEREIGN SHA-256 ID" size="md" />}
            {onOpenDignity && (
              <button
                type="button"
                onClick={onOpenDignity}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9,
                  border: `1px solid ${NEON.orange}66`, background: 'rgba(255,122,24,0.1)', color: NEON.orange,
                  fontFamily: "'Orbitron', monospace", fontSize: '0.65rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                <Scale size={13} /> HDI RECTIFICATION
              </button>
            )}
            {onOpenPipeline && (
              <button
                type="button"
                onClick={onOpenPipeline}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9,
                  border: `1px solid ${NEON.blue}66`, background: 'rgba(0,212,255,0.1)', color: NEON.blue,
                  fontFamily: "'Orbitron', monospace", fontSize: '0.65rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                <Cpu size={13} /> 9-AGENT PIPELINE
              </button>
            )}
            {onOpenThreatRadar && (
              <button
                type="button"
                onClick={onOpenThreatRadar}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9,
                  border: `1px solid ${NEON.magenta}66`, background: 'rgba(255,46,159,0.1)', color: NEON.magenta,
                  fontFamily: "'Orbitron', monospace", fontSize: '0.65rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                <Radar size={13} /> THREAT RADAR
              </button>
            )}
            {onOpenCleaner && (
              <button
                type="button"
                onClick={onOpenCleaner}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9,
                  border: `1px solid ${NEON.green}66`, background: 'rgba(0,255,135,0.08)', color: NEON.green,
                  fontFamily: "'Orbitron', monospace", fontSize: '0.65rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                <ShieldCheck size={13} /> PRIVACY CLEANER
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDsarTracker(true)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9,
                border: `1px solid ${(dsarSummary?.lapsedOrEscalated ?? 0) > 0 ? NEON.magenta : NEON.green}66`,
                background: (dsarSummary?.lapsedOrEscalated ?? 0) > 0 ? 'rgba(255,46,159,0.12)' : 'rgba(0,255,135,0.08)',
                color: (dsarSummary?.lapsedOrEscalated ?? 0) > 0 ? NEON.magenta : NEON.green,
                fontFamily: "'Orbitron', monospace", fontSize: '0.65rem', fontWeight: 700, cursor: 'pointer',
              }}
            >
              <FileSignature size={13} /> DSAR / ART. 17
              {dsarSummary && dsarSummary.lapsedOrEscalated > 0 && (
                <span style={{
                  marginLeft: 4, padding: '1px 6px', borderRadius: 999,
                  background: 'rgba(255,46,159,0.22)', border: `1px solid ${NEON.magenta}`,
                  color: NEON.magenta, fontSize: '0.55rem',
                }}>
                  {dsarSummary.lapsedOrEscalated} LAPSED
                </span>
              )}
              {dsarSummary && dsarSummary.lapsedOrEscalated === 0 && dsarSummary.dueSoon > 0 && (
                <span style={{
                  marginLeft: 4, padding: '1px 6px', borderRadius: 999,
                  background: 'rgba(255,122,24,0.2)', border: `1px solid ${NEON.orange}`,
                  color: NEON.orange, fontSize: '0.55rem',
                }}>
                  {dsarSummary.dueSoon} DUE SOON
                </span>
              )}
              {dsarSummary && dsarSummary.lapsedOrEscalated === 0 && dsarSummary.dueSoon === 0 && dsarSummary.total > 0 && (
                <span style={{
                  marginLeft: 4, padding: '1px 6px', borderRadius: 999,
                  background: 'rgba(0,255,135,0.16)', border: `1px solid ${NEON.green}88`,
                  color: NEON.green, fontSize: '0.55rem',
                }}>
                  {dsarSummary.total} TRACKED
                </span>
              )}
            </button>
            {onOpenAlpha && (
              <button
                type="button"
                onClick={onOpenAlpha}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 9,
                  border: `1px solid ${NEON.magenta}66`, background: 'rgba(255,46,159,0.1)', color: NEON.magenta,
                  fontFamily: "'Orbitron', monospace", fontSize: '0.65rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                <Sparkles size={13} /> ALPHA SANDBOX (/alpha)
              </button>
            )}
          </div>
        </div>
        <div className="arena-scope">
          <SovereignScoreRing score={sealedPct} label="SEALED" />
        </div>
      </div>

      {smartResolveSummary && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(0,212,255,0.1) 0%, rgba(6,12,26,0.95) 100%)',
          border: '1px solid rgba(0,212,255,0.3)',
          borderRadius: 12,
          padding: '14px 18px',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          boxShadow: '0 0 16px rgba(0,212,255,0.15)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 8, background: 'rgba(0,212,255,0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: NEON.blue
            }}>
              <Sparkles size={18} />
            </div>
            <div>
              <div style={{ fontFamily: "'Orbitron', sans-serif", fontSize: '0.72rem', fontWeight: 800, color: NEON.blue, letterSpacing: '0.08em' }}>
                SMART-RESOLVE DAILY SCAN SUMMARY
              </div>
              <div style={{ fontSize: '0.78rem', color: NEON.text, marginTop: 2 }}>
                Evaluated {smartResolveSummary.totalReceiptsScanned} sealed receipts. {smartResolveSummary.actionTaken}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSmartResolveSummary(null)}
            style={{ background: 'transparent', border: 'none', color: NEON.textMuted, cursor: 'pointer', padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 26 }}>
        {kpis.map((k) => (
          <div key={k.label} style={{ background: NEON.bgCard, border: '1px solid rgba(0,212,255,0.15)', borderRadius: 12, padding: 16 }}>
            <div style={{ fontFamily: "'Share Tech Mono', monospace", fontSize: '0.56rem', color: NEON.textMuted, letterSpacing: '0.1em', marginBottom: 6 }}>{k.label}</div>
            <div style={{ fontFamily: "'Orbitron', monospace", fontSize: '1.7rem', fontWeight: 900, color: k.color, textShadow: `0 0 12px ${k.color}66` }}>{k.value}</div>
            <div style={{ fontSize: '0.7rem', color: NEON.textMuted, marginTop: 4 }}>{k.sub}</div>
          </div>
        ))}
      </div>

      {sealedCount === 0 && (
        <div style={{ border: `1px dashed ${NEON.blue}66`, borderRadius: 12, padding: '16px 18px', marginBottom: 22, color: NEON.text, fontSize: '0.85rem' }}>
          <strong style={{ color: NEON.blue }}>Nothing sealed yet — and nothing faked.</strong>{' '}
          Start with <button type="button" onClick={() => onSelectModule('communication')} style={{ background: 'none', border: 'none', color: NEON.green, cursor: 'pointer', fontWeight: 700, padding: 0 }}>Communication</button> for a
          real breach check (XposedOrNot + Have I Been Pwned k-anonymity), then work through the vectors.
          Every completed module lights up its SHA-256 ID here.
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
        {(Object.keys(CLASSIFICATION_META) as DiffClassification[]).map((c) => {
          const meta = CLASSIFICATION_META[c];
          return (
            <div key={c} title={meta.description} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderRadius: 12,
              border: `1px solid ${meta.color}55`, background: `${meta.color}0d`,
            }}>
              <span style={{ fontFamily: "'Orbitron', monospace", fontSize: '0.62rem', fontWeight: 900, letterSpacing: '0.12em', color: meta.color, textShadow: `0 0 10px ${meta.color}66` }}>
                {c}
              </span>
              <span style={{ fontFamily: "'Orbitron', monospace", fontSize: '1.3rem', fontWeight: 900, color: NEON.text }}>{posture[c]}</span>
              <span style={{ fontSize: '0.62rem', color: NEON.textMuted, maxWidth: 190 }}>{meta.description}</span>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12 }}>
        {modules.map((m, i) => {
          const receipt = latestByModule.get(m.id);
          const color = receipt ? STATUS_COLOR[receipt.verification.status] : 'rgba(255,255,255,0.25)';
          const cls = receipt ? classifyReceipt(receipt) : null;
          const clsColor = cls ? CLASSIFICATION_META[cls].color : null;
          return (
            <button
              key={m.id} type="button" onClick={() => onSelectModule(m.id)}
              style={{
                textAlign: 'left', background: NEON.bgCard, border: `1px solid ${receipt ? color + '55' : 'rgba(0,212,255,0.14)'}`,
                borderRadius: 12, padding: 15, cursor: 'pointer', color: NEON.text,
                boxShadow: receipt ? `0 0 14px ${color}22` : 'none',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontFamily: "'Share Tech Mono', monospace", fontSize: '0.6rem', color: NEON.textMuted }}>
                  VECTOR {String(i + 1).padStart(2, '0')}
                </span>
                <span style={{ display: 'inline-flex', gap: 5 }}>
                  {cls && clsColor && (
                    <span className={cls === 'NUKED' ? 'nuked-item' : cls === 'KNOXED' ? 'knoxed-item' : undefined} style={{
                      fontFamily: "'Orbitron', monospace", fontSize: '0.55rem', fontWeight: 900, color: clsColor,
                      border: `1px solid ${clsColor}88`, borderRadius: 999, padding: '2px 8px', letterSpacing: '0.06em',
                    }}>
                      {cls}
                    </span>
                  )}
                  <span style={{
                    fontFamily: "'Orbitron', monospace", fontSize: '0.55rem', fontWeight: 700, color,
                    border: `1px solid ${color}66`, borderRadius: 999, padding: '2px 8px',
                  }}>
                    {receipt ? receipt.verification.status.replace(/_/g, ' ') : 'NOT SEALED'}
                  </span>
                </span>
              </div>
              <div style={{ fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: '0.92rem', marginBottom: 5 }}>{m.name}</div>
              <div style={{ fontSize: '0.72rem', color: NEON.textMuted, lineHeight: 1.45, minHeight: 32 }}>{m.thematicHook}</div>
              {receipt && (
                <div style={{ marginTop: 10 }}>
                  <Sha256Badge hash={receipt.sha256Id} label="SHA-256" />
                  <div style={{ fontSize: '0.62rem', color: NEON.textMuted, marginTop: 7, fontFamily: "'Share Tech Mono', monospace" }}>
                    {receipt.verification.source} · {receipt.sealedAt.slice(0, 10)} · {receipt.storage}
                  </div>
                </div>
              )}
            </button>
          );
        })}
      </div>
      <DsarTrackerModal
        open={showDsarTracker}
        onClose={() => setShowDsarTracker(false)}
        onStateChange={setDsarSummary}
      />
    </div>
  );
};
