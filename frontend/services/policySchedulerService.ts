import { collection, getDocs, setDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { sha256Hex } from './sha256Vault';
import { recordSecurityAudit, executePolicyNuke } from './securityOperationsService';
import type { ModuleReceipt } from './moduleAgents';

export type PolicyTrigger = 'LEAK_COUNT' | 'SENSITIVE_FILE';
export type PolicyAction = 'NUKE' | 'KNOX';

export interface PolicyRule {
  id: string;
  name: string;
  trigger: PolicyTrigger;
  threshold: number;
  action: PolicyAction;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyRun {
  id: string;
  ruleId: string;
  action: PolicyAction;
  trigger: PolicyTrigger;
  subjectHash: string;
  receipt: string;
  executedAt: string;
  firestorePersisted: boolean;
}

export async function persistKnoxedFile(file: File, dek: CryptoKey): Promise<{ subjectHash: string; bytes: number }> {
  const plaintext = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', plaintext);
  const subjectHash = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, dek, plaintext);
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('agape-sovereign-policy', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('knoxedFiles')) request.result.createObjectStore('knoxedFiles', { keyPath: 'subjectHash' });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const transaction = request.result.transaction('knoxedFiles', 'readwrite');
      transaction.objectStore('knoxedFiles').put({ subjectHash, iv: Array.from(iv), ciphertext, bytes: file.size, createdAt: new Date().toISOString() });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    };
  });
  return { subjectHash, bytes: file.size };
}

const localKey = (uid: string) => `agape-policy-rules::${uid}`;

export async function loadPolicyRules(uid: string): Promise<PolicyRule[]> {
  try {
    const snapshot = await getDocs(collection(db, 'users', uid, 'policyRules'));
    if (snapshot.size > 0) {
      const rules = snapshot.docs.map((item) => item.data() as PolicyRule);
      localStorage.setItem(localKey(uid), JSON.stringify(rules));
      return rules;
    }
  } catch {
    // Local rules remain available when Firestore is offline or rules are old.
  }
  try {
    const raw = localStorage.getItem(localKey(uid));
    return raw ? JSON.parse(raw) as PolicyRule[] : [];
  } catch {
    return [];
  }
}

export async function savePolicyRule(uid: string, rule: PolicyRule): Promise<boolean> {
  const current = await loadPolicyRules(uid);
  const next = [...current.filter((item) => item.id !== rule.id), rule];
  try {
    localStorage.setItem(localKey(uid), JSON.stringify(next));
  } catch {
    // Continue to Firestore when local storage is disabled.
  }
  try {
    await setDoc(doc(db, 'users', uid, 'policyRules', rule.id), rule);
    await recordSecurityAudit(uid, 'POLICY_RULE_SAVED', {
      ruleId: rule.id,
      trigger: rule.trigger,
      action: rule.action,
      enabled: rule.enabled,
    });
    return true;
  } catch {
    return false;
  }
}

export function receiptLeakCount(receipts: ModuleReceipt[]): number {
  return receipts.filter((receipt) => receipt.verification.status === 'MATCH_FOUND').length;
}

export async function runPolicyEvaluation(params: {
  uid: string;
  rules: PolicyRule[];
  receipts: ModuleReceipt[];
}): Promise<PolicyRun[]> {
  const leakCount = receiptLeakCount(params.receipts);
  const runs: PolicyRun[] = [];
  for (const rule of params.rules.filter((item) => item.enabled && item.trigger === 'LEAK_COUNT')) {
    if (leakCount < rule.threshold) continue;
    const subjectHash = await sha256Hex(`${params.uid}:${rule.id}:${leakCount}`);
    const audit = rule.action === 'NUKE'
      ? await executePolicyNuke(params.uid)
      : await recordSecurityAudit(params.uid, 'POLICY_ACTION_EXECUTED', {
        action: 'KNOX',
        ruleId: rule.id,
        subjectHash,
        note: 'KNOX action requires a client-side file handoff; no plaintext was uploaded.',
      });
    runs.push({
      id: `${rule.id}-${subjectHash.slice(0, 12)}`,
      ruleId: rule.id,
      action: rule.action,
      trigger: rule.trigger,
      subjectHash,
      receipt: audit.receipt,
      executedAt: new Date().toISOString(),
      firestorePersisted: audit.firestorePersisted,
    });
  }
  return runs;
}
