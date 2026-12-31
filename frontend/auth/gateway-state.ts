/**
 * Independent state model for the Agape Sovereign tri-fold entry gateway.
 *
 * Product invariant:
 *   Google, Passkey (Register), and Anonymous are independent entry paths.
 *   They are not sequential authentication factors.
 *
 * Authentication/session state is deliberately separate from vault readiness.
 */

export type EntryMethod = 'GOOGLE' | 'PASSKEY' | 'ANON';
export type VaultStatus = 'UNINITIALIZED' | 'LOCKED' | 'UNLOCKED' | 'RECOVERY_REQUIRED';
export type SessionStatus = 'SIGNED_OUT' | 'AUTHENTICATING' | 'ACTIVE' | 'EXPIRED' | 'REVOKED';

export interface OAuthReceipt {
  uid: string;
  email: string;
  displayName: string;
  hasDriveScope: boolean;
  isAnonymous: boolean;
  verifiedAt: string;
}

export interface PasskeyAssertionReceipt {
  userId: string;
  email: string;
  credentialId?: string;
  credentialType: 'platform' | 'cross-platform' | 'local-device' | 'unknown';
  mode: 'fido2-assertion' | 'fido2-registration' | 'local-device-key';
  verifiedAt: string;
}

export interface MasterKeyReceipt {
  sovereignId: string;
  algorithm: string;
  isNewEnclave: boolean;
  recoveredFromCode: boolean;
  proofHash: string;
  derivedAt: string;
}

export interface GatewayIdentity {
  subjectId: string;
  email: string;
  entryMethod: EntryMethod;
  isAnonymous: boolean;
  isAdmin: boolean;
  authenticatedAt: string;
}

export interface TriFoldGatewayState {
  /** The selected entry route; null until an entry method is chosen. */
  entryMethod: EntryMethod | null;
  /** Authentication and session lifecycle; independent of vault state. */
  sessionStatus: SessionStatus;
  /** The verified subject for the active session, if any. */
  identity: GatewayIdentity | null;
  /** Provider-specific evidence is optional and never implies another factor. */
  google: OAuthReceipt | null;
  passkey: PasskeyAssertionReceipt | null;
  /** Vault readiness is a separate capability gate after authentication. */
  vaultStatus: VaultStatus;
  masterKey: MasterKeyReceipt | null;
  /** Retained for the existing gateway's motion/accessibility preference. */
  motionPaused: boolean;
}

export function createInitialGatewayState(): TriFoldGatewayState {
  return {
    entryMethod: null,
    sessionStatus: 'SIGNED_OUT',
    identity: null,
    google: null,
    passkey: null,
    vaultStatus: 'UNINITIALIZED',
    masterKey: null,
    motionPaused: false,
  };
}

function assertIdentityMethod(identity: GatewayIdentity, expected: EntryMethod): void {
  if (identity.entryMethod !== expected) {
    throw new Error(`Entry identity method mismatch: expected ${expected}.`);
  }
  if (identity.isAnonymous !== (expected === 'ANON')) {
    throw new Error('Anonymous identity flag does not match the selected entry method.');
  }
  if (!identity.subjectId.trim()) {
    throw new Error('An authenticated entry requires a non-empty subject identifier.');
  }
}

function applyEntry(
  state: TriFoldGatewayState,
  identity: GatewayIdentity,
): TriFoldGatewayState {
  assertIdentityMethod(identity, identity.entryMethod);
  return {
    ...state,
    entryMethod: identity.entryMethod,
    sessionStatus: 'ACTIVE',
    identity,
    // Clear stale evidence from a previous session; a new entry does not
    // inherit credentials or vault unlock state from a different subject.
    google: null,
    passkey: null,
    vaultStatus: 'UNINITIALIZED',
    masterKey: null,
  };
}

/** Complete Google sign-in without requiring a passkey ceremony. */
export function applyGoogleSuccess(
  state: TriFoldGatewayState,
  identity: GatewayIdentity,
  receipt: OAuthReceipt,
): TriFoldGatewayState {
  if (receipt.isAnonymous || receipt.uid !== identity.subjectId) {
    throw new Error('Google receipt does not match the authenticated Google subject.');
  }
  const entered = applyEntry(state, { ...identity, entryMethod: 'GOOGLE', isAnonymous: false });
  return { ...entered, google: receipt };
}

/** Complete passkey registration or assertion without requiring Google OAuth. */
export function applyPasskeySuccess(
  state: TriFoldGatewayState,
  identity: GatewayIdentity,
  receipt: PasskeyAssertionReceipt,
): TriFoldGatewayState {
  if (receipt.userId !== identity.subjectId) {
    throw new Error('Passkey receipt does not match the authenticated passkey subject.');
  }
  const entered = applyEntry(state, { ...identity, entryMethod: 'PASSKEY', isAnonymous: false });
  return { ...entered, passkey: receipt };
}

/** Complete anonymous guest entry without requiring email or passkey enrollment. */
export function applyAnonymousSuccess(
  state: TriFoldGatewayState,
  identity: GatewayIdentity,
): TriFoldGatewayState {
  return applyEntry(state, { ...identity, entryMethod: 'ANON', email: '', isAnonymous: true, isAdmin: false });
}

export function setSessionStatus(
  state: TriFoldGatewayState,
  status: SessionStatus,
): TriFoldGatewayState {
  if (status === 'ACTIVE' && !state.identity) {
    throw new Error('Cannot activate a session without an authenticated identity.');
  }
  if (status === 'SIGNED_OUT' || status === 'EXPIRED' || status === 'REVOKED') {
    return {
      ...createInitialGatewayState(),
      motionPaused: state.motionPaused,
      sessionStatus: status,
    };
  }
  return { ...state, sessionStatus: status };
}

/** Authentication alone never unlocks the encrypted vault. */
export function setVaultStatus(
  state: TriFoldGatewayState,
  status: VaultStatus,
  masterKey: MasterKeyReceipt | null = state.masterKey,
): TriFoldGatewayState {
  if (!state.identity || state.sessionStatus !== 'ACTIVE') {
    throw new Error('Vault state cannot change without an active authenticated session.');
  }
  if (status === 'UNLOCKED' && !masterKey) {
    throw new Error('Vault cannot be marked unlocked without a verified master-key receipt.');
  }
  if (status !== 'UNLOCKED' && status !== 'RECOVERY_REQUIRED' && masterKey) {
    throw new Error('A master-key receipt cannot be retained while the vault is not unlocked.');
  }
  return { ...state, vaultStatus: status, masterKey: status === 'UNLOCKED' ? masterKey : null };
}

export function isAuthenticated(state: TriFoldGatewayState): boolean {
  return state.sessionStatus === 'ACTIVE' && state.identity !== null;
}

export function isEnclaveReady(state: TriFoldGatewayState): boolean {
  return isAuthenticated(state) && state.vaultStatus === 'UNLOCKED' && state.masterKey !== null;
}
