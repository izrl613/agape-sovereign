/**
 * Agape Sovereign — consent-gated identity intelligence pipeline.
 * This module deliberately separates captured input, provider evidence,
 * Architect AI narrative, user approval, and PDF publication.
 */
import { generateSHA256, decryptClientSide } from "../utils/crypto";

export const REPORT_MODULES = [
  { id:"email", vector:"V-01", label:"Email Breach Scanner", provider:"XposedOrNot", purpose:"Check an email address against a public breach index." },
  { id:"social", vector:"V-02", label:"Social Media Footprint", provider:"GitHub public API", purpose:"Resolve a public GitHub username only." },
  { id:"device", vector:"V-03", label:"Device File Scan", provider:"On-device", purpose:"Review user-supplied device and file-security notes." },
  { id:"mobile", vector:"V-04", label:"Mobile Security Layer", provider:"WebAuthn capability", purpose:"Review passkey readiness without collecting biometric material." },
  { id:"deepweb", vector:"V-05", label:"Deep Web Exposure", provider:"Not connected", purpose:"Await a vetted provider integration." },
  { id:"broker", vector:"V-06", label:"Data Broker Removal", provider:"Manual/provider workflow", purpose:"Prepare removal requests; do not claim deletion without broker receipts." },
  { id:"password", vector:"V-07", label:"Password Vault Analysis", provider:"HIBP range API (optional)", purpose:"Never transmit or retain a raw password; use a k-anonymity range flow only." },
  { id:"location", vector:"V-08", label:"Location Data Footprint", provider:"On-device", purpose:"Review permissions and user-provided metadata." },
  { id:"browser", vector:"V-09", label:"Browser & Cookie Tracker", provider:"On-device", purpose:"Review browser privacy settings without persistent fingerprinting." },
  { id:"financial", vector:"V-10", label:"Financial Identity Exposure", provider:"Not connected", purpose:"No financial-account data is sent without a vetted OAuth integration." },
  { id:"medical", vector:"V-11", label:"Medical Data Footprint", provider:"Not connected", purpose:"Sensitive health information remains excluded from AI/provider payloads." },
  { id:"biometric", vector:"V-12", label:"Voice & Biometric Data", provider:"On-device", purpose:"Never collect or upload biometric templates or raw recordings." },
  { id:"iot", vector:"V-13", label:"IoT & Smart Device Scan", provider:"On-device", purpose:"Review local network posture without probing third-party networks." },
  { id:"cloud", vector:"V-14", label:"Cloud Storage Exposure", provider:"OAuth required", purpose:"Requires scoped, revocable provider authorization." },
  { id:"darkweb", vector:"V-15", label:"Dark Web Monitoring", provider:"Not connected", purpose:"Requires a lawful, contracted intelligence provider." },
  { id:"behavioral", vector:"V-16", label:"Behavioral Profile Analysis", provider:"On-device", purpose:"Review tracking exposure; avoid sensitive-trait inference." },
] as const;

export type ReportModuleId = typeof REPORT_MODULES[number]["id"];
export type EvidenceStatus = "NOT_RUN" | "PROVIDER_RESPONSE" | "ERROR" | "MANUAL_ONLY" | "NOT_PROVIDED";
export interface ModuleEvidence {
  moduleId: ReportModuleId;
  status: EvidenceStatus;
  provider: string;
  checkedAt?: string;
  sourceUrl?: string;
  summary: string;
  evidenceHash?: string;
}
export interface CapturedModule {
  moduleId: ReportModuleId;
  vector: string;
  label: string;
  accounts: string[];
  inputHash: string;
}
export interface PipelineSnapshot {
  capturedAt: string;
  modules: CapturedModule[];
  evidence: ModuleEvidence[];
  architectSummary: string;
  userApproved: boolean;
  approvedAt?: string;
  reportHash?: string;
}

export async function loadCapturedModules(uid: string): Promise<CapturedModule[]> {
  if (typeof localStorage === "undefined") return [];
  const raw = localStorage.getItem(`module_data_active_${uid}`);
  if (!raw) return [];
  const stored = JSON.parse(raw) as { data?: Record<string,string>; hashes?: Record<string,string> };
  const rows: CapturedModule[] = [];
  for (const module of REPORT_MODULES) {
    const encrypted = stored.data?.[module.id];
    if (!encrypted) continue;
    let plaintext = "";
    try { plaintext = await decryptClientSide(encrypted, uid); } catch { continue; }
    const accounts = plaintext.split(/\\r?\\n/).map(v => v.trim()).filter(Boolean);
    if (!accounts.length || accounts.every(v => v === "SEALED_DEFAULT")) continue;
    rows.push({
      moduleId: module.id,
      vector: module.vector,
      label: module.label,
      accounts,
      inputHash: stored.hashes?.[`${module.id}Hash`] || await generateSHA256(plaintext),
    });
  }
  return rows;
}

/** Only runs public lookups explicitly selected by the user. Never treats HTTP success as proof of account ownership. */
export async function runApprovedPublicChecks(
  modules: CapturedModule[],
  approved: { email: boolean; github: boolean },
): Promise<ModuleEvidence[]> {
  const evidence: ModuleEvidence[] = [];
  const emailModule = modules.find(m => m.moduleId === "email");
  if (approved.email && emailModule) {
    for (const email of emailModule.accounts) {
      try {
        const response = await fetch(`https://api.xposedornot.com/v1/check-email/${encodeURIComponent(email)}`, {
          headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10000),
        });
        const summary = response.status === 404
          ? "Provider returned HTTP 404 (no matching record reported by this endpoint at check time); this is not proof that the address has never been exposed."
          : response.ok
            ? "Provider returned a matching response. Review provider details and source freshness; this is not proof of account ownership."
            : `Provider returned HTTP ${response.status}; result is inconclusive.`;
        const evidenceHash = await generateSHA256(JSON.stringify({ provider:"XposedOrNot", status:response.status, summary, checkedAt:new Date().toISOString() }));
        evidence.push({ moduleId:"email", status:response.ok || response.status === 404 ? "PROVIDER_RESPONSE" : "ERROR", provider:"XposedOrNot public endpoint", checkedAt:new Date().toISOString(), sourceUrl:"https://xposedornot.com/", summary, evidenceHash });
      } catch {
        evidence.push({ moduleId:"email", status:"ERROR", provider:"XposedOrNot public endpoint", checkedAt:new Date().toISOString(), summary:"Lookup failed or timed out. No conclusion can be drawn." });
      }
    }
  }
  const social = modules.find(m => m.moduleId === "social");
  if (approved.github && social) {
    for (const raw of social.accounts) {
      const handle = raw.replace(/^@/,"").trim();
      if (!/^[a-zA-Z0-9-]{1,39}$/.test(handle)) {
        evidence.push({ moduleId:"social", status:"ERROR", provider:"GitHub public API", summary:"Input was not a valid GitHub username; no lookup performed." });
        continue;
      }
      try {
        const response = await fetch(`https://api.github.com/users/${encodeURIComponent(handle)}`, {
          headers:{Accept:"application/vnd.github+json"}, cache:"no-store", signal:AbortSignal.timeout(10000),
        });
        const data = response.ok ? await response.json() : null;
        const summary = response.ok
          ? `Public GitHub profile endpoint responded for the supplied handle. Public repositories: ${Number(data?.public_repos)||0}; followers: ${Number(data?.followers)||0}. This does not establish identity ownership.`
          : response.status === 404 ? "GitHub returned no public profile for this handle at check time." : `GitHub returned HTTP ${response.status}; result is inconclusive.`;
        evidence.push({ moduleId:"social", status:response.ok || response.status===404 ? "PROVIDER_RESPONSE":"ERROR", provider:"GitHub public API", checkedAt:new Date().toISOString(), sourceUrl:"https://api.github.com/", summary, evidenceHash:await generateSHA256(summary) });
      } catch {
        evidence.push({ moduleId:"social", status:"ERROR", provider:"GitHub public API", checkedAt:new Date().toISOString(), summary:"Lookup failed or timed out. No conclusion can be drawn." });
      }
    }
  }
  for (const m of modules) {
    if ((m.moduleId === "email" && approved.email) || (m.moduleId === "social" && approved.github)) continue;
    evidence.push({ moduleId:m.moduleId, status:"MANUAL_ONLY", provider:"No external provider invoked", summary:"Captured locally. External verification was not authorized or is not integrated." });
  }
  return evidence;
}

export function buildArchitectContext(modules: CapturedModule[], evidence: ModuleEvidence[]) {
  // Do not send raw identifiers, account values, secrets, or sensitive health/financial/biometric inputs to the LLM.
  const safeModules = modules.map(m => ({ vector:m.vector, label:m.label, accountCount:m.accounts.length, inputHash:m.inputHash }));
  const safeEvidence = evidence.map(e => ({ moduleId:e.moduleId, status:e.status, provider:e.provider, summary:e.summary, evidenceHash:e.evidenceHash }));
  return JSON.stringify({ modules:safeModules, evidence:safeEvidence, instruction:"Summarize only supplied facts. Distinguish provider responses from verified identity facts. Do not infer missing data or claim a breach/removal without evidence." });
}

export function reportReadiness(modules: CapturedModule[], evidence: ModuleEvidence[]) {
  return {
    capturedModules: modules.length,
    totalModules: REPORT_MODULES.length,
    evidenceItems: evidence.length,
    canPublish: modules.length > 0 && evidence.length > 0,
    gaps: REPORT_MODULES.filter(m => !modules.some(x => x.moduleId === m.id)).map(m => m.label),
  };
}
