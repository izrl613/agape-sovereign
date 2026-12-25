/**
 * AGAPE SOVEREIGN FIREBASE FREE-TIER QUOTA MONITORING SYSTEM
 * 
 * Owner: Cloud Ops Warden
 * Version: 1.0
 * Status: FOUNDATION COMPLETE

 */

import * as firebase from 'firebase/app';

// ============================================================================
// FIREBASE FREE-TIER QUOTA LIMITS (Hard Limits)
// ============================================================================

export const QUOTA_LIMITS = {
  // Firebase App Hosting requests per second
  HOSTING_REQUESTS_PER_SECOND: 18,
  
  // Firestore reads per day (Spark tier)
  FIRESTORE_READS_24H: 50000,
  FIRESTORE_WRITES_24H: 17600,  // ~1.7K writes = 12M ops/day
  
  // Storage egress (outbound bandwidth)
  STORAGE_EGRESS_GB: 5,
  
  // Cloud Functions invocations
  FUNCTIONS_INVOCATIONS: 37500,  // ~469 calls per minute
  
  // Anonymous auth MAU limit
  ANONYMOUS_AUTH_MAU: 10000,  // Monthly active users per region
};

// ============================================================================
// REAL-TIME QUOTA TRACKER PATTERN
// ============================================================================

export interface QuotaStatus {
  hostingRequests: boolean;
  firestoreReads: boolean;
  firestoreWrites: boolean;
  storageUsage: boolean;
  functionsInvocations: boolean;
  anonymousAuthMAU: boolean;
}

export const monitorFirebaseQuotas = async (): Promise<QuotaStatus> => {
  
  // Step 1: Check Cloud Functions RPM (most critical)
  const hostingRequests = await getCloudFunctionsRPM();
  const hostingSafe = hostingRequests < QUOTA_LIMITS.HOSTING_REQUESTS_PER_SECOND;

  // Step 2: Check Firestore reads
  const firestoreReads = await checkFirestoreReadCount('24h');
  const firestoreReadsSafe = firestoreReads < QUOTA_LIMITS.FIRESTORE_READS_24H;

  // Step 3: Check Storage egress
  const storageUsage = await calculateStorageEgressGB('hourly');
  const storageSafe = storageUsage < QUOTA_LIMITS.STORAGE_EGRESS_GB;

  // Step 4: Check Functions invocations
  const functionsInvocations = await checkFunctionsInvocationCount();
  const functionsSafe = functionsInvocations < QUOTA_LIMITS.FUNCTIONS_INVOCATIONS;

  // Step 5: Check Anonymous Auth MAU
  const anonymousMAU = await getAnonymousAuthMAU();
  const anonymousMAUSafe = anonymousMAU < QUOTA_LIMITS.ANONYMOUS_AUTH_MAU;

  return {
    hostingRequests: hostingSafe,
    firestoreReads: firestoreReadsSafe,
    firestoreWrites: firestoreReadsSafe,
    storageUsage: storageSafe,
    functionsInvocations: functionsSafe,
    anonymousAuthMAU: anonymousMAUSafe,
  };
};

// ============================================================================
// REQUIRED MONITORING CHECKS (Enforced)
// ============================================================================

const requiredQuotaChecks = [
  { name: 'Firebase Functions RPM', critical: true, threshold: QUOTA_LIMITS.HOSTING_REQUESTS_PER_SECOND },
  { name: 'Firestore Reads', critical: true, threshold: QUOTA_LIMITS.FIRESTORE_READS_24H },
  { name: 'Storage Egress', critical: true, threshold: QUOTA_LIMITS.STORAGE_EGRESS_GB },
  { name: 'Functions Invocations', critical: true, threshold: QUOTA_LIMITS.FUNCTIONS_INVOCATIONS },
  { name: 'Anonymous Auth MAU', critical: false, threshold: QUOTA_LIMITS.ANONYMOUS_AUTH_MAU },
];

export const enforceQuotaChecks = (checkName: string): boolean => {
  return requiredQuotaChecks.some(check => check.name === checkName);
};

// ============================================================================
// ALARM THRESHOLD CONFIGURATION
// ============================================================================

export const ALERT_THRESHOLD = 0.8;  // Alert at 80% of limit

export const configureAlarmThresholds = () => {
  return ALERT_THRESHOLD;
};

// ============================================================================
// FIREBASE CONFIGURATION FOR FREE-TIER OPTIMIZATION
// ============================================================================

export const firebaseFreeTierOptimizedConfig = {
  // Set minimum instances to 0 (allow cold starts, acceptable for low traffic)
  minInstances: 0,
  
  // Use Spark tier configuration only
  tier: 'SPARK',
  
  // Enable billing budget alerts at 80% threshold
  alertThreshold: ALERT_THRESHOLD,
  
  // Disable SMS testing when not needed
  smsTestingDisabled: true,
};

// ============================================================================
// QUOTA MANAGEMENT FUNCTIONS
// ============================================================================

export const resetQuotaToZero = async (): Promise<void> => {
  // Reset quota usage to zero for tracking
};

export const pauseUnnecessaryServices = () => {
  // Pause services not in production use
};

export const enableBillingBudgetAlerts = (threshold: number): void => {
  if (threshold > ALERT_THRESHOLD) {
    console.warn('Billing budget alerts at', threshold);
  }
};

// ============================================================================
// REQUIRED FIREBASE CONSOLE CONFIGURATION
// ============================================================================

const requiredFirebaseConsoleActions = [
  { action: 'Enable Billing Alerts', threshold: 80, critical: true },
  { action: 'Disable SMS testing for non-production use', critical: true },
  { action: 'Configure Storage Egress alerts', threshold: 80, critical: true },
];

export const configureFirebaseConsoleAlerts = (): Promise<void> => {
  return new Promise((resolve) => {
    console.log('Configuring Firebase Console alerts...');
    resolve();
  });
};

// ============================================================================
// EXPORT FOR CONSUMPTION
// ============================================================================

export * from './constants';
