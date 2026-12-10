import React, { useState } from 'react';
import { Fingerprint, LockKeyhole, ShieldAlert, Terminal, X } from 'lucide-react';
import { NEON } from '../theme';
import { useSovereign } from '../context/SovereignContext';
import { PasskeyService } from '../auth/passkey-service';

export const PanicLockdownButton: React.FC = () => {
  const { user, engagePanicLockdown } = useSovereign();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const confirmLockdown = async () => {
    setError(null);
    setBusy(true);
    try {
      if (!window.PublicKeyCredential) {
        throw new Error('WebAuthn is unavailable in this browser. Lockdown was not started.');
      }
      // A fresh assertion is required. A button click alone never authorises
      // a destructive operation, and a failed ceremony leaves the enclave live.
      await PasskeyService.login(user.email || undefined);
      await engagePanicLockdown();
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Biometric confirmation failed. Lockdown was not started.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label="Open biometric panic lockdown"
        onClick={() => { setError(null); setOpen(true); }}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 8,
          border: `1px solid ${NEON.magenta}99`, color: NEON.magenta,
          background: 'rgba(255,46,159,0.13)', padding: '7px 10px', cursor: 'pointer',
          fontFamily: "'Orbitron', monospace", fontSize: '0.59rem', fontWeight: 800,
          letterSpacing: '0.06em', boxShadow: `0 0 12px ${NEON.magenta}22`,
        }}
      >
        <ShieldAlert size={13} /> PANIC LOCKDOWN
      </button>

      {open && (
        <div role="dialog" aria-modal="true" aria-labelledby="panic-title" style={{
          position: 'fixed', inset: 0, zIndex: 100, display: 'grid', placeItems: 'center',
          padding: 18, background: 'rgba(3,7,18,0.9)', backdropFilter: 'blur(12px)',
        }}>
          <div className="neon-border" style={{ width: 'min(560px, 100%)', background: '#0B1020', borderRadius: 18, padding: 26, position: 'relative' }}>
            <button type="button" aria-label="Close lockdown confirmation" onClick={() => setOpen(false)} disabled={busy} style={{ position: 'absolute', right: 16, top: 16, background: 'transparent', border: 0, color: NEON.text, cursor: busy ? 'not-allowed' : 'pointer' }}>
              <X size={18} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: NEON.magenta, fontFamily: "'Orbitron', monospace", fontWeight: 900, letterSpacing: '0.08em' }}>
              <LockKeyhole size={20} /> BIOMETRIC PANIC LOCKDOWN
            </div>
            <p id="panic-title" style={{ color: NEON.text, lineHeight: 1.6, margin: '18px 0 12px' }}>
              This will terminate the current auth session, revoke the held OAuth token when possible, purge enclave browser caches, unregister the local service worker, and place this browser in an air-gapped state.
            </p>
            <div style={{ border: `1px solid ${NEON.orange}55`, background: `${NEON.orange}0d`, borderRadius: 10, padding: 12, color: NEON.orange, fontSize: '0.78rem', lineHeight: 1.45 }}>
              <strong>Fail-closed confirmation:</strong> Touch ID, Face ID, Windows Hello, or a hardware passkey must verify before any purge begins. A cancelled or rejected assertion changes nothing.
            </div>
            {error && <div role="alert" style={{ marginTop: 14, color: NEON.magenta, fontSize: '0.78rem', lineHeight: 1.4 }}>{error}</div>}
            <button type="button" onClick={() => void confirmLockdown()} disabled={busy} style={{ marginTop: 20, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 10, border: `1px solid ${NEON.magenta}`, color: '#F8FAFC', background: busy ? `${NEON.magenta}22` : `${NEON.magenta}16`, padding: '13px 18px', cursor: busy ? 'wait' : 'pointer', fontFamily: "'Orbitron', monospace", fontWeight: 900, letterSpacing: '0.08em' }}>
              <Fingerprint size={18} /> {busy ? 'WAITING FOR BIOMETRIC ASSERTION…' : 'AUTHORIZE & PURGE'}
            </button>
            <div style={{ marginTop: 14, color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem', display: 'flex', gap: 7, alignItems: 'center' }}>
              <Terminal size={12} /> SHA-256 audit record is written before and after the purge.
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const AirGappedLockScreen: React.FC<{ receipt?: { receipt: string; firestorePersisted: boolean; steps: string[] } | null }> = ({ receipt }) => {
  const [reloading, setReloading] = useState(false);
  return (
    <div style={{ minHeight: '100vh', background: '#0B1020', color: '#F8FAFC', display: 'grid', placeItems: 'center', padding: 24, fontFamily: "'Rajdhani', sans-serif" }}>
      <div className="neon-border" style={{ maxWidth: 620, width: '100%', background: 'rgba(8,15,32,0.95)', borderRadius: 20, padding: 34, textAlign: 'center' }}>
        <ShieldAlert size={48} color={NEON.magenta} style={{ filter: `drop-shadow(0 0 16px ${NEON.magenta})` }} />
        <div style={{ marginTop: 18, color: NEON.magenta, fontFamily: "'Orbitron', monospace", fontSize: '1.1rem', fontWeight: 900, letterSpacing: '0.12em' }}>ENCLAVE AIR-GAPPED</div>
        <p style={{ color: NEON.text, lineHeight: 1.65, margin: '16px auto', maxWidth: 490 }}>
          Volatile cryptographic state was purged and the active session was terminated. No network work will resume in this browser until you explicitly reload and authenticate again.
        </p>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: NEON.green, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.72rem', border: `1px solid ${NEON.green}55`, borderRadius: 999, padding: '8px 13px' }}>
          <LockKeyhole size={13} /> HARDENED STATE ACTIVE
        </div>
        {receipt && <div style={{ marginTop: 16, color: NEON.textMuted, fontFamily: "'Share Tech Mono', monospace", fontSize: '0.62rem', lineHeight: 1.6 }}>AUDIT RECEIPT · {receipt.receipt}<br />{receipt.firestorePersisted ? 'FIRESTORE SEALED' : 'LOCAL ONLY · FIRESTORE UNAVAILABLE'} · {receipt.steps.length} STEPS COMPLETED</div>}
        <button type="button" onClick={() => { setReloading(true); window.location.reload(); }} disabled={reloading} style={{ display: 'block', margin: '24px auto 0', border: `1px solid ${NEON.blue}88`, color: NEON.blue, background: `${NEON.blue}12`, borderRadius: 9, padding: '10px 18px', cursor: reloading ? 'wait' : 'pointer', fontFamily: "'Orbitron', monospace", fontSize: '0.65rem', fontWeight: 800 }}>
          {reloading ? 'RELOADING…' : 'RE-ENTER AFTER RELOAD'}
        </button>
      </div>
    </div>
  );
};
