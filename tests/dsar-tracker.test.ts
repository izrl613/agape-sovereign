// @vitest-environment node
/**
 * Automated DSAR & GDPR Article 17 Response Tracker verification.
 *
 * Exercises statutory compliance deadline monitoring (30d GDPR / 45d CCPA),
 * zero-PII signed response receipt binding, automated lapse escalation notices,
 * and fail-closed SHA-256 hash-chain verification on Penal Enforcement Logs.
 */
import { describe, expect, it } from 'vitest';
import {
  computeDeadlineMetrics,
  createBrokerDispatch,
  emptyDsarTrackerState,
  evaluateComplianceDeadlines,
  recordSignedResponseReceipt,
  statutoryPenalProfile,
  statutoryWindowDays,
  summarizeDsarState,
  syncDispatchesFromModuleReceipts,
  triggerManualEscalation,
  verifyPenalLogChain,
} from '../frontend/services/dsarTrackerService';
import type { ModuleReceipt } from '../frontend/services/moduleAgents';
import { sha256Hex } from '../frontend/services/sha256Vault';

const SOVEREIGN_ID = 'a'.repeat(64);
const DAY_MS = 86_400_000;

describe('dsarTrackerService', () => {
  it('applies 30-day GDPR Art. 17 and 45-day CCPA statutory windows and penal profiles', () => {
    expect(statutoryWindowDays('GDPR Article 17 (EU/UK)')).toBe(30);
    expect(statutoryWindowDays('CCPA §1798.105 (California)')).toBe(45);
    expect(statutoryWindowDays('General Deletion Request')).toBe(30);

    const gdpr = statutoryPenalProfile('GDPR Article 17 (EU/UK)');
    expect(gdpr.authority).toContain('GDPR Art. 77');
    expect(gdpr.penaltyCeiling).toContain('Art. 83(5)(b)');

    const ccpa = statutoryPenalProfile('CCPA §1798.105 (California)');
    expect(ccpa.authority).toContain('CPPA');
    expect(ccpa.penaltyCeiling).toContain('1798.155');
  });

  it('tracks PENDING_RESPONSE -> DUE_SOON -> automatic LAPSED escalation with hash-chained penal log', async () => {
    const baseTime = new Date('2026-10-01T12:00:00.000Z');
    const created = await createBrokerDispatch(emptyDsarTrackerState(), {
      broker: 'Acxiom',
      statute: 'GDPR Article 17 (EU/UK)',
      sovereignId: SOVEREIGN_ID,
      dispatchedAt: baseTime.toISOString(),
      now: baseTime,
    });

    expect(created.dispatch.status).toBe('PENDING_RESPONSE');
    expect(created.dispatch.statutoryDays).toBe(30);
    expect(created.newlyEscalatedCount).toBe(0);

    // 25 days later (5 days left <= 7d window) -> DUE_SOON
    const day25 = new Date(baseTime.getTime() + 25 * DAY_MS);
    const dueSoonMetrics = computeDeadlineMetrics(created.dispatch, day25.getTime());
    expect(dueSoonMetrics.computedStatus).toBe('DUE_SOON');
    expect(dueSoonMetrics.daysRemaining).toBe(5);
    expect(dueSoonMetrics.daysOverdue).toBe(0);

    // 33 days later (3 days past 30d deadline) -> auto escalation + penal log
    const day33 = new Date(baseTime.getTime() + 33 * DAY_MS);
    const lapsedSweep = await evaluateComplianceDeadlines(created.state, SOVEREIGN_ID, day33);
    expect(lapsedSweep.newlyEscalatedCount).toBe(1);
    expect(lapsedSweep.lapsedCount).toBe(1);
    expect(lapsedSweep.state.dispatches[0].status).toBe('ESCALATED');
    expect(lapsedSweep.state.penalLogs).toHaveLength(1);

    const log = lapsedSweep.state.penalLogs[0];
    expect(log.broker).toBe('Acxiom');
    expect(log.daysOverdue).toBe(3);
    expect(log.triggerMode).toBe('AUTO_DEADLINE_LAPSE');
    expect(log.noticeSha256).toBe(await sha256Hex(log.escalationNoticeText));
    expect(log.escalationNoticeText).toContain(SOVEREIGN_ID);
    expect(log.escalationNoticeText).toContain('GDPR Art. 83(5)(b)');

    // Second sweep must be idempotent and not duplicate the penal log
    const repeatSweep = await evaluateComplianceDeadlines(lapsedSweep.state, SOVEREIGN_ID, day33);
    expect(repeatSweep.newlyEscalatedCount).toBe(0);
    expect(repeatSweep.state.penalLogs).toHaveLength(1);
  });

  it('records zero-PII signed response receipts and challenges exemption refusals', async () => {
    const baseTime = new Date('2026-11-01T12:00:00.000Z');
    const d1 = await createBrokerDispatch(emptyDsarTrackerState(), {
      broker: 'Spokeo',
      statute: 'CCPA §1798.105 (California)',
      sovereignId: SOVEREIGN_ID,
      dispatchedAt: baseTime.toISOString(),
      now: baseTime,
    });
    const d2 = await createBrokerDispatch(d1.state, {
      broker: 'LexisNexis',
      statute: 'GDPR Article 17 (EU/UK)',
      sovereignId: SOVEREIGN_ID,
      dispatchedAt: baseTime.toISOString(),
      now: baseTime,
    });

    const rawEvidence = 'DKIM-Signature: v=1; a=rsa-sha256; subject-secret-pii-do-not-store';
    const compliant = await recordSignedResponseReceipt(d2.state, {
      dispatchId: d1.dispatch.id,
      sovereignId: SOVEREIGN_ID,
      responderRef: 'DPO-SPOKEO-2026-441',
      outcome: 'ERASURE_CONFIRMED',
      rawReceiptEvidence: rawEvidence,
      notes: 'Confirmed suppression',
      now: new Date(baseTime.getTime() + 5 * DAY_MS),
    });

    expect(compliant.escalationTriggered).toBe(false);
    expect(compliant.receipt.payloadDigest).toBe(await sha256Hex(rawEvidence));
    // Raw evidence string must never appear in the serialized signed receipt
    expect(JSON.stringify(compliant.receipt)).not.toContain('subject-secret-pii-do-not-store');
    expect(
      compliant.state.dispatches.find((d) => d.id === d1.dispatch.id)?.status,
    ).toBe('COMPLIANT_RECEIPT_RECORDED');

    const refused = await recordSignedResponseReceipt(compliant.state, {
      dispatchId: d2.dispatch.id,
      sovereignId: SOVEREIGN_ID,
      responderRef: 'LN-EXEMPT-99',
      outcome: 'REFUSED_EXEMPTION_CLAIMED',
      rawReceiptEvidence: 'Controller cited Art. 17(3) public interest exemption',
      now: new Date(baseTime.getTime() + 6 * DAY_MS),
    });

    expect(refused.escalationTriggered).toBe(true);
    expect(refused.state.penalLogs).toHaveLength(1);
    expect(refused.state.penalLogs[0].triggerMode).toBe('EXEMPTION_CHALLENGE');
    expect(
      refused.state.dispatches.find((d) => d.id === d2.dispatch.id)?.status,
    ).toBe('ESCALATED');

    const summary = summarizeDsarState(refused.state);
    expect(summary).toEqual({
      total: 2,
      active: 0,
      dueSoon: 0,
      lapsedOrEscalated: 1,
      compliant: 1,
      penalLogs: 1,
    });
  });

  it('verifies multi-entry penal log hash chains and fails closed on tampering', async () => {
    const t0 = new Date('2026-09-01T12:00:00.000Z');
    const now = new Date('2026-10-15T12:00:00.000Z'); // 44d later -> GDPR lapsed

    const d1 = await createBrokerDispatch(emptyDsarTrackerState(), {
      broker: 'Whitepages',
      statute: 'GDPR Article 17 (EU/UK)',
      sovereignId: SOVEREIGN_ID,
      dispatchedAt: t0.toISOString(),
      now,
    });
    const d2 = await createBrokerDispatch(d1.state, {
      broker: 'LiveRamp',
      statute: 'CCPA §1798.105 (California)',
      sovereignId: SOVEREIGN_ID,
      dispatchedAt: new Date('2026-10-10T12:00:00.000Z').toISOString(),
      now,
    });
    const escalated = await triggerManualEscalation(d2.state, d2.dispatch.id, SOVEREIGN_ID, now);

    expect(escalated.state.penalLogs).toHaveLength(2);
    const validResult = await verifyPenalLogChain(escalated.state.penalLogs);
    expect(validResult).toEqual({ valid: true, checkedCount: 2 });

    // Tamper with notice text on newest entry -> fails closed
    const tamperedNotice = escalated.state.penalLogs.map((entry, idx) =>
      idx === 0 ? { ...entry, escalationNoticeText: `${entry.escalationNoticeText}\nTAMPERED` } : entry,
    );
    const invalidNotice = await verifyPenalLogChain(tamperedNotice);
    expect(invalidNotice.valid).toBe(false);
    expect(invalidNotice.brokenLogId).toBe(escalated.state.penalLogs[0].logId);

    // Tamper with chainHash -> fails closed
    const tamperedChain = escalated.state.penalLogs.map((entry, idx) =>
      idx === 1 ? { ...entry, chainHash: 'f'.repeat(64) } : entry,
    );
    const invalidChain = await verifyPenalLogChain(tamperedChain);
    expect(invalidChain.valid).toBe(false);
    expect(invalidChain.brokenLogId).toBe(escalated.state.penalLogs[1].logId);
  });

  it('syncs Privacy Reclaim module receipts into dispatches without duplicating', async () => {
    const sealedAt = '2026-09-01T12:00:00.000Z';
    const now = new Date('2026-10-20T12:00:00.000Z');
    const receipts: ModuleReceipt[] = [
      {
        moduleId: 'privacy_reclaim',
        moduleName: 'Privacy Reclaim',
        sha256Id: 'c'.repeat(64),
        sovereignId: SOVEREIGN_ID,
        ciphertext: 'enc',
        iv: 'iv',
        fieldKeys: ['broker', 'statute'],
        verification: {
          status: 'ARTEFACT_GENERATED',
          source: 'On-device document generation',
          detail: 'Erasure letter generated',
          findings: [
            { label: 'Target Broker', value: 'Experian Marketing' },
            { label: 'Statutory Basis', value: 'GDPR Article 17 (EU/UK)' },
          ],
          checkedAt: sealedAt,
        },
        sealedAt,
        storage: 'LOCAL_ONLY',
      },
      {
        moduleId: 'communication',
        moduleName: 'Communication',
        sha256Id: 'd'.repeat(64),
        sovereignId: SOVEREIGN_ID,
        ciphertext: 'enc',
        iv: 'iv',
        fieldKeys: ['email'],
        verification: {
          status: 'CHECKED_NO_MATCH',
          source: 'XposedOrNot',
          detail: 'No match',
          findings: [],
          checkedAt: sealedAt,
        },
        sealedAt,
        storage: 'LOCAL_ONLY',
      },
    ];

    const firstSync = await syncDispatchesFromModuleReceipts(
      emptyDsarTrackerState(),
      receipts,
      {},
      SOVEREIGN_ID,
      now,
    );
    expect(firstSync.importedCount).toBe(1);
    expect(firstSync.newlyEscalatedCount).toBe(1);
    expect(firstSync.state.dispatches[0].broker).toBe('Experian Marketing');
    expect(firstSync.state.dispatches[0].status).toBe('ESCALATED');

    const secondSync = await syncDispatchesFromModuleReceipts(
      firstSync.state,
      receipts,
      {},
      SOVEREIGN_ID,
      now,
    );
    expect(secondSync.importedCount).toBe(0);
    expect(secondSync.state.dispatches).toHaveLength(1);
  });
});
