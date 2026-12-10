import React, { useEffect, useRef, useState } from 'react';
import { FileKey2, Play, Plus, ShieldCheck, Trash2, Zap } from 'lucide-react';
import { NEON } from '../theme';
import { useSovereign } from '../context/SovereignContext';
import {
  loadPolicyRules,
  receiptLeakCount,
  runPolicyEvaluation,
  savePolicyRule,
  persistKnoxedFile,
  type PolicyAction,
  type PolicyRule,
  type PolicyRun,
  type PolicyTrigger,
} from '../services/policySchedulerService';
import { recordSecurityAudit } from '../services/securityOperationsService';

const inputStyle: React.CSSProperties = {
  width: '100%', border: `1px solid ${NEON.blue}44`, borderRadius: 8, padding: '9px 10px',
  color: NEON.text, background: '#0B1020', fontFamily: "'Share Tech Mono', monospace", fontSize: '0.75rem',
};

export const PolicySchedulerPanel: React.FC = () => {
  const { user, receipts, dek } = useSovereign();
  const [rules, setRules] = useState<PolicyRule[]>([]);
  const [runs, setRuns] = useState<PolicyRun[]>([]);
  const [name, setName] = useState('Leak threshold guard');
  const [trigger, setTrigger] = useState<PolicyTrigger>('LEAK_COUNT');
  const [threshold, setThreshold] = useState(1);
  const [action, setAction] = useState<PolicyAction>('NUKE');
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState('Scheduler idle · 30s evaluation interval');
  const fired = useRef(new Set<string>());

  useEffect(() => {
    if (!user) return;
    void loadPolicyRules(user.id).then(setRules);
  }, [user]);

  useEffect(() => {
    if (!user || rules.length === 0) return;
    const evaluate = async () => {
      const eligible = rules.filter((rule) => rule.enabled && rule.trigger === 'LEAK_COUNT');
      const currentLeakCount = receiptLeakCount(receipts);
      const unseen = eligible.filter((rule) => currentLeakCount >= rule.threshold && !fired.current.has(`${rule.id}:${currentLeakCount}`));
      if (unseen.length === 0) return;
      const freshRuns = await runPolicyEvaluation({ uid: user.id, rules: unseen, receipts });
      freshRuns.forEach((run) => fired.current.add(`${run.ruleId}:${currentLeakCount}`));
      setRuns((current) => [...freshRuns, ...current].slice(0, 12));
      setStatus(`${freshRuns.length} policy action${freshRuns.length === 1 ? '' : 's'} executed · receipts issued`);
    };
    void evaluate();
    const interval = window.setInterval(() => void evaluate(), 30_000);
    return () => window.clearInterval(interval);
  }, [receipts, rules, user]);

  const addRule = async () => {
    if (!user || !name.trim()) return;
    const now = new Date().toISOString();
    const rule: PolicyRule = {
      id: `policy-${Date.now()}`,
      name: name.trim().slice(0, 80),
      trigger,
      threshold: Math.max(1, Math.min(99, Number(threshold) || 1)),
      action,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    };
    const persisted = await savePolicyRule(user.id, rule);
    setRules((current) => [...current, rule]);
    setStatus(persisted ? 'Rule sealed to Firestore' : 'Rule saved locally · Firestore unavailable');
  };

  const toggleRule = async (rule: PolicyRule) => {
    if (!user) return;
    const updated = { ...rule, enabled: !rule.enabled, updatedAt: new Date().toISOString() };
    const persisted = await savePolicyRule(user.id, updated);
    setRules((current) => current.map((item) => item.id === rule.id ? updated : item));
    setStatus(persisted ? 'Rule state sealed to Firestore' : 'Rule state changed locally · Firestore unavailable');
  };

  const knoxSelectedFile = async () => {
    if (!user || !file || !dek) {
      setStatus('Select a file and unlock the enclave before KNOX encryption.');
      return;
    }
    let sealed: { subjectHash: string; bytes: number };
    try {
      sealed = await persistKnoxedFile(file, dek);
    } catch {
      setStatus('KNOX encryption could not be persisted in this browser; no plaintext was uploaded.');
      return;
    }
    const audit = await recordSecurityAudit(user.id, 'POLICY_ACTION_EXECUTED', {
      action: 'KNOX',
      subjectHash: sealed.subjectHash,
      bytes: sealed.bytes,
      fileType: file.type || 'application/octet-stream',
      persistence: 'ciphertext-generated-client-side',
    });
    setStatus(`KNOX ciphertext generated in-browser · ${audit.receipt.slice(0, 16)}…${audit.firestorePersisted ? ' · FIRESTORE' : ' · LOCAL ONLY'}`);
    setFile(null);
  };

  return (
    <div className="arena-scope" style={{ maxWidth: 1180, margin: '0 auto', paddingBottom: 80 }}>
      <div style={{ marginBottom: 22 }}>
        <div style={{ color: NEON.orange, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.65rem', letterSpacing: '0.2em' }}>CHIEF OF STAFF AI · EVENT-DRIVEN POLICY ENGINE</div>
        <h1 style={{ color: NEON.blue, fontFamily: "'Orbitron', monospace", fontSize: '1.55rem', margin: '6px 0', letterSpacing: '0.06em' }}>AUTOMATED POLICY SCHEDULER</h1>
        <p style={{ color: NEON.textMuted, maxWidth: 760, lineHeight: 1.5, margin: 0 }}>Rules evaluate newly sealed receipts in this browser every 30 seconds. Each action emits a SHA-256 receipt; raw identity values and file plaintext never enter Firestore.</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 0.85fr) minmax(320px, 1.15fr)', gap: 16, alignItems: 'start' }}>
        <section className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: NEON.orange, fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800 }}><Plus size={15} /> DEFINE THRESHOLD RULE</div>
          <label style={{ display: 'block', marginTop: 16, color: NEON.textMuted, fontSize: '0.7rem' }}>RULE NAME<input value={name} onChange={(event) => setName(event.target.value)} style={{ ...inputStyle, marginTop: 6 }} /></label>
          <label style={{ display: 'block', marginTop: 12, color: NEON.textMuted, fontSize: '0.7rem' }}>TRIGGER<select value={trigger} onChange={(event) => setTrigger(event.target.value as PolicyTrigger)} style={{ ...inputStyle, marginTop: 6 }}><option value="LEAK_COUNT">Newly detected leak count</option><option value="SENSITIVE_FILE">Sensitive file handoff</option></select></label>
          <label style={{ display: 'block', marginTop: 12, color: NEON.textMuted, fontSize: '0.7rem' }}>THRESHOLD<input type="number" min={1} max={99} value={threshold} onChange={(event) => setThreshold(Number(event.target.value))} style={{ ...inputStyle, marginTop: 6 }} /></label>
          <label style={{ display: 'block', marginTop: 12, color: NEON.textMuted, fontSize: '0.7rem' }}>ACTION<select value={action} onChange={(event) => setAction(event.target.value as PolicyAction)} style={{ ...inputStyle, marginTop: 6 }}><option value="NUKE">NUKE · purge volatile cache</option><option value="KNOX">KNOX · client-side encryption</option></select></label>
          <button type="button" onClick={() => void addRule()} style={{ width: '100%', marginTop: 16, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 7, border: `1px solid ${NEON.blue}88`, color: NEON.blue, background: `${NEON.blue}12`, borderRadius: 8, padding: 10, cursor: 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.65rem', fontWeight: 800 }}><ShieldCheck size={14} /> SEAL POLICY RULE</button>
          <div style={{ marginTop: 14, color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem' }}>{status}</div>
        </section>

        <section style={{ display: 'grid', gap: 12 }}>
          <div className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}><div style={{ color: NEON.text, fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800 }}>ACTIVE RULES · {rules.filter((rule) => rule.enabled).length}</div><div style={{ color: NEON.green, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem' }}>LEAKS: {receiptLeakCount(receipts)}</div></div>
            {rules.length === 0 && <div style={{ color: NEON.textMuted, fontSize: '0.8rem', padding: '12px 0' }}>No rules sealed yet.</div>}
            {rules.map((rule) => <div key={rule.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 0', borderTop: `1px solid ${NEON.blue}18` }}><div style={{ flex: 1 }}><div style={{ color: NEON.text, fontSize: '0.82rem', fontWeight: 700 }}>{rule.name}</div><div style={{ color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem', marginTop: 3 }}>{rule.trigger} ≥ {rule.threshold} → {rule.action}</div></div><button type="button" onClick={() => void toggleRule(rule)} style={{ border: `1px solid ${rule.enabled ? NEON.green : NEON.orange}66`, color: rule.enabled ? NEON.green : NEON.orange, background: 'transparent', borderRadius: 999, padding: '5px 8px', cursor: 'pointer', fontFamily: "'Share Tech Mono', monospace", fontSize: '0.58rem' }}>{rule.enabled ? 'ARMED' : 'PAUSED'}</button></div>)}
          </div>

          <div className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18 }}>
            <div style={{ color: NEON.text, fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800, marginBottom: 12 }}>SENSITIVE FILE KNOX HANDOFF</div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><label style={{ flex: 1, minWidth: 220, border: `1px dashed ${NEON.blue}66`, borderRadius: 8, padding: 10, color: NEON.textMuted, fontSize: '0.72rem', cursor: 'pointer' }}><FileKey2 size={15} color={NEON.blue} style={{ verticalAlign: 'middle', marginRight: 7 }} />{file ? file.name : 'Choose a sensitive file (plaintext stays in memory)'}<input type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} style={{ display: 'none' }} /></label><button type="button" onClick={() => void knoxSelectedFile()} disabled={!file} style={{ border: `1px solid ${NEON.blue}88`, color: NEON.blue, background: `${NEON.blue}12`, borderRadius: 8, padding: '10px 13px', cursor: file ? 'pointer' : 'not-allowed', fontFamily: "'Orbitron', monospace", fontSize: '0.62rem', fontWeight: 800 }}><Zap size={13} /> KNOX NOW</button></div>
          </div>

          <div className="neon-border" style={{ background: NEON.bgCard, borderRadius: 14, padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: NEON.orange, fontFamily: "'Orbitron', monospace", fontSize: '0.72rem', fontWeight: 800, marginBottom: 10 }}><Play size={14} /> RECEIPT STREAM</div>
            {runs.length === 0 && <div style={{ color: NEON.textMuted, fontSize: '0.78rem' }}>No automated actions have fired in this session.</div>}
            {runs.map((run) => <div key={run.id} style={{ padding: '9px 0', borderTop: `1px solid ${NEON.blue}18`, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem', color: NEON.textMuted }}><span style={{ color: run.action === 'NUKE' ? NEON.magenta : NEON.blue }}>{run.action}</span> · {run.receipt.slice(0, 16)}… · {run.firestorePersisted ? 'FIRESTORE' : 'LOCAL ONLY'}</div>)}
          </div>
        </section>
      </div>
      <div style={{ marginTop: 18, color: NEON.textMuted, fontSize: '0.7rem', display: 'flex', gap: 7, alignItems: 'center' }}><Trash2 size={13} /> NUKE rules purge browser-resident volatile state only; they do not silently delete remote encrypted receipts.</div>
    </div>
  );
};
