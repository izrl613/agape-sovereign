import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Crosshair, Radio, ShieldAlert, ShieldCheck, WifiOff } from 'lucide-react';
import { NEON } from '../theme';
import { useSovereign } from '../context/SovereignContext';
import { MODULE_CONFIGS } from '../module-config';
import { classifyReceipt, type DiffClassification } from '../services/classification';
import { fetchThreatSignals, correlateThreats, logThreatCountermeasure, type ThreatFeedResult, type ThreatSignal } from '../services/threatRadarService';

const baseRisk: Record<DiffClassification, number> = { NUKED: 92, MONITORED: 52, KNOXED: 18 };

export const ThreatRadarView: React.FC = () => {
  const { user, receipts } = useSovereign();
  const [feed, setFeed] = useState<ThreatFeedResult>({ signals: [], status: 'NOT_CONFIGURED', checkedAt: '', detail: '' });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Awaiting configured redacted IOC adapter');
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);

  const refresh = async () => {
    setBusy(true);
    const next = await fetchThreatSignals();
    setFeed(next);
    setStatus(next.detail);
    setBusy(false);
  };

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const signals = useMemo(() => correlateThreats(feed.signals, receipts), [feed.signals, receipts]);
  const latestByModule = useMemo(() => new Map(receipts.map((receipt) => [receipt.moduleId, receipt])), [receipts]);
  const signalByVector = useMemo(() => {
    const map = new Map<string, ThreatSignal[]>();
    signals.forEach((signal) => { if (signal.vectorId) map.set(signal.vectorId, [...(map.get(signal.vectorId) ?? []), signal]); });
    return map;
  }, [signals]);

  const countermeasure = async (action: 'NUKE' | 'KNOX', signal: ThreatSignal) => {
    if (!user) return;
    const receipt = await logThreatCountermeasure(user.id, action, signal);
    setLastReceipt(receipt);
    setStatus(`${action} recommendation acknowledged · SHA-256 receipt issued`);
  };

  return (
    <div className="arena-scope" style={{ maxWidth: 1180, margin: '0 auto', paddingBottom: 80 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 22 }}>
        <div><div style={{ color: NEON.magenta, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.65rem', letterSpacing: '0.2em' }}>THREAT INTELLIGENCE · SAFE METADATA INGESTION</div><h1 style={{ color: NEON.blue, fontFamily: "'Orbitron', monospace", fontSize: '1.55rem', margin: '6px 0' }}>REAL-TIME THREAT RADAR</h1><p style={{ color: NEON.textMuted, maxWidth: 760, lineHeight: 1.5, margin: 0 }}>Correlates redacted indicators from the configured adapter against your sealed identity vectors. The browser does not crawl darknet services, download stealer logs, or retain raw credentials.</p></div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><span style={{ display: 'inline-flex', gap: 7, alignItems: 'center', border: `1px solid ${feed.status === 'LIVE' ? NEON.green : NEON.orange}66`, color: feed.status === 'LIVE' ? NEON.green : NEON.orange, borderRadius: 999, padding: '8px 11px', fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem' }}>{feed.status === 'LIVE' ? <Radio size={13} /> : <WifiOff size={13} />} FEED {feed.status}</span><button type="button" onClick={() => void refresh()} disabled={busy} style={{ border: `1px solid ${NEON.blue}66`, color: NEON.blue, background: `${NEON.blue}12`, borderRadius: 8, padding: '8px 11px', cursor: busy ? 'wait' : 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.6rem', fontWeight: 800 }}>{busy ? 'POLLING…' : 'POLL NOW'}</button></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(160px, 1fr))', gap: 12, marginBottom: 18 }}><Kpi label="REDACTED SIGNALS" value={String(signals.length)} color={NEON.magenta} /><Kpi label="ACTIVE VECTORS" value={String(receipts.length ? new Set(receipts.map((r) => r.moduleId)).size : 0)} color={NEON.blue} /><Kpi label="HIGH RISK CELLS" value={String([...signalByVector.values()].filter((items) => items.some((item) => item.severity >= 75)).length)} color={NEON.orange} /></div>

      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18, marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', marginBottom: 14 }}><div style={{ display: 'flex', alignItems: 'center', gap: 8, color: NEON.text, fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800 }}><Crosshair size={15} color={NEON.magenta} /> VULNERABILITY HEATMAP · 16 IDENTITY VECTORS</div><span style={{ color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.6rem' }}>{status}</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>{Object.values(MODULE_CONFIGS).map((module) => { const receipt = latestByModule.get(module.id); const classification = receipt ? classifyReceipt(receipt) : 'MONITORED'; const liveSignals = signalByVector.get(module.id) ?? []; const risk = Math.min(100, baseRisk[classification] + liveSignals.reduce((sum, signal) => sum + Math.round(signal.severity / 5), 0)); const color = risk >= 75 ? NEON.magenta : risk >= 45 ? NEON.orange : NEON.blue; return <div key={module.id} style={{ border: `1px solid ${color}55`, borderRadius: 9, padding: 11, background: `${color}${Math.max(5, Math.round(risk / 7)).toString(16).padStart(2, '0')}`, minHeight: 82 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 5 }}><span style={{ color: NEON.text, fontSize: '0.75rem', fontWeight: 800 }}>{module.name}</span><span style={{ color, fontFamily: "'Orbitron', monospace", fontSize: '0.62rem' }}>{risk}</span></div><div style={{ marginTop: 7, color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.59rem' }}>{classification} · {liveSignals.length} live signal{liveSignals.length === 1 ? '' : 's'}</div><div style={{ height: 4, background: `${NEON.bg}99`, borderRadius: 999, marginTop: 8 }}><div style={{ width: `${risk}%`, height: '100%', background: color, boxShadow: `0 0 8px ${color}`, borderRadius: 999 }} /></div></div>; })}</div>
      </section>

      <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: NEON.text, fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800, marginBottom: 12 }}><Activity size={15} color={NEON.orange} /> CORRELATED SIGNAL QUEUE</div>
        {signals.length === 0 && <div style={{ display: 'flex', alignItems: 'center', gap: 9, color: NEON.textMuted, fontSize: '0.78rem', padding: 14, border: `1px dashed ${NEON.blue}33`, borderRadius: 9 }}><ShieldCheck size={15} color={NEON.green} /> No redacted indicators were received. The queue is empty; no live threat has been invented.</div>}
        {signals.map((signal) => <div key={signal.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 12, alignItems: 'center', borderTop: `1px solid ${NEON.blue}18`, padding: '12px 0' }}><div><div style={{ color: NEON.text, fontSize: '0.8rem', fontWeight: 800 }}>{signal.title}</div><div style={{ color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.6rem', marginTop: 4 }}>{signal.source} · {signal.vectorId || 'UNMAPPED'} · severity {signal.severity}</div></div><button type="button" onClick={() => void countermeasure('KNOX', signal)} style={actionStyle(NEON.blue)}><ShieldCheck size={12} /> KNOX</button><button type="button" onClick={() => void countermeasure('NUKE', signal)} style={actionStyle(NEON.magenta)}><ShieldAlert size={12} /> NUKE</button></div>)}
        {lastReceipt && <div style={{ marginTop: 12, color: NEON.green, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem' }}>LAST COUNTERMEASURE RECEIPT · {lastReceipt}</div>}
      </section>
    </div>
  );
};

function Kpi({ label, value, color }: { label: string; value: string; color: string }) { return <div style={{ background: NEON.bgCard, border: `1px solid ${color}44`, borderRadius: 12, padding: 14 }}><div style={{ color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.58rem' }}>{label}</div><div style={{ color, fontFamily: "'Orbitron', monospace", fontSize: '1.45rem', fontWeight: 900, marginTop: 6 }}>{value}</div></div>; }
const actionStyle = (color: string): React.CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: 5, border: `1px solid ${color}66`, color, background: `${color}10`, borderRadius: 7, padding: '7px 9px', cursor: 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.57rem', fontWeight: 800 });
