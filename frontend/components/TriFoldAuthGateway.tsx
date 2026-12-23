import React, { useEffect, useId, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Fingerprint,
  KeyRound,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useSovereign } from '../context/SovereignContext';
import { GOOGLE_CANCELLED } from '../firebase';
import { PasskeyService, type WebAuthnCapabilities } from '../auth/passkey-service';
import './TriFoldAuthGateway.css';

export type AuthFold = 'GOOGLE' | 'PASSKEY' | 'ANON';

interface TriFoldAuthGatewayProps {
  initialFold?: AuthFold;
  onSuccess?: () => void;
  onNavigateHome?: () => void;
}

const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

export const TriFoldAuthGateway: React.FC<TriFoldAuthGatewayProps> = ({
  initialFold = 'GOOGLE',
  onSuccess,
  onNavigateHome,
}) => {
  const { loginWithGoogle, loginWithPasskey, registerPasskey, loginGuest } = useSovereign();

  const [activeFold, setActiveFold] = useState<AuthFold>(initialFold);
  const [busyFold, setBusyFold] = useState<AuthFold | 'PASSKEY_REGISTER' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string>(
    'Tri-fold authentication gateway ready.',
  );
  const [isIncognito, setIsIncognito] = useState(false);

  // Passkey WebAuthn + Registration state
  const [capabilities, setCapabilities] = useState<WebAuthnCapabilities | null>(null);
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [passkeyEmail, setPasskeyEmail] = useState('');

  const emailInputId = useId();

  useEffect(() => {
    PasskeyService.getCapabilities().then(setCapabilities).catch(() => undefined);
    try {
      if ('storage' in navigator && 'estimate' in navigator.storage) {
        navigator.storage.estimate().then((estimate) => {
          if (estimate.quota && estimate.quota < 120_000_000) {
            setIsIncognito(true);
          }
        }).catch(() => undefined);
      }
    } catch {
      // Ignore storage estimate errors in restricted contexts
    }
  }, []);

  const selectFold = (fold: AuthFold) => {
    setActiveFold(fold);
    setErrorMsg(null);
    const labels: Record<AuthFold, string> = {
      GOOGLE: 'Fold 01: Google Sign-In selected.',
      PASSKEY: 'Fold 02: Passkey WebAuthn selected.',
      ANON: 'Fold 03: Anonymous Login selected.',
    };
    setAnnouncement(labels[fold]);
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setBusyFold('GOOGLE');
    setAnnouncement('Connecting to Google OAuth via Firebase Auth…');
    try {
      await loginWithGoogle();
      setAnnouncement('Google Sign-In verified. Entering Sovereign Enclave.');
      onSuccess?.();
    } catch (err) {
      if (err === GOOGLE_CANCELLED) {
        setAnnouncement('Google Sign-In cancelled.');
        return;
      }
      const message = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setErrorMsg(message);
      setAnnouncement(`Google Sign-In error: ${message}`);
    } finally {
      setBusyFold(null);
    }
  };

  const handlePasskeySignIn = async () => {
    setErrorMsg(null);
    setBusyFold('PASSKEY');
    setAnnouncement('Requesting WebAuthn passkey assertion…');
    try {
      await loginWithPasskey();
      setAnnouncement('Passkey verified. Entering Sovereign Enclave.');
      onSuccess?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Passkey authentication failed.';
      setErrorMsg(message);
      setAnnouncement(`Passkey error: ${message}`);
    } finally {
      setBusyFold(null);
    }
  };

  const handlePasskeyRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passkeyEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setErrorMsg('Enter a valid email address to register a WebAuthn passkey.');
      return;
    }
    setErrorMsg(null);
    setBusyFold('PASSKEY_REGISTER');
    setAnnouncement('Creating new WebAuthn passkey credential…');
    try {
      await registerPasskey(trimmed);
      setAnnouncement('Passkey registered and verified. Entering Sovereign Enclave.');
      onSuccess?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Passkey registration failed.';
      setErrorMsg(message);
      setAnnouncement(`Passkey registration error: ${message}`);
    } finally {
      setBusyFold(null);
    }
  };

  const handleAnonymousLogin = async () => {
    setErrorMsg(null);
    setBusyFold('ANON');
    setAnnouncement('Initializing ephemeral anonymous Firebase session…');
    try {
      await loginGuest();
      setAnnouncement('Anonymous session active. Entering Sovereign Enclave.');
      onSuccess?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Anonymous login failed.';
      setErrorMsg(message);
      setAnnouncement(`Anonymous login error: ${message}`);
    } finally {
      setBusyFold(null);
    }
  };

  const isBusy = busyFold !== null;
  const webauthnSupported = capabilities?.supported ?? true;

  return (
    <div className="trifold-root">
      <div className="trifold-bg-grid" aria-hidden="true" />
      <div className="sr-only" aria-live="polite">{announcement}</div>

      <header className="trifold-header">
        <div className="trifold-brand">
          <ShieldCheck size={20} className="trifold-brand-icon" />
          <span>AGAPE SOVEREIGN // TRI-FOLD AUTH</span>
        </div>
        {onNavigateHome && (
          <button
            type="button"
            className="trifold-back-btn"
            onClick={onNavigateHome}
            disabled={isBusy}
          >
            <ArrowLeft size={15} />
            <span>Back to Home</span>
          </button>
        )}
      </header>

      <main className="trifold-stage">
        <div className="trifold-intro">
          <h1>Choose Your Sovereign Entry</h1>
          <p>
            Zero-knowledge authentication powered by Firebase Auth, Google OAuth, and hardware-backed WebAuthn passkeys.
          </p>
        </div>

        {isIncognito && (
          <div className="trifold-notice" role="status">
            <AlertTriangle size={16} />
            <span>
              Private/Incognito window detected. Ephemeral Anonymous Login works seamlessly; persistent passkeys require standard storage.
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="trifold-error" role="alert">
            <AlertTriangle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="trifold-panels" role="tablist" aria-label="Authentication methods">
          {/* FOLD 01: GOOGLE SIGN-IN */}
          <section
            className={`trifold-panel fold-google ${activeFold === 'GOOGLE' ? 'is-active' : ''}`}
            onClick={() => selectFold('GOOGLE')}
          >
            <div className="fold-top">
              <span className="fold-index">FOLD 01</span>
              <span className="fold-badge">FIREBASE + OAUTH</span>
            </div>
            <div className="fold-icon-wrap">
              <GoogleMark />
            </div>
            <h2>Google Sign-In</h2>
            <p className="fold-desc">
              Authenticate with your Google account via Firebase OAuth 2.0. Your session is isolated with client-side AES-256-GCM encryption.
            </p>
            <div className="fold-actions">
              <button
                type="button"
                className="fold-primary-btn btn-google"
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  selectFold('GOOGLE');
                  handleGoogleSignIn();
                }}
              >
                <GoogleMark />
                <span>{busyFold === 'GOOGLE' ? 'Signing in with Google…' : 'Continue with Google'}</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </section>

          {/* FOLD 02: PASSKEY WEBAUTHN + REGISTRATION */}
          <section
            className={`trifold-panel fold-passkey ${activeFold === 'PASSKEY' ? 'is-active' : ''}`}
            onClick={() => selectFold('PASSKEY')}
          >
            <div className="fold-top">
              <span className="fold-index">FOLD 02</span>
              <span className="fold-badge">WEBAUTHN / FIDO2</span>
            </div>
            <div className="fold-icon-wrap">
              <Fingerprint size={22} />
            </div>
            <h2>Passkey WebAuthn</h2>
            <p className="fold-desc">
              Sign in with Touch ID, Face ID, or a hardware security key—or register a new passkey bound to your device.
            </p>

            {!webauthnSupported && (
              <div className="fold-warn">
                <AlertTriangle size={14} />
                <span>WebAuthn is not supported in this browser context.</span>
              </div>
            )}

            <div className="fold-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="fold-primary-btn btn-passkey"
                disabled={isBusy || !webauthnSupported}
                onClick={() => {
                  selectFold('PASSKEY');
                  handlePasskeySignIn();
                }}
              >
                <KeyRound size={16} />
                <span>{busyFold === 'PASSKEY' ? 'Verifying Passkey…' : 'Sign In with Passkey'}</span>
                <ArrowRight size={16} />
              </button>

              <button
                type="button"
                className="fold-secondary-btn"
                disabled={isBusy || !webauthnSupported}
                onClick={() => {
                  selectFold('PASSKEY');
                  setShowRegisterForm((prev) => !prev);
                }}
              >
                <Sparkles size={14} />
                <span>{showRegisterForm ? 'Hide Passkey Registration' : 'Register New Passkey'}</span>
              </button>

              {showRegisterForm && (
                <form className="passkey-register-form" onSubmit={handlePasskeyRegister}>
                  <label htmlFor={emailInputId}>Account Email for Passkey</label>
                  <input
                    id={emailInputId}
                    type="email"
                    value={passkeyEmail}
                    onChange={(e) => setPasskeyEmail(e.target.value)}
                    placeholder="you@domain.com"
                    autoComplete="username webauthn"
                    disabled={isBusy}
                    required
                  />
                  <button
                    type="submit"
                    className="fold-primary-btn btn-register"
                    disabled={isBusy}
                  >
                    <CheckCircle2 size={15} />
                    <span>
                      {busyFold === 'PASSKEY_REGISTER' ? 'Registering Passkey…' : 'Create & Bind Passkey'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          </section>

          {/* FOLD 03: ANONYMOUS LOGIN */}
          <section
            className={`trifold-panel fold-anon ${activeFold === 'ANON' ? 'is-active' : ''}`}
            onClick={() => selectFold('ANON')}
          >
            <div className="fold-top">
              <span className="fold-index">FOLD 03</span>
              <span className="fold-badge">EPHEMERAL / ZERO-PII</span>
            </div>
            <div className="fold-icon-wrap">
              <EyeOff size={22} />
            </div>
            <h2>Anonymous Login</h2>
            <p className="fold-desc">
              Enter immediately with a Firebase Anonymous session. Zero email, zero OAuth profile, and local-only cryptographic state.
            </p>
            <div className="fold-actions">
              <button
                type="button"
                className="fold-primary-btn btn-anon"
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  selectFold('ANON');
                  handleAnonymousLogin();
                }}
              >
                <EyeOff size={16} />
                <span>{busyFold === 'ANON' ? 'Starting Anonymous Session…' : 'Enter Anonymously'}</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
