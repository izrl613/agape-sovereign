import { collection, getDocs, setDoc, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { sha256Hex } from './sha256Vault';
import { recordSecurityAudit } from './securityOperationsService';

export type DsarStatus = 'DISPATCHED' | 'RESPONDED' | 'ESCALATED';

export interface DsarRequest {
  id: string;
  broker: string;
  jurisdiction: string;
  dispatchedAt: string;
  deadlineAt: string;
  status: DsarStatus;
  dispatchReceipt: string;
  responseReceipt?: string;
  escalationReceipt?: string;
  escalatedAt?: string;
}

const localKey = (uid: string) => `agape-dsar-requests::${uid}`;

export async function loadDsarRequests(uid: string): Promise<DsarRequest[]> {
  try {
    const snapshot = await getDocs(collection(db, 'users', uid, 'dsarRequests'));
    if (snapshot.size > 0) {
      const requests = snapshot.docs.map((item) => item.data() as DsarRequest);
      localStorage.setItem(localKey(uid), JSON.stringify(requests));
      return requests;
    }
  } catch {
    // Fall back to the local signed-request index.
  }
  try {
    const raw = localStorage.getItem(localKey(uid));
    return raw ? JSON.parse(raw) as DsarRequest[] : [];
  } catch {
    return [];
  }
}

async function persist(uid: string, request: DsarRequest): Promise<boolean> {
  const current = await loadDsarRequests(uid);
  const next = [...current.filter((item) => item.id !== request.id), request];
  try {
    localStorage.setItem(localKey(uid), JSON.stringify(next));
  } catch {
    // Firestore can still be authoritative.
  }
  try {
    await setDoc(doc(db, 'users', uid, 'dsarRequests', request.id), request);
    return true;
  } catch {
    return false;
  }
}

export async function createDsarRequest(params: {
  uid: string;
  broker: string;
  jurisdiction: string;
  dispatchedAt: string;
  deadlineAt: string;
}): Promise<{ request: DsarRequest; firestorePersisted: boolean }> {
  const id = `DSAR-${(await sha256Hex(`${params.uid}:${params.broker}:${params.dispatchedAt}`)).slice(0, 16).toUpperCase()}`;
  const dispatchReceipt = await sha256Hex(`${id}:${params.deadlineAt}:ARTICLE_17_ERASURE`);
  const request: DsarRequest = {
    id,
    broker: params.broker.trim().slice(0, 120),
    jurisdiction: params.jurisdiction.trim().slice(0, 80),
    dispatchedAt: params.dispatchedAt,
    deadlineAt: params.deadlineAt,
    status: 'DISPATCHED',
    dispatchReceipt,
  };
  const firestorePersisted = await persist(params.uid, request);
  await recordSecurityAudit(params.uid, 'DSAR_DISPATCHED', {
    requestId: request.id,
    brokerHash: await sha256Hex(request.broker),
    deadlineAt: request.deadlineAt,
  });
  return { request, firestorePersisted };
}

export async function signDsarResponse(uid: string, request: DsarRequest): Promise<{ request: DsarRequest; firestorePersisted: boolean }> {
  const responseReceipt = await sha256Hex(`${request.id}:${request.broker}:SIGNED_RESPONSE:${new Date().toISOString()}`);
  const next: DsarRequest = { ...request, status: 'RESPONDED', responseReceipt };
  const firestorePersisted = await persist(uid, next);
  await recordSecurityAudit(uid, 'DSAR_RESPONSE_SIGNED', {
    requestId: request.id,
    responseReceipt,
  });
  return { request: next, firestorePersisted };
}

export async function escalateOverdueDsar(uid: string, request: DsarRequest): Promise<{ request: DsarRequest; firestorePersisted: boolean }> {
  const escalatedAt = new Date().toISOString();
  const escalationReceipt = await sha256Hex(`${request.id}:ESCALATION:${escalatedAt}`);
  const next: DsarRequest = { ...request, status: 'ESCALATED', escalatedAt, escalationReceipt };
  const firestorePersisted = await persist(uid, next);
  await recordSecurityAudit(uid, 'DSAR_ESCALATED', {
    requestId: request.id,
    escalationReceipt,
    enforcementLog: 'STATUTORY_DEADLINE_LAPSED',
  });
  return { request: next, firestorePersisted };
}
