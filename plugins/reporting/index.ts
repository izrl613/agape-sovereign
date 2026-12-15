/**
 * Reporting Plugin
 *
 * Exposes compliance policy metadata and envelope parameters.
 * Handles no PII — pure policy/config data.
 */

import type {
  PluginContext,
  PluginManifest,
  SovereignPlugin,
} from '../plugin-contract.ts';
import { ENVELOPE_PARAMS } from '../../agents/secure/envelope.ts';

export const reportingPlugin: SovereignPlugin = {
  manifest: {
    id: 'reporting',
    name: 'Reporting',
    version: '1.0.0',
    description:
      'Compliance posture (ECRA/GDPR/CCPA, retention, SHA-256 report integrity) and envelope parameters.',
    entry: './index.ts',
    capabilities: ['reporting.policy', 'reporting.params'],
    security: {
      zeroKnowledge: true,
      handlesPii: false,
      requiresSecrets: false,
    },
  } satisfies PluginManifest,

  activate(context: PluginContext): void {
    context.registerTool('reporting.policy', () => ({
      regulations: ['ECRA 2026', 'GDPR', 'CCPA', 'NIST CSF 2.0'],
      retention: '2 years',
      hash: 'SHA-256 fingerprint',
      format: 'PDF',
      signing: 'SHA256',
    }));

    context.registerTool('reporting.params', () => ({
      documentTypes: ['privacy', 'terms'],
      cipher: ENVELOPE_PARAMS.cipher,
      kdf: ENVELOPE_PARAMS.kdf,
      iterations: ENVELOPE_PARAMS.iterations,
    }));
  },
};

export default reportingPlugin;
