/**
 * AI Orchestration Plugin
 *
 * Exposes AI layer configuration and policy metadata.
 * Handles no PII — pure model/policy config data.
 */

import type {
  PluginContext,
  PluginManifest,
  SovereignPlugin,
} from '../plugin-contract.ts';

export const aiOrchestrationPlugin: SovereignPlugin = {
  manifest: {
    id: 'ai-orchestration',
    name: 'AI Orchestration',
    version: '1.0.0',
    description:
      'AI layer configuration (Gemini models, RPM cap) and zero-knowledge AI policy.',
    entry: './index.ts',
    capabilities: ['ai.config', 'ai.policy'],
    security: {
      zeroKnowledge: true,
      handlesPii: false,
      requiresSecrets: false,
    },
  } satisfies PluginManifest,

  activate(context: PluginContext): void {
    context.registerTool('ai.config', () => ({
      provider: 'Google Gemini API',
      defaultModel: 'qwen3-vl:4b',
      models: ['qwen3-vl:4b', 'gemma4:12b'],
      rpmCap: 60,
    }));

    context.registerTool('ai.policy', () => ({
      zeroKnowledge: true,
      serverSees: 'ciphertext only',
      remediation: 'fail-closed unless an authenticated transport is supplied',
    }));
  },
};

export default aiOrchestrationPlugin;
