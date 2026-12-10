import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Crosshair, Radio, ShieldAlert, ShieldCheck, WifiOff } from 'lucide-react';
import { NEON } from '../theme';
import { useSovereign } from '../context/SovereignContext';
import {
  aggregateLiveThreatFeeds,
  correlateThreatsWithVectors,
  executeCountermeasure,
  loadCountermeasureLog,
  saveCountermeasureLog,
  type CountermeasureSuggestion,
  type CountermeasureMode,
  type ThreatRadarSnapshot,
} from '../services/threatRadarService';

export const ThreatRadarView: React.FC = () => {
  const { user, receipts } = useSovereign();
  const [snapshot, setSnapshot] = useState<ThreatRadarSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Awaiting live feed poll');
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const next = await aggregateLiveThreatFeeds();
      setSnapshot(next);
      const live = next.feeds.filter((feed) => feed.status === 'LIVE').length;
      setStatus(`${live}/${next.totalFeedsQueried} feeds live · ${next.rateLimitRemaining} polls left this minute`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Threat feed poll failed.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  const correlations = useMemo(
    () => correlateThreatsWithVectors(snapshot?.threats ?? [], receipts),
    [snapshot, receipts],
  );

  const threats = snapshot?.threats ?? [];
  const highRiskCells = correlations.filter((vector) => vector.heatmapIntensity >= 75).length;
  const matched = useMemo(
    () =>
      correlations
        .flatMap((vector) =>
          vector.matchedThreats.map((match) => ({
            ...match,
            vector,
            suggestion: vector.suggestedCountermeasures[0],
          })),
        )
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, 12),
    [correlations],
  );

  const countermeasure = async (mode: CountermeasureMode, suggestion?: CountermeasureSuggestion) => {
    if (!user || !suggestion) return;
    const selected = suggestion.mode === mode ? suggestion : { ...suggestion, mode };
    const receipt = await executeCountermeasure(selected, user.id);
    const previous = loadCountermeasureLog(user.id).filter((entry) => entry.id !== receipt.id);
    saveCountermeasureLog(user.id, [receipt, ...previous]);
    setLastReceipt(receipt.sha256Receipt);
    setStatus(`${mode} countermeasure sealed · SHA-256 receipt issued`);
  };

  const feedStatus = snapshot && snapshot.liveFeedCount > 0 ? 'LIVE' : 'DEGRADED';

  return (
    <div className="arena-scope" style={{ maxWidth: 1180, margin: '0 auto', paddingBottom: 80 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 22 }}>
        <div>
          <div style={{ color: NEON.magenta, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.65rem', letterSpacing: '0.2em' }}>THREAT INTELLIGENCE · SAFE METADATA INGESTION</div>
          <h1 style={{ color: NEON.blue, fontFamily: "'Orbitron', monospace", fontSize: '1.55rem', margin: '6px 0' }}>REAL-TIME THREAT RADAR</h1>
          <p style={{ color: NEON.textMuted, maxWidth: 760, lineHeight: 1.5, margin: 0 }}>Correlates redacted indicators from public feeds against your sealed identity vectors. The browser does not crawl darknet services, download stealer logs, or retain raw credentials.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', gap: 7, alignItems: 'center', border: `1px solid ${feedStatus === 'LIVE' ? NEON.green : NEON.orange}66`, color: feedStatus === 'LIVE' ? NEON.green : NEON.orange, borderRadius: 999, padding: '8px 11px', fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem' }}>
            {feedStatus === 'LIVE' ? <Radio size={13} /> : <WifiOff size={13} />} FEED {feedStatus}
          </span>
          <button type="button" onClick={() => void refresh()} disabled={busy} style={{ border: `1px solid ${NEON.blue}66`, color: NEON.blue, background: `${NEON.blue}12`, borderRadius: 8, padding: '8px 11px', cursor: busy ? 'wait' : 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.6rem', fontWeight: 800 }}>{busy ? 'POLLING…' : 'POLL NOW'}</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(160px, 1fr))', gap: 12, marginBottom: 18 }}>
        <Kpi label="REDACTED SIGNALS" value={String(threats.length)} color={NEON.magenta} />
        <Kpi label="SEALED VECTORS" value={String(receipts.length ? new Set(receipts.map((r) => r.moduleId)).size : 0)} color={NEON.blue} />
        <Kpi label="HIGH RISK CELLS" value={String(highRiskCells)} color={NEON.orange} />
      </div>

      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18, marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: NEON.text, fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800 }}><Crosshair size={15} color={NEON.magenta} /> VULNERABILITY HEATMAP · 16 IDENTITY VECTORS</div>
          <span style={{ color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.6rem' }}>{status}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
          {correlations.map((vector) => {
            const risk = vector.heatmapIntensity;
            const color = risk >= 75 ? NEON.magenta : risk >= 45 ? NEON.orange : NEON.blue;
            return (
              <div key={vector.vectorId} style={{ border: `1px solid ${color}55`, borderRadius: 9, padding: 11, background: `${color}${Math.max(5, Math.round(risk / 7)).toString(16).padStart(2, '0')}`, minHeight: 82 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 5 }}><span style={{ color: NEON.text, fontSize: '0.75rem', fontWeight: 800 }}>{vector.vectorName}</span><span style={{ color, fontFamily: "'Orbitron', monospace", fontSize: '0.62rem' }}>{risk}</span></div>
                <div style={{ marginTop: 7, color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.59rem' }}>{vector.posture} · {vector.matchedThreats.length} live signal{vector.matchedThreats.length === 1 ? '' : 's'}</div>
                <div style={{ height: 4, background: `${NEON.bg}99`, borderRadius: 999, marginTop: 8 }}><div style={{ width: `${risk}%`, height: '100%', background: color, boxShadow: `0 0 8px ${color}`, borderRadius: 999 }} /></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: NEON.text, fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800, marginBottom: 12 }}><Activity size={15} color={NEON.orange} /> CORRELATED SIGNAL QUEUE</div>
        {matched.length === 0 && <div style={{ display: 'flex', alignItems: 'center', gap: 9, color: NEON.textMuted, fontSize: '0.78rem', padding: 14, border: `1px dashed ${NEON.blue}33`, borderRadius: 9 }}><ShieldCheck size={15} color={NEON.green} /> No redacted indicators were received. The queue is empty; no live threat has been invented.</div>}
        {matched.map((match) => (
          <div key={`${match.vector.vectorId}-${match.threat.id}`} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 12, alignItems: 'center', borderTop: `1px solid ${NEON.blue}18`, padding: '12px 0' }}>
            <div>
              <div style={{ color: NEON.text, fontSize: '0.8rem', fontWeight: 800 }}>{match.threat.title}</div>
              <div style={{ color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.6rem', marginTop: 4 }}>{match.threat.sourceName} · {match.vector.vectorName} · match {match.matchScore} · {match.whyMatched}</div>
            </div>
            <button type="button" onClick={() => void countermeasure('KNOX', match.suggestion)} style={actionStyle(NEON.blue)}><ShieldCheck size={12} /> KNOX</button>
            <button type="button" onClick={() => void countermeasure('NUKE', match.suggestion)} style={actionStyle(NEON.magenta)}><ShieldAlert size={12} /> NUKE</button>
          </div>
        ))}
        {lastReceipt && <div style={{ marginTop: 12, color: NEON.green, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem' }}>LAST COUNTERMEASURE RECEIPT · {lastReceipt}</div>}
      </section>
    </div>
  );
};

function Kpi({ label, value, color }: { label: string; value: string; color: string }) { return <div style={{ background: NEON.bgCard, border: `1px solid ${color}44`, borderRadius: 12, padding: 14 }}><div style={{ color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.58rem' }}>{label}</div><div style={{ color, fontFamily: "'Orbitron', monospace", fontSize: '1.45rem', fontWeight: 900, marginTop: 6 }}>{value}</div></div>; }
const actionStyle = (color: string): React.CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: 5, border: `1px solid ${color}66`, color, background: `${color}10`, borderRadius: 7, padding: '7px 9px', cursor: 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.57rem', fontWeight: 800 });
