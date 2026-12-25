import React, { useState } from 'react';
import { ArrowLeft, Fingerprint, KeyRound, ShieldCheck } from 'lucide-react';
import { useSovereign } from '../context/SovereignContext';
import { GOOGLE_CANCELLED } from '../firebase';
import { FONTS, GRADIENT_BORDER, NEON } from '../theme';

interface LoginPageProps {
  onSuccess?: () => void;
  onNavigateHome?: () => void;
}

type Action = 'google' | 'passkey' | 'register' | 'guest';

const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-2.09-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

function describeError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (msg === GOOGLE_CANCELLED) return 'Google sign-in was cancelled. Nothing was created.';
  if (msg.includes('auth/operation-not-allowed')) {
    return 'This sign-in method is not enabled in Firebase Authentication yet.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    return 'This domain is not authorised for Firebase Auth.';
  }
  return msg || 'Authentication failed. Please retry.';
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess, onNavigateHome }) => {
  const { loginWithGoogle, loginWithPasskey, registerPasskey, loginGuest } = useSovereign();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: Action, fn: () => Promise<unknown>) => {
    setError(null);
    setBusy(action);
    try {
      await fn();
      onSuccess?.();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: `radial-gradient(circle at 50% 0%, ${NEON.blue}18, transparent 55%), ${NEON.bg}`,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: NEON.bgCard,
          border: `1px solid ${NEON.border}`,
          borderRadius: 16,
          padding: '30px 28px 26px',
          boxShadow: `0 0 40px ${NEON.blue}18`,
        }}
      >
        <div style={{ height: 3, borderRadius: 3, background: GRADIENT_BORDER, marginBottom: 24 }} />

        {onNavigateHome && (
          <button
            type="button"
            onClick={onNavigateHome}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'none',
              border: 'none',
              color: NEON.textMuted,
              cursor: 'pointer',
              fontFamily: FONTS.mono,
              fontSize: '0.72rem',
              padding: 0,
              marginBottom: 14,
            }}
          >
            <ArrowLeft size={14} /> HOME
          </button>
        )}

        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <ShieldCheck size={34} color={NEON.blue} style={{ marginBottom: 10 }} />
          <h1 style={{ color: NEON.text, fontFamily: FONTS.orbitron, fontSize: '1.25rem', margin: 0, letterSpacing: '0.08em' }}>
            SOVEREIGN ENCLAVE
          </h1>
          <p style={{ color: NEON.textMuted, fontFamily: FONTS.mono, fontSize: '0.72rem', margin: '8px 0 0' }}>
            Zero-knowledge identity defense · 16 vectors
          </p>
        </div>

        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email (optional for passkey)"
          aria-label="Email address"
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '11px 13px',
            marginBottom: 12,
            borderRadius: 8,
            border: `1px solid ${NEON.border}`,
            background: NEON.surface,
            color: NEON.text,
            fontFamily: FONTS.mono,
            fontSize: '0.82rem',
          }}
        />

        <div style={{ display: 'grid', gap: 10 }}>
          <ActionButton color={NEON.blue} busy={busy === 'google'} disabled={busy !== null}
            onClick={() => void run('google', loginWithGoogle)}>
            <GoogleMark /> Continue with Google
          </ActionButton>

          <ActionButton color={NEON.magenta} busy={busy === 'passkey'} disabled={busy !== null}
            onClick={() => void run('passkey', () => loginWithPasskey(email.trim() || undefined))}>
            <Fingerprint size={16} /> Sign in with Passkey
          </ActionButton>

          {email.trim() && (
            <ActionButton color={NEON.orange} busy={busy === 'register'} disabled={busy !== null}
              onClick={() => void run('register', () => registerPasskey(email.trim()))}>
              <KeyRound size={15} /> Register Passkey for {email.trim()}
            </ActionButton>
          )}

          <ActionButton color={NEON.textMuted} busy={busy === 'guest'} disabled={busy !== null}
            onClick={() => void run('guest', loginGuest)}>
            Continue as Guest
          </ActionButton>
        </div>

        {error && (
          <div role="alert" style={{
            marginTop: 16,
            padding: '10px 12px',
            borderRadius: 8,
            border: `1px solid ${NEON.orange}66`,
            color: NEON.orange,
            fontFamily: FONTS.mono,
            fontSize: '0.74rem',
            lineHeight: 1.5,
          }}>
            {error}
          </div>
        )}

        <p style={{ margin: '22px 0 0', textAlign: 'center', color: NEON.textMuted, fontFamily: FONTS.mono, fontSize: '0.66rem' }}>
          Your keys stay on this device · no plaintext leaves the enclave
        </p>
      </div>
    </div>
  );
};

const ActionButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { color: string; busy: boolean }> =
  ({ color, busy, children, ...rest }) => (
    <button
      type="button"
      {...rest}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 9,
        width: '100%',
        padding: '12px 14px',
        borderRadius: 8,
        border: `1px solid ${color}66`,
        background: `${color}12`,
        color,
        fontFamily: FONTS.orbitron,
        fontSize: '0.7rem',
        fontWeight: 700,
        cursor: rest.disabled ? 'wait' : 'pointer',
        opacity: rest.disabled && !busy ? 0.45 : 1,
      }}
    >
      {busy ? 'WORKING…' : children}
    </button>
  );
