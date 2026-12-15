/**
 * Web App Integration Plugin
 *
 * Exposes sovereign design tokens and app metadata as plugin tools.
 * Handles no PII — pure UI/metadata data.
 */

import type {
  PluginContext,
  PluginManifest,
  SovereignPlugin,
} from '../plugin-contract.ts';
import { SOVEREIGN_PALETTE, NEON } from '../../src/theme/tokens.ts';

export const webappPlugin: SovereignPlugin = {
  manifest: {
    id: 'webapp',
    name: 'Web App Integration',
    version: '1.0.0',
    description:
      'Sovereign design tokens, strict no-grey UI mandate, and app metadata.',
    entry: './index.ts',
    capabilities: ['webapp.theme', 'webapp.info'],
    security: {
      zeroKnowledge: true,
      handlesPii: false,
      requiresSecrets: false,
    },
  } satisfies PluginManifest,

  activate(context: PluginContext): void {
    context.registerTool('webapp.theme', () => ({
      palette: SOVEREIGN_PALETTE,
      neon: NEON,
      mandate: 'Strict No-Grey Mandate: use only the approved neon triad on the Deep Sovereign Dark Blue canvas.',
    }));

    context.registerTool('webapp.info', () => ({
      name: 'agape-sovereign',
      auth: ['WebAuthn/FIDO2 passkeys', 'Google OAuth 2.0'],
      encryption: 'AES-256-GCM client-side (zero-knowledge)',
    }));
  },
};

export default webappPlugin;
