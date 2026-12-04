import React, { useMemo, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Activity, AlertTriangle, Fingerprint, LockKeyhole, Radar, ShieldCheck, TimerReset, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../AuthContext';
import { db } from '../firebase';

type Rule = { id: string; label: string; threshold: number; action: 'NUKE' | 'KNOX'; enabled: boolean };
type BrokerRequest = { id: string; broker: string; sent: string; due: string; receipt?: string; status: 'DISPATCHED' | 'SIGNED' | 'OVERDUE' };
const C = { bg: '#0B1020', white: '#F8FAFC', blue: '#00D4FF', pink: '#FF2E9F', orange: '#FF7A18' };

async function receiptFor(data: unknown) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function CommandCenter() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [rules, setRules] = useState<Rule[]>(() => {
    try {
      const saved = localStorage.getItem('sovereign_policy_rules');
      if (saved) return JSON.parse(saved) as Rule[];
    } catch { /* use safe defaults when storage is unavailable or invalid */ }
    return [
      { id: 'leak', label: 'New credential leak', threshold: 80, action: 'NUKE', enabled: true },
      { id: 'sensitive', label: 'Sensitive file exposure', threshold: 60, action: 'KNOX', enabled: true },
    ];
  });
  const [requests, setRequests] = useState<BrokerRequest[]>([]);
  const [broker, setBroker] = useState('');
  const [tab, setTab] = useState<'overview' | 'policies' | 'dsar' | 'radar' | 'gateway'>('overview');
  const [gatewayStep, setGatewayStep] = useState(0);
  const [events, setEvents] = useState<string[]>([]);
  const sessionId = user?.uid ?? 'local-session';

  const record = async (kind: string, details: Record<string, unknown> = {}) => {
    const createdAt = new Date().toISOString();
    const digest = await receiptFor({ kind, details, createdAt, subject: sessionId });
    await addDoc(collection(db, 'audit_logs'), {
      type: 'SECURITY_EVENT', action: kind, sessionHash: digest, receipt: digest,
      subjectHash: await receiptFor(sessionId), details, timestamp: serverTimestamp(),
    });
    setEvents((old) => [`${new Date().toLocaleTimeString()} · ${kind} · ${digest.slice(0, 14)}…`, ...old].slice(0, 8));
    return digest;
  };

  const panic = async () => {
    if (!user || !window.PublicKeyCredential || !navigator.credentials) {
      toast.error('A signed-in account and WebAuthn support are required.'); return;
    }
    setBusy(true);
    try {
      // WebAuthn user verification confirms local presence; server-backed assertion verification
      // is not available in this screen, so this is not represented as a server-verified signature.
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const assertion = await navigator.credentials.get({ publicKey: { challenge, userVerification: 'required', timeout: 60000 } });
      if (!assertion) throw new Error('Biometric confirmation was not completed.');
      try {
        await record('PANIC_LOCKDOWN', { verification: 'local WebAuthn user verification', scope: 'this browser session' });
      } catch {
        setEvents((old) => [`${new Date().toLocaleTimeString()} · PANIC_LOCKDOWN · REMOTE AUDIT WRITE FAILED`, ...old].slice(0, 8));
      }
      window.dispatchEvent(new Event('sovereign:panic-lock'));
      try { for (const key of Object.keys(localStorage)) if (/key|vault|token|cache|sovereign/i.test(key)) localStorage.removeItem(key); } catch { /* storage may be unavailable */ }
      try { sessionStorage.clear(); } catch { /* storage may be unavailable */ }
      if ('caches' in window) await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
      await logout();
      setLocked(true);
      toast.success('Local lockdown complete.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Lockdown could not be completed.');
    } finally { setBusy(false); }
  };

  const savePolicies = async () => {
    localStorage.setItem('sovereign_policy_rules', JSON.stringify(rules));
    const digest = await record('POLICY_SET_UPDATED', { rules: rules.map(({ label, threshold, action, enabled }) => ({ label, threshold, action, enabled })) });
    toast.success(`Policy saved · SHA-256 ${digest.slice(0, 12)}…`);
  };

  const addRequest = async () => {
    if (!broker.trim()) return;
    const sentAt = new Date(); const dueAt = new Date(sentAt); dueAt.setDate(dueAt.getDate() + 30);
    const entry: BrokerRequest = { id: crypto.randomUUID(), broker: broker.trim(), sent: sentAt.toISOString(), due: dueAt.toISOString(), status: 'DISPATCHED' };
    setRequests((items) => [entry, ...items]); setBroker('');
    await record('DSAR_REQUEST_RECORDED', { broker: entry.broker, sent: entry.sent, due: entry.due, legalBasis: 'user-entered tracker' });
  };

  const signResponse = async (item: BrokerRequest) => {
    const digest = await record('DSAR_RESPONSE_RECEIPT', { broker: item.broker, requestId: item.id, response: 'user-confirmed' });
    setRequests((items) => items.map((row) => row.id === item.id ? { ...row, status: 'SIGNED', receipt: digest } : row));
  };

  const panel: React.CSSProperties = { background: 'linear-gradient(145deg, rgba(14,24,48,.96), rgba(11,16,32,.92))', border: '1px solid rgba(0,212,255,.28)', borderRadius: 18, padding: 22, boxShadow: '0 0 30px rgba(0,212,255,.05)' };
  const button: React.CSSProperties = { background: 'rgba(0,212,255,.1)', color: C.blue, border: '1px solid rgba(0,212,255,.45)', borderRadius: 9, padding: '10px 14px', cursor: 'pointer', fontWeight: 800 };
  const muted: React.CSSProperties = { color: 'rgba(248,250,252,.64)', fontSize: 13, lineHeight: 1.6 };
  const heading = (title: string, sub: string) => <div style={{ marginBottom: 18 }}><h2 style={{ color: C.white, margin: '0 0 4px', fontSize: 20 }}>{title}</h2><div style={muted}>{sub}</div></div>;
  const overdueCount = useMemo(() => requests.filter((r) => r.status === 'DISPATCHED' && Date.parse(r.due) < Date.now()).length, [requests]);

  if (locked) return <main style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', color: C.white, background: C.bg }}><div style={{ ...panel, textAlign: 'center', maxWidth: 420 }}><LockKeyhole size={40} color={C.pink} /><h1>Enclave locked</h1><p style={muted}>This browser session was cleared and signed out. Sign in again to unlock.</p><button style={button} onClick={() => navigate('/login')}>Return to gateway</button></div></main>;

  return <main style={{ color: C.white, background: C.bg, minHeight: '100%', padding: '26px clamp(16px, 3vw, 38px)' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 22 }}>
      <div><div style={{ color: C.blue, fontSize: 11, letterSpacing: '.22em', fontWeight: 900 }}>AGAPE SOVEREIGN · OPERATIONS</div><h1 style={{ margin: '7px 0 0', fontSize: 30 }}>Command Center</h1></div>
      <button disabled={busy} onClick={panic} style={{ ...button, color: C.white, borderColor: C.pink, background: 'linear-gradient(100deg, rgba(255,46,159,.24), rgba(255,122,24,.16))', boxShadow: '0 0 24px rgba(255,46,159,.18)' }}><AlertTriangle size={16} style={{ verticalAlign: 'middle', marginRight: 8 }} />{busy ? 'VERIFYING…' : 'PANIC LOCKDOWN'}</button>
    </header>
    <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>{(['overview','policies','dsar','radar','gateway'] as const).map((name) => <button key={name} onClick={() => setTab(name)} style={{ ...button, textTransform: 'uppercase', fontSize: 11, opacity: tab === name ? 1 : .65, borderColor: tab === name ? C.blue : 'rgba(248,250,252,.16)' }}>{name === 'dsar' ? 'DSAR Tracker' : name === 'gateway' ? 'Auth Gateway' : name === 'radar' ? 'Threat Radar' : name}</button>)}</nav>
    {tab === 'overview' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))', gap: 14 }}>
      <section style={panel}><ShieldCheck color={C.blue}/>{heading('Panic Lockdown','WebAuthn user verification, local cache clearing, and sign-out for this browser.') }<div style={muted}>This cannot revoke provider-wide OAuth grants or guarantee zeroization of JavaScript strings. Use your identity provider’s security page to revoke other sessions. Firebase audit writes are attempted before lock; if offline, the lockdown still proceeds and reports the logging failure.</div></section>
      <section style={panel}><Activity color={C.orange}/>{heading('Policy Scheduler',`${rules.filter(r=>r.enabled).length} enabled rules · client-side policy preferences`)}<button style={button} onClick={()=>setTab('policies')}>Manage rules</button></section>
      <section style={panel}><TimerReset color={C.blue}/>{heading('DSAR Deadlines',`${requests.length} tracked · ${overdueCount} overdue`)}<button style={button} onClick={()=>setTab('dsar')}>Open tracker</button></section>
      <section style={panel}><Radar color={C.pink}/>{heading('Threat Radar','No live intelligence provider connected') }<button style={button} onClick={()=>setTab('radar')}>View radar</button></section>
    </div>}
    {tab === 'policies' && <section style={panel}>{heading('Chief of Staff · Policy Scheduler','Define thresholds and recommended client actions. Rules are saved locally and receipts contain policy metadata only. They do not run unattended while this browser is closed.')}
      {rules.map((rule) => <div key={rule.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px,1fr) 120px 120px auto', gap: 10, alignItems: 'center', padding: '12px 0', borderBottom: '1px solid rgba(248,250,252,.1)' }}><label><input type="checkbox" checked={rule.enabled} onChange={e=>setRules(items=>items.map(x=>x.id===rule.id?{...x,enabled:e.target.checked}:x))}/> <span style={{marginLeft:7}}>{rule.label}</span></label><label style={muted}>Threshold <input aria-label={`${rule.label} threshold`} type="number" min="0" max="100" value={rule.threshold} style={{width:58,marginLeft:5}} onChange={e=>setRules(items=>items.map(x=>x.id===rule.id?{...x,threshold:Number(e.target.value)}:x))}/></label><select value={rule.action} onChange={e=>setRules(items=>items.map(x=>x.id===rule.id?{...x,action:e.target.value as Rule['action']}:x))} style={{padding:8,background:C.bg,color:C.white,border:`1px solid ${C.blue}`}}><option value="NUKE">NUKE · purge</option><option value="KNOX">KNOX · encrypt</option></select><span style={{color:rule.action==='NUKE'?C.pink:C.blue,fontWeight:800}}>{rule.action}</span></div>)}
      <button style={{...button,marginTop:16}} onClick={savePolicies}>Save policy & write SHA-256 receipt</button>
    </section>}
    {tab === 'dsar' && <section style={panel}>{heading('DSAR / Article 17 Tracker','Track dispatch dates, response deadlines, and user-confirmed response receipts. This tracker does not send legal notices or determine statutory deadlines; verify timelines for each jurisdiction and request.')}
      <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:16}}><input value={broker} onChange={e=>setBroker(e.target.value)} placeholder="Broker / controller name" style={{padding:11,background:C.bg,color:C.white,border:`1px solid ${C.blue}`,borderRadius:8,minWidth:240}}/><button style={button} onClick={addRequest}>Add dispatched request · 30-day reminder</button></div>
      {!requests.length && <p style={muted}>No requests recorded yet. Add a dispatched request to start tracking.</p>}
      {requests.map(r=><div key={r.id} style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',padding:'14px 0',borderTop:'1px solid rgba(248,250,252,.1)'}}><div><b>{r.broker}</b><div style={muted}>Sent {new Date(r.sent).toLocaleDateString()} · reminder due {new Date(r.due).toLocaleDateString()} · {r.status}</div>{r.receipt&&<code style={{color:C.blue,fontSize:11}}>SHA-256 {r.receipt.slice(0,22)}…</code>}</div>{r.status==='DISPATCHED'&&<button style={button} onClick={()=>signResponse(r)}>Record signed response</button>}</div>)}
      {overdueCount>0&&<div style={{color:C.orange,marginTop:12}}>Deadline reminder overdue · record an escalation action in your own legal workflow.</div>}
    </section>}
    {tab === 'radar' && <section style={panel}>{heading('Threat Radar','Live darknet intelligence is unavailable until a vetted feed provider is configured. This panel does not fabricate incidents or claim live monitoring.')}
      <div style={{display:'grid',gridTemplateColumns:'repeat(16,minmax(22px,1fr))',gap:6,margin:'24px 0'}}>{Array.from({length:16},(_,i)=><div key={i} title={`V-${String(i+1).padStart(2,'0')} · feed not connected`} style={{aspectRatio:'1',borderRadius:5,border:`1px solid ${C.orange}66`,background:`radial-gradient(circle,${C.orange}22,transparent)`,animation:`pulse 2s ${i*80}ms infinite`}} />)}</div>
      <div style={{...muted,display:'flex',gap:8,alignItems:'center'}}><Activity size={16} color={C.orange}/> 16 identity vectors · awaiting authenticated threat feed. Suggested actions remain manual until findings are verified.</div>
    </section>}
    {tab === 'gateway' && <section style={panel}>{heading('Tri-fold Authentication Gateway','Select each gate to unfold the sequence. OAuth and WebAuthn ceremonies are completed by the configured sign-in flow.')}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10,perspective:900}}>{[{n:'01',title:'Federated OAuth',desc:'Identity provider sign-in',color:C.pink},{n:'02',title:'WebAuthn Passkey',desc:'Biometric user verification',color:C.blue},{n:'03',title:'Master Key Derivation',desc:'Client-side unlock after authentication',color:C.orange}].map((step,i)=><button key={step.n} onClick={()=>setGatewayStep(i)} style={{textAlign:'left',padding:20,minHeight:130,background:'rgba(11,16,32,.88)',color:C.white,borderRadius:12,border:`1px solid ${step.color}`,boxShadow:gatewayStep===i?`0 0 26px ${step.color}44`:`0 0 12px ${step.color}14`,transform:`rotateY(${(gatewayStep-i)*-3}deg) translateY(${gatewayStep===i?-5:0}px)`,transition:'transform .45s, box-shadow .45s',cursor:'pointer'}}><div style={{color:step.color,fontWeight:900,letterSpacing:'.15em'}}>GATE {step.n} {gatewayStep===i?'· ACTIVE':''}</div><h3>{step.title}</h3><div style={muted}>{step.desc}</div></button>)}</div><button style={{...button,marginTop:18}} onClick={()=>navigate('/login')}><Fingerprint size={15} style={{verticalAlign:'middle',marginRight:8}}/>Start authentication sequence</button><p style={muted}>Master key derivation requires the configured vault/passkey flow; this screen never accepts or transmits key material.</p>
    </section>}
    {!!events.length&&<section style={{...panel,marginTop:16}}><div style={{display:'flex',alignItems:'center',gap:8,color:C.blue,fontWeight:800}}><Trash2 size={15}/>Local audit activity</div>{events.map((e,i)=><div key={i} style={{...muted,fontFamily:'monospace',marginTop:8}}>{e}</div>)}</section>}
    <style>{`@keyframes pulse{0%,100%{opacity:.45;transform:scale(.94)}50%{opacity:1;transform:scale(1)}}`}</style>
  </main>;
}
