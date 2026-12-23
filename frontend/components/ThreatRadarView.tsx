import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Download,
  ExternalLink,
  Flame,
  Lock,
  Radio,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  Zap,
} from 'lucide-react';
import { FONTS, GRADIENT_BORDER, NEON } from '../theme';
import { useSovereign } from '../context/SovereignContext';
import { Sha256Badge } from './Sha256Badge';
import { downloadTextArtifact } from '../services/localVaultService';
import { recordSecurityAudit } from '../services/securityOperationsService';
import {
  ATTACK_SURFACES,
  aggregateLiveThreatFeeds,
  correlateThreatsWithVectors,
  executeCountermeasure,
  loadCountermeasureLog,
  saveCountermeasureLog,
  type AttackSurface,
  type CountermeasureExecutionReceipt,
  type CountermeasureMode,
  type CountermeasureSuggestion,
  type FeedSourceStatus,
  type ThreatIntelItem,
  type ThreatRadarSnapshot,
  type ThreatSeverity,
  type VectorCorrelation,
} from '../services/threatRadarService';

interface Props {
  onSelectModule?: (moduleId: string) => void;
}

type SignalFilter = 'ALL' | 'ZERO_DAY' | 'LIVE_ONLY' | 'CRITICAL_HIGH';
type HeatmapMode = 'MATRIX' | 'TILES';

const POLL_INTERVAL_SEC = 60;

const SEVERITY_COLOR: Record<ThreatSeverity, string> = {
  CRITICAL: NEON.magenta,
  HIGH: NEON.orange,
  MEDIUM: NEON.blue,
  LOW: NEON.green,
};

const FEED_STATUS_COLOR: Record<FeedSourceStatus['status'], string> = {
  LIVE: NEON.green,
  BASELINE: NEON.blue,
  DEGRADED: NEON.orange,
  UNREACHABLE: NEON.magenta,
};

function heatColor(score: number): string {
  if (score >= 75) return NEON.magenta;
  if (score >= 45) return NEON.orange;
  if (score >= 20) return NEON.blue;
  return NEON.green;
}

function postureColor(posture: VectorCorrelation['posture']): string {
  switch (posture) {
    case 'NUKED':
      return NEON.magenta;
    case 'UNSEALED':
      return NEON.orange;
    case 'MONITORED':
      return NEON.blue;
    case 'KNOXED':
      return NEON.green;
  }
}

export const ThreatRadarView: React.FC<Props> = ({ onSelectModule }) => {
  const { user, sovereignId, receipts } = useSovereign();

  const [snapshot, setSnapshot] = useState<ThreatRadarSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [pollCountdown, setPollCountdown] = useState(POLL_INTERVAL_SEC);
  const [statusBanner, setStatusBanner] = useState('Initializing darknet intelligence feeds…');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>('MATRIX');
  const [selectedVectorId, setSelectedVectorId] = useState<string | null>(null);

  const [signalFilter, setSignalFilter] = useState<SignalFilter>('ALL');
  const [surfaceFilter, setSurfaceFilter] = useState<AttackSurface | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [executingId, setExecutingId] = useState<string | null>(null);
  const [latestReceipt, setLatestReceipt] = useState<CountermeasureExecutionReceipt | null>(null);
  const [countermeasureLog, setCountermeasureLog] = useState<CountermeasureExecutionReceipt[]>([]);

  useEffect(() => {
    if (!user?.id) {
      setCountermeasureLog([]);
      return;
    }
    setCountermeasureLog(loadCountermeasureLog(user.id));
  }, [user?.id]);

  const refreshFeeds = useCallback(async () => {
    setBusy(true);
    setErrorBanner(null);
    try {
      const next = await aggregateLiveThreatFeeds();
      setSnapshot(next);
      setPollCountdown(POLL_INTERVAL_SEC);
      const liveCount = next.feeds.filter((f) => f.status === 'LIVE').length;
      setStatusBanner(
        `${liveCount}/${next.totalFeedsQueried} live feeds active + stealer baseline · ${next.rateLimitRemaining}/${next.rpmCap} RPM polls remaining`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to poll live threat feeds.';
      setErrorBanner(msg);
      setStatusBanner('Feed poll interrupted · rate guard or network timeout active');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refreshFeeds();
    const pollTimer = window.setInterval(() => {
      void refreshFeeds();
    }, POLL_INTERVAL_SEC * 1000);
    const tickTimer = window.setInterval(() => {
      setPollCountdown((prev) => (prev > 0 ? prev - 1 : POLL_INTERVAL_SEC));
    }, 1000);

    return () => {
      window.clearInterval(pollTimer);
      window.clearInterval(tickTimer);
    };
  }, [refreshFeeds]);

  const threats = snapshot?.threats ?? [];

  const correlations = useMemo(
    () => correlateThreatsWithVectors(threats, receipts),
    [threats, receipts],
  );

  // Auto-select the highest-intensity vector until the user picks one manually
  useEffect(() => {
    if (correlations.length === 0) return;
    if (selectedVectorId && correlations.some((c) => c.vectorId === selectedVectorId)) return;
    const hottest = [...correlations].sort((a, b) => b.heatmapIntensity - a.heatmapIntensity)[0];
    if (hottest) setSelectedVectorId(hottest.vectorId);
  }, [correlations, selectedVectorId]);

  const selectedVector = useMemo(
    () => correlations.find((c) => c.vectorId === selectedVectorId) ?? correlations[0] ?? null,
    [correlations, selectedVectorId],
  );

  const metrics = useMemo(() => {
    const zeroDayCount = threats.filter((t) => t.isZeroDay || t.kind === 'ZERO_DAY_STEALER').length;
    const sealedVectors = new Set(receipts.map((r) => r.moduleId)).size;
    const criticalHeat = correlations.filter((c) => c.heatmapIntensity >= 75).length;
    const nukedVectors = correlations.filter((c) => c.posture === 'NUKED').length;
    return {
      zeroDayCount,
      sealedVectors,
      criticalHeat,
      nukedVectors,
    };
  }, [threats, receipts, correlations]);

  const filteredSignals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threats
      .filter((t) => {
        if (signalFilter === 'ZERO_DAY' && !t.isZeroDay && t.kind !== 'ZERO_DAY_STEALER') return false;
        if (signalFilter === 'LIVE_ONLY' && t.sourceKind !== 'LIVE_FEED') return false;
        if (signalFilter === 'CRITICAL_HIGH' && t.severity !== 'CRITICAL' && t.severity !== 'HIGH') return false;
        if (surfaceFilter !== 'ALL' && !t.targetedSurfaces.includes(surfaceFilter)) return false;
        if (q) {
          const hay = `${t.title} ${t.family} ${t.sourceName} ${t.summary} ${t.indicators.join(' ')} ${t.targetedModules.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 24);
  }, [threats, signalFilter, surfaceFilter, searchQuery]);

  // Quick lookup of highest-heat correlated vector for each threat signal
  const topVectorForThreat = useCallback(
    (threat: ThreatIntelItem): VectorCorrelation | undefined => {
      const candidates = correlations.filter((c) =>
        c.matchedThreats.some((m) => m.threat.id === threat.id),
      );
      candidates.sort((a, b) => b.heatmapIntensity - a.heatmapIntensity);
      return candidates[0];
    },
    [correlations],
  );

  const handleExecuteCountermeasure = async (
    suggestion: CountermeasureSuggestion,
    overrideMode?: CountermeasureMode,
  ) => {
    if (!user?.id || executingId) return;
    const chosen: CountermeasureSuggestion =
      overrideMode && suggestion.mode !== overrideMode
        ? {
            ...suggestion,
            mode: overrideMode,
            actionCode:
              overrideMode === 'NUKE'
                ? suggestion.vectorId === 'privacy_reclaim' || suggestion.vectorId === 'location'
                  ? 'DATA_BROKER_DELETE'
                  : 'CREDENTIAL_ROTATE'
                : 'ENCLAVE_AES256_SEAL',
            automatedCapability:
              overrideMode === 'NUKE' &&
              (suggestion.vectorId === 'privacy_reclaim' || suggestion.vectorId === 'location')
                ? 'GENERATE_ERASURE_ARTEFACT'
                : suggestion.automatedCapability,
          }
        : suggestion;

    setExecutingId(`${chosen.id}:${chosen.mode}`);
    setErrorBanner(null);
    try {
      const receipt = await executeCountermeasure(chosen, sovereignId, user.id);
      const nextLog = [receipt, ...countermeasureLog.filter((item) => item.id !== receipt.id)].slice(0, 50);
      saveCountermeasureLog(user.id, nextLog);
      setCountermeasureLog(nextLog);
      setLatestReceipt(receipt);

      const audit = await recordSecurityAudit(user.id, 'POLICY_ACTION_EXECUTED', {
        action: chosen.mode,
        actionCode: chosen.actionCode,
        vectorId: chosen.vectorId,
        receiptId: receipt.sha256Receipt,
      });

      setStatusBanner(
        `${chosen.mode} countermeasure (${chosen.actionCode}) sealed · SHA-256 ${receipt.sha256Receipt.slice(0, 14)}… (${audit.firestorePersisted ? 'FIRESTORE+LOCAL' : 'LOCAL ONLY'})`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Countermeasure execution failed.');
    } finally {
      setExecutingId(null);
    }
  };

  const liveCount = snapshot?.liveFeedCount ?? 0;
  const totalQueried = snapshot?.totalFeedsQueried ?? 5;
  const feedBadgeText = !snapshot
    ? 'SYNCING FEEDS…'
    : liveCount > 0
      ? `LIVE (${liveCount}/${totalQueried} FEEDS)`
      : 'BASELINE CORPUS ONLY';
  const feedBadgeColor = liveCount > 0 ? NEON.green : NEON.orange;

  return (
    <div className="arena-scope threat-radar-root" style={{ maxWidth: 1240, margin: '0 auto', paddingBottom: 88 }}>
      {/* Header & Live Feed Controls */}
      <div
        style={{
          padding: 1,
          borderRadius: 16,
          background: GRADIENT_BORDER,
          marginBottom: 18,
        }}
      >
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
            <div
              style={{
                color: NEON.magenta,
                fontFamily: FONTS.mono,
                fontSize: '0.62rem',
                letterSpacing: '0.2em',
                marginBottom: 6,
              }}
            >
              THREAT INTELLIGENCE · ZERO-KNOWLEDGE CORRELATION ENGINE
            </div>
            <h1
              style={{
                color: NEON.blue,
                fontFamily: FONTS.orbitron,
                fontSize: 'clamp(1.3rem, 2.5vw, 1.7rem)',
                fontWeight: 900,
                letterSpacing: '0.06em',
                margin: '0 0 8px',
                textShadow: `0 0 18px ${NEON.blue}55`,
              }}
            >
              REAL-TIME THREAT RADAR
            </h1>
            <p style={{ color: NEON.textMuted, fontSize: '0.84rem', lineHeight: 1.55, maxWidth: 760 }}>
              Aggregates public darknet leak trackers, zero-day CVE advisories, C2 blocklists, and infostealer log signatures
              on-device, correlating them against your 16 sealed identity vectors without transmitting plaintext PII.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  border: `1px solid ${feedBadgeColor}66`,
                  background: `${feedBadgeColor}12`,
                  color: feedBadgeColor,
                  borderRadius: 999,
                  padding: '6px 12px',
                  fontFamily: FONTS.mono,
                  fontSize: '0.62rem',
                  letterSpacing: '0.08em',
                }}
              >
                {liveCount > 0 ? <Radio size={13} /> : <WifiOff size={13} />}
                {feedBadgeText}
              </span>

              <span
                style={{
                  border: `1px solid ${NEON.blue}44`,
                  background: `${NEON.blue}0D`,
                  color: NEON.blue,
                  borderRadius: 999,
                  padding: '6px 12px',
                  fontFamily: FONTS.mono,
                  fontSize: '0.62rem',
                }}
              >
                AUTO-POLL {pollCountdown}s · {snapshot?.rateLimitRemaining ?? 15}/{snapshot?.rpmCap ?? 15} RPM
              </span>

              <button
                type="button"
                onClick={() => void refreshFeeds()}
                disabled={busy}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: `1px solid ${NEON.blue}88`,
                  background: `${NEON.blue}18`,
                  color: NEON.text,
                  borderRadius: 8,
                  padding: '7px 14px',
                  cursor: busy ? 'wait' : 'pointer',
                  fontFamily: FONTS.orbitron,
                  fontSize: '0.64rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                }}
              >
                <RefreshCw size={13} className={busy ? 'animate-spin' : ''} />
                {busy ? 'POLLING…' : 'POLL FEEDS NOW'}
              </button>
            </div>

            <div style={{ fontFamily: FONTS.mono, fontSize: '0.6rem', color: NEON.textMuted }}>
              {statusBanner}
            </div>
          </div>
        </div>
      </div>

      {errorBanner && (
        <div
          role="alert"
          style={{
            marginBottom: 16,
            padding: '11px 15px',
            borderRadius: 10,
            border: `1px solid ${NEON.magenta}77`,
            background: 'rgba(255,46,159,0.1)',
            color: NEON.text,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontFamily: FONTS.mono,
            fontSize: '0.72rem',
          }}
        >
          <AlertTriangle size={15} color={NEON.magenta} />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        <KpiCard
          label="INTELLIGENCE SIGNALS"
          value={String(threats.length)}
          sub={`${metrics.zeroDayCount} zero-day / stealer log signatures`}
          color={NEON.magenta}
        />
        <KpiCard
          label="ACTIVE SEALED VECTORS"
          value={`${metrics.sealedVectors} / 16`}
          sub={`${metrics.nukedVectors} confirmed NUKED exposure(s)`}
          color={NEON.blue}
        />
        <KpiCard
          label="CRITICAL HEAT CELLS"
          value={String(metrics.criticalHeat)}
          sub="Vectors at ≥ 75 vulnerability intensity"
          color={NEON.orange}
        />
        <KpiCard
          label="SEALED COUNTERMEASURES"
          value={String(countermeasureLog.length)}
          sub="On-device SHA-256 NUKE / KNOX receipts"
          color={NEON.green}
        />
      </div>

      {/* Live Darknet Feed Provenance Strip */}
      <section
        className="neon-border"
        style={{
          background: NEON.bgCard,
          borderRadius: 14,
          padding: '14px 18px',
          marginBottom: 18,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: FONTS.orbitron, fontSize: '0.7rem', fontWeight: 800, color: NEON.text }}>
            <Radio size={14} color={NEON.blue} />
            DARKNET &amp; STEALER INTELLIGENCE SOURCES (HONEST PROVENANCE)
          </div>
          <span style={{ fontFamily: FONTS.mono, fontSize: '0.58rem', color: NEON.textMuted }}>
            {snapshot ? `Last synced ${new Date(snapshot.fetchedAt).toLocaleTimeString()}` : 'Syncing…'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 8 }}>
          {(snapshot?.feeds ?? []).map((feed) => {
            const c = FEED_STATUS_COLOR[feed.status];
            return (
              <div
                key={feed.id}
                title={`${feed.endpoint}\n${feed.detail}`}
                style={{
                  border: `1px solid ${c}44`,
                  background: `${c}0B`,
                  borderRadius: 10,
                  padding: '9px 11px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontFamily: FONTS.rajdhani, fontWeight: 700, fontSize: '0.78rem', color: NEON.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {feed.name}
                  </span>
                  <span
                    style={{
                      fontFamily: FONTS.mono,
                      fontSize: '0.54rem',
                      color: c,
                      border: `1px solid ${c}55`,
                      borderRadius: 999,
                      padding: '1px 7px',
                      flexShrink: 0,
                    }}
                  >
                    {feed.status}
                  </span>
                </div>
                <div style={{ fontFamily: FONTS.mono, fontSize: '0.56rem', color: NEON.textMuted }}>
                  {feed.itemCount} signal{feed.itemCount === 1 ? '' : 's'} · {feed.latencyMs}ms · {feed.category}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Polar Radar Scope + Animated Vulnerability Heatmap */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(290px, 0.85fr) minmax(360px, 1.45fr)',
          gap: 16,
          marginBottom: 18,
          alignItems: 'stretch',
        }}
        className="radar-heatmap-grid"
      >
        {/* Left: Animated Polar Threat Radar Scope */}
        <section
          className="neon-border"
          style={{
            background: NEON.bgCard,
            borderRadius: 14,
            padding: 18,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: FONTS.orbitron, fontSize: '0.72rem', fontWeight: 800, color: NEON.blue }}>
              <Crosshair size={15} color={NEON.magenta} />
              POLAR VECTOR RADAR
            </div>
            <span style={{ fontFamily: FONTS.mono, fontSize: '0.58rem', color: NEON.textMuted }}>
              CLICK NODE TO INSPECT
            </span>
          </div>

          <PolarRadarScope
            correlations={correlations}
            selectedVectorId={selectedVector?.vectorId ?? null}
            onSelectVector={setSelectedVectorId}
          />

          <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap', marginTop: 10, fontFamily: FONTS.mono, fontSize: '0.58rem', color: NEON.textMuted }}>
            <span style={{ color: NEON.magenta }}>● CRITICAL (≥75)</span>
            <span style={{ color: NEON.orange }}>● ELEVATED (45-74)</span>
            <span style={{ color: NEON.blue }}>● GUARDED (&lt;45)</span>
            <span style={{ color: NEON.green }}>● KNOXED</span>
          </div>
        </section>

        {/* Right: Animated 16x6 Vulnerability Heatmap / Vector Tiles */}
        <section
          className="neon-border"
          style={{
            background: NEON.bgCard,
            borderRadius: 14,
            padding: 18,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: FONTS.orbitron, fontSize: '0.72rem', fontWeight: 800, color: NEON.text }}>
              <Flame size={15} color={NEON.orange} />
              ANIMATED VULNERABILITY HEATMAP · 16 VECTORS × 6 SURFACES
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {(['MATRIX', 'TILES'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setHeatmapMode(mode)}
                  style={{
                    border: `1px solid ${heatmapMode === mode ? NEON.blue : `${NEON.blue}33`}`,
                    background: heatmapMode === mode ? `${NEON.blue}1C` : 'transparent',
                    color: heatmapMode === mode ? NEON.blue : NEON.textMuted,
                    borderRadius: 7,
                    padding: '4px 10px',
                    cursor: 'pointer',
                    fontFamily: FONTS.mono,
                    fontSize: '0.58rem',
                  }}
                >
                  {mode === 'MATRIX' ? '16×6 HEATMAP' : 'VECTOR TILES'}
                </button>
              ))}
            </div>
          </div>

          {heatmapMode === 'MATRIX' ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '4px 4px', fontSize: '0.68rem' }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left', fontFamily: FONTS.mono, fontSize: '0.56rem', color: NEON.textMuted, padding: '4px 6px' }}>
                      IDENTITY VECTOR
                    </th>
                    {ATTACK_SURFACES.map((surf) => (
                      <th
                        key={surf.id}
                        title={surf.label}
                        style={{ textAlign: 'center', fontFamily: FONTS.mono, fontSize: '0.54rem', color: NEON.blue, padding: '4px 4px', whiteSpace: 'nowrap' }}
                      >
                        {surf.shortLabel}
                      </th>
                    ))}
                    <th style={{ textAlign: 'right', fontFamily: FONTS.mono, fontSize: '0.54rem', color: NEON.orange, padding: '4px 6px' }}>
                      HEAT
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {correlations.map((vec, rowIdx) => {
                    const isSelected = selectedVector?.vectorId === vec.vectorId;
                    const pColor = postureColor(vec.posture);
                    const totalColor = heatColor(vec.heatmapIntensity);
                    return (
                      <tr
                        key={vec.vectorId}
                        onClick={() => setSelectedVectorId(vec.vectorId)}
                        style={{
                          cursor: 'pointer',
                          background: isSelected ? 'rgba(0,212,255,0.1)' : 'transparent',
                        }}
                      >
                        <td
                          style={{
                            padding: '5px 8px',
                            borderRadius: 6,
                            borderLeft: `3px solid ${isSelected ? NEON.blue : pColor}`,
                            fontFamily: FONTS.rajdhani,
                            fontWeight: 700,
                            color: NEON.text,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span style={{ fontFamily: FONTS.mono, fontSize: '0.56rem', color: NEON.textMuted, marginRight: 6 }}>
                            V-{String(vec.vectorIndex).padStart(2, '0')}
                          </span>
                          {vec.vectorName}
                        </td>

                        {ATTACK_SURFACES.map((surf, colIdx) => {
                          const score = vec.surfaceScores[surf.id] ?? 0;
                          const cellColor = heatColor(score);
                          const alphaHex = Math.max(12, Math.min(72, Math.round(score * 0.72)))
                            .toString(16)
                            .padStart(2, '0');
                          return (
                            <td key={surf.id} style={{ padding: 0 }}>
                              <div
                                className={score >= 70 ? 'heatmap-cell-hot' : 'heatmap-cell-live'}
                                title={`${vec.vectorName} · ${surf.label}: ${score}/100`}
                                style={{
                                  height: 24,
                                  borderRadius: 5,
                                  border: `1px solid ${cellColor}44`,
                                  background: `${cellColor}${alphaHex}`,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontFamily: FONTS.mono,
                                  fontSize: '0.56rem',
                                  color: score >= 50 ? NEON.text : NEON.textMuted,
                                  animationDelay: `${(rowIdx * 45 + colIdx * 65) % 1400}ms`,
                                }}
                              >
                                {score}
                              </div>
                            </td>
                          );
                        })}

                        <td style={{ textAlign: 'right', padding: '4px 6px' }}>
                          <span
                            style={{
                              fontFamily: FONTS.orbitron,
                              fontSize: '0.62rem',
                              fontWeight: 800,
                              color: totalColor,
                            }}
                          >
                            {vec.heatmapIntensity}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
              {correlations.map((vec, idx) => {
                const risk = vec.heatmapIntensity;
                const color = heatColor(risk);
                const isSelected = selectedVector?.vectorId === vec.vectorId;
                return (
                  <button
                    key={vec.vectorId}
                    type="button"
                    onClick={() => setSelectedVectorId(vec.vectorId)}
                    className={risk >= 75 ? 'heatmap-cell-hot' : 'heatmap-cell-live'}
                    style={{
                      textAlign: 'left',
                      border: `1px solid ${isSelected ? NEON.blue : `${color}55`}`,
                      borderRadius: 9,
                      padding: 11,
                      background: `${color}${Math.max(8, Math.round(risk / 5)).toString(16).padStart(2, '0')}`,
                      cursor: 'pointer',
                      animationDelay: `${idx * 80}ms`,
                      boxShadow: isSelected ? `0 0 18px ${NEON.blue}33` : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 5 }}>
                      <span style={{ color: NEON.text, fontSize: '0.75rem', fontWeight: 800 }}>
                        {vec.vectorName}
                      </span>
                      <span style={{ color, fontFamily: FONTS.orbitron, fontSize: '0.62rem', fontWeight: 800 }}>
                        {risk}
                      </span>
                    </div>
                    <div style={{ marginTop: 6, color: NEON.textMuted, fontFamily: FONTS.mono, fontSize: '0.57rem' }}>
                      {vec.posture} · {vec.matchedThreats.length} correlated signal{vec.matchedThreats.length === 1 ? '' : 's'}
                    </div>
                    <div style={{ height: 4, background: `${NEON.bg}99`, borderRadius: 999, marginTop: 8, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${risk}%`,
                          height: '100%',
                          background: color,
                          boxShadow: `0 0 8px ${color}`,
                          borderRadius: 999,
                          transition: 'width 0.5s ease',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Selected Vector Inspector & Automated NUKE / KNOX Countermeasures */}
      {selectedVector && (
        <section
          className="neon-border"
          style={{
            background: NEON.bgCard,
            borderRadius: 14,
            padding: 20,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap', marginBottom: 14 }}>
            <div>
              <div style={{ fontFamily: FONTS.mono, fontSize: '0.58rem', color: NEON.orange, letterSpacing: '0.16em' }}>
                VECTOR {String(selectedVector.vectorIndex).padStart(2, '0')} · CATEGORY {selectedVector.category} · AUTOMATED COUNTERMEASURES
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                <h2 style={{ fontFamily: FONTS.orbitron, fontSize: '1.05rem', fontWeight: 900, color: NEON.text }}>
                  {selectedVector.vectorName}
                </h2>
                <span
                  style={{
                    fontFamily: FONTS.orbitron,
                    fontSize: '0.58rem',
                    fontWeight: 800,
                    color: postureColor(selectedVector.posture),
                    border: `1px solid ${postureColor(selectedVector.posture)}66`,
                    background: `${postureColor(selectedVector.posture)}14`,
                    borderRadius: 999,
                    padding: '3px 10px',
                  }}
                >
                  {selectedVector.posture}
                </span>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontSize: '0.6rem',
                    color: heatColor(selectedVector.heatmapIntensity),
                  }}
                >
                  HEAT {selectedVector.heatmapIntensity}/100
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {selectedVector.latestReceipt && (
                <Sha256Badge hash={selectedVector.latestReceipt.sha256Id} label="SEALED RECEIPT" />
              )}
              {onSelectModule && (
                <button
                  type="button"
                  onClick={() => onSelectModule(selectedVector.vectorId)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    border: `1px solid ${NEON.blue}77`,
                    background: `${NEON.blue}14`,
                    color: NEON.blue,
                    borderRadius: 8,
                    padding: '7px 12px',
                    cursor: 'pointer',
                    fontFamily: FONTS.orbitron,
                    fontSize: '0.6rem',
                    fontWeight: 800,
                  }}
                >
                  OPEN MODULE AGENT <ExternalLink size={12} />
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
              gap: 14,
            }}
          >
            {/* Suggested Automated NUKE / KNOX Countermeasures */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontFamily: FONTS.mono, fontSize: '0.6rem', color: NEON.blue, letterSpacing: '0.12em' }}>
                SUGGESTED NUKE / KNOX COUNTERMEASURES ({selectedVector.suggestedCountermeasures.length})
              </div>

              {selectedVector.suggestedCountermeasures.length === 0 ? (
                <div
                  style={{
                    border: `1px dashed ${NEON.green}44`,
                    borderRadius: 10,
                    padding: 14,
                    color: NEON.textMuted,
                    fontSize: '0.78rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                  }}
                >
                  <ShieldCheck size={16} color={NEON.green} />
                  Vector is KNOXED and no critical stealer overrides apply. Re-verify periodically in Module Agent.
                </div>
              ) : (
                selectedVector.suggestedCountermeasures.map((suggestion) => {
                  const isNuke = suggestion.mode === 'NUKE';
                  const color = isNuke ? NEON.magenta : NEON.blue;
                  const isRunning = executingId === `${suggestion.id}:${suggestion.mode}`;
                  return (
                    <div
                      key={suggestion.id}
                      style={{
                        border: `1px solid ${color}55`,
                        background: `${color}0C`,
                        borderRadius: 11,
                        padding: 14,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <span
                          style={{
                            fontFamily: FONTS.orbitron,
                            fontSize: '0.58rem',
                            fontWeight: 900,
                            color,
                            border: `1px solid ${color}66`,
                            borderRadius: 999,
                            padding: '2px 9px',
                          }}
                        >
                          {suggestion.mode} · {suggestion.actionCode}
                        </span>
                        <span style={{ fontFamily: FONTS.mono, fontSize: '0.56rem', color: NEON.orange }}>
                          {suggestion.urgency}
                        </span>
                      </div>

                      <div style={{ fontFamily: FONTS.rajdhani, fontSize: '0.9rem', fontWeight: 700, color: NEON.text, marginBottom: 4 }}>
                        {suggestion.title}
                      </div>
                      <p style={{ fontSize: '0.75rem', color: NEON.textMuted, lineHeight: 1.45, marginBottom: 8 }}>
                        {suggestion.rationale}
                      </p>

                      <ul style={{ margin: '0 0 12px 16px', padding: 0, color: NEON.text, fontSize: '0.72rem', lineHeight: 1.5 }}>
                        {suggestion.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          disabled={Boolean(executingId)}
                          onClick={() => void handleExecuteCountermeasure(suggestion)}
                          style={actionStyle(color)}
                        >
                          {isNuke ? <ShieldAlert size={13} /> : <Lock size={13} />}
                          {isRunning ? 'SEALING…' : `EXECUTE ${suggestion.mode}`}
                        </button>
                        {suggestion.automatedCapability === 'LAUNCH_MODULE_AGENT' && onSelectModule && (
                          <button
                            type="button"
                            onClick={() => onSelectModule(suggestion.vectorId)}
                            style={actionStyle(NEON.green)}
                          >
                            <Zap size={12} /> RUN IN MODULE AGENT
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Correlated Zero-Day Stealers & Surface Risk Breakdown */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontFamily: FONTS.mono, fontSize: '0.6rem', color: NEON.magenta, letterSpacing: '0.12em' }}>
                CORRELATED STEALER LOGS &amp; SURFACE TELEMETRY ({selectedVector.matchedThreats.length})
              </div>

              <div
                style={{
                  border: `1px solid ${NEON.blue}2A`,
                  background: 'rgba(6,13,31,0.75)',
                  borderRadius: 11,
                  padding: 12,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(90px, 1fr))',
                  gap: 8,
                }}
              >
                {ATTACK_SURFACES.map((surf) => {
                  const s = selectedVector.surfaceScores[surf.id] ?? 0;
                  const c = heatColor(s);
                  return (
                    <div key={surf.id}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: FONTS.mono, fontSize: '0.54rem', color: NEON.textMuted }}>
                        <span>{surf.shortLabel}</span>
                        <span style={{ color: c }}>{s}</span>
                      </div>
                      <div style={{ height: 4, borderRadius: 999, background: 'rgba(255,255,255,0.08)', marginTop: 4 }}>
                        <div style={{ width: `${s}%`, height: '100%', borderRadius: 999, background: c }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedVector.matchedThreats.length === 0 ? (
                <div style={{ border: `1px dashed ${NEON.blue}33`, borderRadius: 10, padding: 14, color: NEON.textMuted, fontSize: '0.76rem' }}>
                  No active stealer or darknet signals matched this vector in the current snapshot.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                  {selectedVector.matchedThreats.map((m) => {
                    const sevColor = SEVERITY_COLOR[m.threat.severity];
                    return (
                      <div
                        key={m.threat.id}
                        style={{
                          border: `1px solid ${sevColor}44`,
                          background: 'rgba(6,13,31,0.78)',
                          borderRadius: 9,
                          padding: '10px 12px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontFamily: FONTS.rajdhani, fontWeight: 700, fontSize: '0.84rem', color: NEON.text }}>
                            {m.threat.title}
                          </span>
                          <span style={{ fontFamily: FONTS.orbitron, fontSize: '0.58rem', color: sevColor, flexShrink: 0 }}>
                            MATCH {m.matchScore}
                          </span>
                        </div>
                        <div style={{ fontFamily: FONTS.mono, fontSize: '0.56rem', color: NEON.textMuted, marginTop: 4 }}>
                          {m.threat.sourceName} · {m.whyMatched}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Latest Sealed Countermeasure Receipt + Erasure Packet Download */}
          {latestReceipt && (
            <div
              role="status"
              style={{
                marginTop: 14,
                border: `1px solid ${NEON.green}66`,
                background: 'rgba(0,255,135,0.06)',
                borderRadius: 11,
                padding: 14,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <CheckCircle2 size={15} color={NEON.green} />
                  <span style={{ fontFamily: FONTS.orbitron, fontSize: '0.68rem', fontWeight: 800, color: NEON.green }}>
                    {latestReceipt.mode} · {latestReceipt.status.replace(/_/g, ' ')}
                  </span>
                  <Sha256Badge hash={latestReceipt.sha256Receipt} label="COUNTERMEASURE SHA-256" />
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  {latestReceipt.artefact && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextArtifact(
                          latestReceipt.artefact!.filename,
                          latestReceipt.artefact!.text,
                          'text/plain',
                        )
                      }
                      style={actionStyle(NEON.green)}
                    >
                      <Download size={12} /> DOWNLOAD PACKET (.TXT)
                    </button>
                  )}
                  {latestReceipt.status === 'MODULE_DISPATCHED' && onSelectModule && (
                    <button
                      type="button"
                      onClick={() => onSelectModule(latestReceipt.vectorId)}
                      style={actionStyle(NEON.blue)}
                    >
                      LAUNCH {latestReceipt.vectorName.toUpperCase()} <ExternalLink size={12} />
                    </button>
                  )}
                </div>
              </div>
              <p style={{ fontSize: '0.76rem', color: NEON.text, marginTop: 6 }}>{latestReceipt.detail}</p>
            </div>
          )}
        </section>
      )}

      {/* Emerging Zero-Day Stealer Logs & Darknet Signal Queue */}
      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18, marginBottom: 18 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: NEON.text, fontFamily: FONTS.orbitron, fontSize: '0.74rem', fontWeight: 800 }}>
            <Activity size={15} color={NEON.orange} />
            EMERGING ZERO-DAY STEALER LOGS &amp; DARKNET SIGNAL STREAM ({filteredSignals.length})
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <Search size={13} color={NEON.blue} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter family, CVE, IoC…"
                aria-label="Filter darknet intelligence signals"
                style={{
                  border: `1px solid ${NEON.blue}44`,
                  borderRadius: 8,
                  padding: '6px 10px 6px 28px',
                  fontFamily: FONTS.mono,
                  fontSize: '0.66rem',
                  color: NEON.text,
                  background: '#060D1F',
                  minWidth: 200,
                  outline: 'none',
                }}
              />
            </div>
          </div>
        </div>

        {/* Filter Chips */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'ALL', label: 'ALL SIGNALS' },
                { id: 'ZERO_DAY', label: 'ZERO-DAY & STEALERS' },
                { id: 'LIVE_ONLY', label: 'LIVE FEEDS ONLY' },
                { id: 'CRITICAL_HIGH', label: 'CRITICAL / HIGH' },
              ] as { id: SignalFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSignalFilter(f.id)}
                style={{
                  border: `1px solid ${signalFilter === f.id ? NEON.magenta : `${NEON.blue}33`}`,
                  background: signalFilter === f.id ? `${NEON.magenta}1A` : 'transparent',
                  color: signalFilter === f.id ? NEON.magenta : NEON.textMuted,
                  borderRadius: 999,
                  padding: '4px 11px',
                  cursor: 'pointer',
                  fontFamily: FONTS.mono,
                  fontSize: '0.58rem',
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setSurfaceFilter('ALL')}
              style={{
                border: `1px solid ${surfaceFilter === 'ALL' ? NEON.blue : `${NEON.blue}33`}`,
                background: surfaceFilter === 'ALL' ? `${NEON.blue}18` : 'transparent',
                color: surfaceFilter === 'ALL' ? NEON.blue : NEON.textMuted,
                borderRadius: 999,
                padding: '4px 10px',
                cursor: 'pointer',
                fontFamily: FONTS.mono,
                fontSize: '0.56rem',
              }}
            >
              ALL SURFACES
            </button>
            {ATTACK_SURFACES.map((surf) => (
              <button
                key={surf.id}
                type="button"
                onClick={() => setSurfaceFilter(surf.id)}
                style={{
                  border: `1px solid ${surfaceFilter === surf.id ? NEON.orange : `${NEON.blue}33`}`,
                  background: surfaceFilter === surf.id ? `${NEON.orange}18` : 'transparent',
                  color: surfaceFilter === surf.id ? NEON.orange : NEON.textMuted,
                  borderRadius: 999,
                  padding: '4px 10px',
                  cursor: 'pointer',
                  fontFamily: FONTS.mono,
                  fontSize: '0.56rem',
                }}
              >
                {surf.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {filteredSignals.length === 0 ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              color: NEON.textMuted,
              fontSize: '0.78rem',
              padding: 16,
              border: `1px dashed ${NEON.blue}33`,
              borderRadius: 9,
            }}
          >
            <ShieldCheck size={16} color={NEON.green} />
            No signals match the active filter. Try clearing the search or switching off LIVE FEEDS ONLY if offline feeds are unreachable.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredSignals.map((threat) => {
              const sevColor = SEVERITY_COLOR[threat.severity];
              const topVec = topVectorForThreat(threat);
              const primarySuggestion = topVec?.suggestedCountermeasures[0];

              return (
                <div
                  key={threat.id}
                  style={{
                    border: `1px solid ${sevColor}33`,
                    borderLeft: `3px solid ${sevColor}`,
                    borderRadius: 10,
                    padding: '12px 14px',
                    background: 'rgba(6,13,31,0.72)',
                    display: 'grid',
                    gridTemplateColumns: '1fr auto',
                    gap: 12,
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', marginBottom: 5 }}>
                      <span
                        style={{
                          fontFamily: FONTS.orbitron,
                          fontSize: '0.55rem',
                          fontWeight: 900,
                          color: sevColor,
                          border: `1px solid ${sevColor}66`,
                          background: `${sevColor}14`,
                          borderRadius: 999,
                          padding: '2px 8px',
                        }}
                      >
                        {threat.severity} · RISK {threat.cvssOrRisk}
                      </span>
                      {threat.isZeroDay && (
                        <span
                          style={{
                            fontFamily: FONTS.mono,
                            fontSize: '0.55rem',
                            color: NEON.magenta,
                            border: `1px solid ${NEON.magenta}66`,
                            borderRadius: 999,
                            padding: '2px 8px',
                          }}
                        >
                          ZERO-DAY / STEALER
                        </span>
                      )}
                      <span
                        style={{
                          fontFamily: FONTS.mono,
                          fontSize: '0.55rem',
                          color: threat.sourceKind === 'LIVE_FEED' ? NEON.green : NEON.blue,
                        }}
                      >
                        {threat.sourceKind === 'LIVE_FEED' ? '● LIVE FEED' : '◈ BASELINE CORPUS'} · {threat.sourceName}
                      </span>
                    </div>

                    <div style={{ fontFamily: FONTS.rajdhani, fontWeight: 700, fontSize: '0.92rem', color: NEON.text }}>
                      {threat.title}
                    </div>
                    <p style={{ fontSize: '0.76rem', color: NEON.textMuted, lineHeight: 1.45, marginTop: 3 }}>
                      {threat.summary}
                    </p>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 7 }}>
                      {threat.indicators.map((ind) => (
                        <span
                          key={ind}
                          style={{
                            fontFamily: FONTS.mono,
                            fontSize: '0.55rem',
                            color: NEON.blue,
                            border: `1px solid ${NEON.blue}33`,
                            borderRadius: 5,
                            padding: '2px 7px',
                          }}
                        >
                          {ind}
                        </span>
                      ))}
                      {topVec && (
                        <button
                          type="button"
                          onClick={() => setSelectedVectorId(topVec.vectorId)}
                          style={{
                            fontFamily: FONTS.mono,
                            fontSize: '0.55rem',
                            color: NEON.orange,
                            border: `1px solid ${NEON.orange}44`,
                            borderRadius: 5,
                            padding: '2px 7px',
                            cursor: 'pointer',
                          }}
                        >
                          CORRELATED → {topVec.vectorName}
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {primarySuggestion ? (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(executingId)}
                          onClick={() => void handleExecuteCountermeasure(primarySuggestion, 'KNOX')}
                          style={actionStyle(NEON.blue)}
                        >
                          <ShieldCheck size={12} /> KNOX
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(executingId)}
                          onClick={() => void handleExecuteCountermeasure(primarySuggestion, 'NUKE')}
                          style={actionStyle(NEON.magenta)}
                        >
                          <ShieldAlert size={12} /> NUKE
                        </button>
                      </>
                    ) : topVec ? (
                      <button
                        type="button"
                        onClick={() => setSelectedVectorId(topVec.vectorId)}
                        style={actionStyle(NEON.green)}
                      >
                        <Shield size={12} /> INSPECT
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Sealed Countermeasure Execution Audit Ledger */}
      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: FONTS.orbitron, fontSize: '0.72rem', fontWeight: 800, color: NEON.green }}>
            <Shield size={15} color={NEON.green} />
            COUNTERMEASURE AUDIT LEDGER ({countermeasureLog.length})
          </div>
          <span style={{ fontFamily: FONTS.mono, fontSize: '0.58rem', color: NEON.textMuted }}>
            ZERO-PII · SHA-256 BOUND
          </span>
        </div>

        {countermeasureLog.length === 0 ? (
          <div style={{ fontSize: '0.76rem', color: NEON.textMuted, padding: '8px 0' }}>
            No NUKE or KNOX countermeasures executed yet. Select any correlated vector above to seal a countermeasure receipt.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {countermeasureLog.slice(0, 8).map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  borderTop: `1px solid ${NEON.blue}18`,
                  paddingTop: 9,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: FONTS.orbitron, fontSize: '0.62rem', fontWeight: 800, color: entry.mode === 'NUKE' ? NEON.magenta : NEON.blue }}>
                      {entry.mode} · {entry.actionCode}
                    </span>
                    <span style={{ fontFamily: FONTS.rajdhani, fontSize: '0.82rem', fontWeight: 700, color: NEON.text }}>
                      {entry.vectorName}
                    </span>
                    <span style={{ fontFamily: FONTS.mono, fontSize: '0.56rem', color: NEON.textMuted }}>
                      {entry.executedAt.slice(0, 19).replace('T', ' ')}Z
                    </span>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: NEON.textMuted, marginTop: 2 }}>{entry.detail}</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sha256Badge hash={entry.sha256Receipt} label="SHA-256" />
                  {entry.artefact && (
                    <button
                      type="button"
                      onClick={() => downloadTextArtifact(entry.artefact!.filename, entry.artefact!.text, 'text/plain')}
                      style={actionStyle(NEON.green)}
                    >
                      <Download size={11} /> .TXT
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <style>{`
        @keyframes radarSweep {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes heatmapPulseHot {
          0%, 100% { box-shadow: 0 0 4px rgba(255,46,159,0.22); transform: scale(1); }
          50% { box-shadow: 0 0 14px rgba(255,46,159,0.58); transform: scale(1.03); }
        }
        @keyframes heatmapPulseLive {
          0%, 100% { opacity: 0.86; }
          50% { opacity: 1; }
        }
        .radar-sweep-arm {
          transform-origin: 150px 150px;
          animation: radarSweep 6s linear infinite;
        }
        .heatmap-cell-hot {
          animation: heatmapPulseHot 2.2s ease-in-out infinite;
        }
        .heatmap-cell-live {
          animation: heatmapPulseLive 3.2s ease-in-out infinite;
        }
        @media (max-width: 960px) {
          .radar-heatmap-grid {
            grid-template-columns: 1fr !important;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .radar-sweep-arm,
          .heatmap-cell-hot,
          .heatmap-cell-live {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
};

function PolarRadarScope({
  correlations,
  selectedVectorId,
  onSelectVector,
}: {
  correlations: VectorCorrelation[];
  selectedVectorId: string | null;
  onSelectVector: (vectorId: string) => void;
}) {
  const cx = 150;
  const cy = 150;
  const maxR = 118;

  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      <svg
        viewBox="0 0 300 300"
        role="img"
        aria-label="Polar Threat Radar of 16 Identity Vectors"
        style={{ width: '100%', maxWidth: 310, height: 'auto', overflow: 'visible' }}
      >
        <defs>
          <radialGradient id="radarBgGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(0,212,255,0.12)" />
            <stop offset="70%" stopColor="rgba(11,16,32,0.55)" />
            <stop offset="100%" stopColor="rgba(255,46,159,0.08)" />
          </radialGradient>
          <linearGradient id="sweepBeamGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(0,212,255,0)" />
            <stop offset="100%" stopColor="rgba(0,212,255,0.34)" />
          </linearGradient>
        </defs>

        <circle cx={cx} cy={cy} r={maxR} fill="url(#radarBgGrad)" stroke="rgba(0,212,255,0.28)" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={maxR * 0.72} fill="none" stroke="rgba(255,122,24,0.25)" strokeDasharray="3 4" />
        <circle cx={cx} cy={cy} r={maxR * 0.42} fill="none" stroke="rgba(255,46,159,0.32)" strokeDasharray="3 4" />

        <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} stroke="rgba(0,212,255,0.16)" strokeWidth="1" />
        <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} stroke="rgba(0,212,255,0.16)" strokeWidth="1" />

        {/* Rotating Radar Sweep Wedge */}
        <g className="radar-sweep-arm">
          <path
            d={`M ${cx} ${cy} L ${cx + maxR} ${cy} A ${maxR} ${maxR} 0 0 0 ${cx + maxR * Math.cos(-0.55)} ${cy + maxR * Math.sin(-0.55)} Z`}
            fill="url(#sweepBeamGrad)"
          />
          <line x1={cx} y1={cy} x2={cx + maxR} y2={cy} stroke={NEON.blue} strokeWidth="1.5" opacity="0.85" />
        </g>

        {/* 16 Identity Vector Blips (higher heat = closer to center critical zone) */}
        {correlations.map((vec, i) => {
          const angle = (i / Math.max(1, correlations.length)) * Math.PI * 2 - Math.PI / 2;
          const normRadius = 1 - Math.min(99, Math.max(5, vec.heatmapIntensity)) / 115;
          const r = maxR * Math.max(0.18, Math.min(0.92, normRadius));
          const x = cx + r * Math.cos(angle);
          const y = cy + r * Math.sin(angle);
          const color = heatColor(vec.heatmapIntensity);
          const selected = vec.vectorId === selectedVectorId;
          const labelR = maxR + 13;
          const lx = cx + labelR * Math.cos(angle);
          const ly = cy + labelR * Math.sin(angle);

          return (
            <g
              key={vec.vectorId}
              onClick={() => onSelectVector(vec.vectorId)}
              style={{ cursor: 'pointer' }}
            >
              <title>{`${vec.vectorName} (${vec.posture}) · Heat ${vec.heatmapIntensity}/100`}</title>
              {selected && (
                <circle
                  cx={x}
                  cy={y}
                  r={10}
                  fill="none"
                  stroke={NEON.text}
                  strokeWidth="1.4"
                  strokeDasharray="2 2"
                />
              )}
              {vec.heatmapIntensity >= 75 && (
                <circle cx={x} cy={y} r={8} fill={color} opacity="0.22" />
              )}
              <circle
                cx={x}
                cy={y}
                r={selected ? 5.5 : 4.2}
                fill={vec.posture === 'UNSEALED' ? NEON.bg : color}
                stroke={color}
                strokeWidth="1.8"
              />
              <text
                x={lx}
                y={ly + 3}
                textAnchor="middle"
                fill={selected ? NEON.text : NEON.textMuted}
                fontFamily={FONTS.mono}
                fontSize="7.5"
              >
                {String(vec.vectorIndex).padStart(2, '0')}
              </text>
            </g>
          );
        })}

        <circle cx={cx} cy={cy} r={4} fill={NEON.blue} />
      </svg>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string;
  sub: string;
  color: string;
}) {
  return (
    <div
      style={{
        background: NEON.bgCard,
        border: `1px solid ${color}44`,
        borderRadius: 12,
        padding: 14,
      }}
    >
      <div style={{ color: NEON.textMuted, fontFamily: FONTS.mono, fontSize: '0.58rem', letterSpacing: '0.08em' }}>
        {label}
      </div>
      <div
        style={{
          color,
          fontFamily: FONTS.orbitron,
          fontSize: '1.45rem',
          fontWeight: 900,
          marginTop: 6,
          textShadow: `0 0 12px ${color}44`,
        }}
      >
        {value}
      </div>
      <div style={{ color: NEON.textMuted, fontSize: '0.7rem', marginTop: 4 }}>{sub}</div>
    </div>
  );
}

const actionStyle = (color: string): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  border: `1px solid ${color}66`,
  color,
  background: `${color}12`,
  borderRadius: 7,
  padding: '7px 10px',
  cursor: 'pointer',
  fontFamily: FONTS.orbitron,
  fontSize: '0.57rem',
  fontWeight: 800,
  letterSpacing: '0.06em',
});
