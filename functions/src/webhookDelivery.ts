/* eslint-disable require-jsdoc, valid-jsdoc, max-len */
/**
 * Outbound webhook delivery — metadata-only, HMAC-SHA256 signed, retrying.
 *
 * Zero-Knowledge & Zero-Cost mandates:
 *  - Only event type, timestamps, opaque subject hashes, and allowlisted
 *    non-PII metadata ever leave the server. Plaintext, DEKs, recovery codes,
 *    ciphertext, emails, and UIDs are never included.
 *  - Endpoints are registered with the Admin SDK only (Firestore rules
 *    default-deny all client access to webhookEndpoints / webhookDeliveries).
 *  - Delivery rate is hard-capped at 15 requests/minute and every attempt is
 *    audited in Firestore for the free-tier guard.
 */
import {createHash, createHmac, randomBytes, randomUUID, timingSafeEqual} from "node:crypto";
import type {NextFunction, Request, Response, Router} from "express";
import {getApps, initializeApp} from "firebase-admin/app";
import {FieldValue, getFirestore} from "firebase-admin/firestore";

export type WebhookEventType =
  | "auth.passkey.registered"
  | "auth.passkey.verified"
  | "architect.synthesis.completed";

export const WEBHOOK_EVENT_TYPES: readonly WebhookEventType[] = [
  "auth.passkey.registered",
  "auth.passkey.verified",
  "architect.synthesis.completed",
];

export interface WebhookEvent {
  type: WebhookEventType;
  /** Raw uid or opaque id; hashed before delivery, never sent verbatim. */
  subject?: string;
  metadata?: Record<string, unknown>;
  occurredAt?: string;
}

export interface WebhookPayload {
  schemaVersion: 1;
  id: string;
  type: WebhookEventType;
  occurredAt: string;
  subjectHash: string | null;
  metadata: Record<string, string | number | boolean>;
  piiIncluded: false;
}

export interface WebhookEndpoint {
  url: string;
  secret: string;
  events: WebhookEventType[];
  active: boolean;
  description?: string;
  createdAt?: unknown;
}

export interface WebhookDelivery {
  id: string;
  endpointId: string;
  eventId: string;
  eventType: WebhookEventType;
  payload: WebhookPayload;
  attempt: number;
  status: "pending" | "delivered" | "retrying" | "failed";
  httpStatus?: number;
  nextAttemptAt?: number;
  lastError?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

const ALLOWED_METADATA_KEYS = new Set([
  "sha256Id", "receiptCount", "vectorId", "mode", "credentialType",
  "status", "model", "reason",
]);
const MAX_METADATA_VALUE = 256;
const SIG_TOLERANCE_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 6500;
const RETRY_DELAYS_MS = [60_000, 300_000, 900_000]; // 1m, 5m, 15m
const MAX_DELIVERIES_PER_MINUTE = 15;
const deliveryTimestamps: number[] = [];

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Only allowlisted, short, primitive metadata survives sanitization. */
export function sanitizeMetadata(
  metadata: Record<string, unknown> = {},
): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (!ALLOWED_METADATA_KEYS.has(key)) continue;
    if (typeof value === "boolean") {
      clean[key] = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === "string") {
      const trimmed = value.trim();
      // Drop anything that looks like an email, a long token, or free-form text.
      if (!trimmed || trimmed.length > MAX_METADATA_VALUE || /@|[\r\n]/.test(trimmed)) continue;
      clean[key] = trimmed;
    }
  }
  return clean;
}

/** Build the exact metadata-only JSON body delivered to subscribers. */
export function buildWebhookPayload(event: WebhookEvent): WebhookPayload {
  return {
    schemaVersion: 1,
    id: randomUUID(),
    type: event.type,
    occurredAt: event.occurredAt ?? new Date().toISOString(),
    subjectHash: event.subject ? sha256(`agape-webhook-subject::${event.subject}`) : null,
    metadata: sanitizeMetadata(event.metadata),
    piiIncluded: false,
  };
}

/** HMAC-SHA256 signature header over `${timestamp}.${rawBody}`. */
export function signWebhookPayload(
  rawBody: string,
  secret: string,
  timestamp = Math.floor(Date.now() / 1000),
): string {
  const v1 = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

/** Constant-time verification with replay tolerance. */
export function verifyWebhookSignature(
  rawBody: string,
  secret: string,
  header: string,
  nowMs = Date.now(),
): boolean {
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const idx = p.indexOf("=");
      return idx < 0 ? ["", ""] : [p.slice(0, idx).trim(), p.slice(idx + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  const v1 = parts.v1;
  if (!Number.isFinite(t) || !/^[a-f0-9]{64}$/i.test(v1 ?? "")) return false;
  if (Math.abs(nowMs - t * 1000) > SIG_TOLERANCE_MS) return false;
  const expected = createHmac("sha256", secret)
    .update(`${t}.${rawBody}`)
    .digest();
  const actual = Buffer.from(v1, "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Block non-HTTPS and private/loopback/metadata destinations (SSRF guard). */
export function assertSafeWebhookUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid webhook URL.");
  }
  if (url.protocol !== "https:") throw new Error("Webhook URL must use HTTPS.");
  if (url.username || url.password) throw new Error("Webhook URL must not contain credentials.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host === "169.254.169.254" ||
    host.startsWith("10.") ||
    host.startsWith("127.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error("Webhook URL must target a public HTTPS host.");
  }
  return url.toString();
}

export function shouldRetryHttpStatus(status: number): boolean {
  return status === 0 || status === 429 || status >= 500;
}

export function retryDelayMs(attempt: number): number | null {
  return RETRY_DELAYS_MS[attempt] ?? null;
}

function db() {
  if (!getApps().length) initializeApp();
  return getFirestore(getApps()[0], "agape-sovereign");
}

function rateGuard(): boolean {
  const now = Date.now();
  while (deliveryTimestamps.length && now - deliveryTimestamps[0] > 60_000) {
    deliveryTimestamps.shift();
  }
  if (deliveryTimestamps.length >= MAX_DELIVERIES_PER_MINUTE) return false;
  deliveryTimestamps.push(now);
  return true;
}

/** POST a signed payload and record the attempt in Firestore. */
async function deliver(
  delivery: WebhookDelivery,
  endpoint: WebhookEndpoint,
  rawBody: string,
): Promise<void> {
  const store = db();
  if (!rateGuard()) {
    await store.collection("webhookDeliveries").doc(delivery.id).update({
      status: "retrying",
      lastError: "rate_limit_exceeded",
      nextAttemptAt: Date.now() + 60_000,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return;
  }

  let status = 0;
  let error: string | undefined;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(endpoint.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Agape-Event": delivery.eventType,
          "X-Agape-Delivery-Id": delivery.id,
          "X-Agape-Signature": signWebhookPayload(rawBody, endpoint.secret),
          "User-Agent": "AgapeSovereign-Webhook/1.0",
        },
        body: rawBody,
        signal: controller.signal,
      });
      status = res.status;
      await res.arrayBuffer().catch(() => undefined);
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    error = err instanceof Error ? err.message.slice(0, 200) : "network_error";
  }

  const delay = status >= 200 && status < 300 ? null : retryDelayMs(delivery.attempt);
  const nextStatus = status >= 200 && status < 300
    ? "delivered"
    : delay !== null ? "retrying" : "failed";
  await store.collection("webhookDeliveries").doc(delivery.id).update({
    status: nextStatus,
    httpStatus: status,
    attempt: delivery.attempt + 1,
    lastError: status >= 200 && status < 300 ? FieldValue.delete() : (error ?? `http_${status}`),
    ...(delay !== null ? {nextAttemptAt: Date.now() + delay} : {nextAttemptAt: FieldValue.delete()}),
    updatedAt: FieldValue.serverTimestamp(),
  });
}

/** Fan out a metadata-only event to all active endpoints subscribed to its type. */
export async function emitWebhookEvent(event: WebhookEvent): Promise<number> {
  const payload = buildWebhookPayload(event);
  const rawBody = JSON.stringify(payload);
  const snap = await db().collection("webhookEndpoints").where("active", "==", true).get();
  const endpoints = snap.docs
    .map((docSnap) => ({id: docSnap.id, ...(docSnap.data() as WebhookEndpoint)}))
    .filter((ep) => ep.events?.includes(event.type) && ep.url && ep.secret);

  for (const ep of endpoints) {
    const delivery: WebhookDelivery = {
      id: randomUUID(),
      endpointId: ep.id,
      eventId: payload.id,
      eventType: event.type,
      payload,
      attempt: 0,
      status: "pending",
      createdAt: FieldValue.serverTimestamp(),
    };
    await db().collection("webhookDeliveries").doc(delivery.id).set(delivery);
    await deliver(delivery, ep, rawBody);
  }
  return endpoints.length;
}

/** Process due failed deliveries (called by existing scheduled/request paths). */
export async function processWebhookRetries(limit = 10): Promise<number> {
  const now = Date.now();
  const snap = await db().collection("webhookDeliveries")
    .where("status", "==", "retrying")
    .limit(limit)
    .get();
  let processed = 0;
  for (const docSnap of snap.docs) {
    const delivery = docSnap.data() as WebhookDelivery;
    if (typeof delivery.nextAttemptAt === "number" && delivery.nextAttemptAt > now) continue;
    const epSnap = await db().collection("webhookEndpoints").doc(delivery.endpointId).get();
    if (!epSnap.exists) {
      await docSnap.ref.update({
        status: "failed",
        lastError: "endpoint_removed",
        nextAttemptAt: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      continue;
    }
    const endpoint = {id: epSnap.id, ...(epSnap.data() as WebhookEndpoint)};
    if (!endpoint.active) continue;
    await deliver(
      {...delivery, id: docSnap.id, attempt: delivery.attempt + 1},
      endpoint,
      JSON.stringify(delivery.payload),
    );
    processed++;
  }
  return processed;
}

/** Verify a Firebase ID token carries the server-side admin claim. */
async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authorization = req.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({error: "Authentication is required to manage webhooks."});
    return;
  }
  try {
    const {getAuth} = await import("firebase-admin/auth");
    if (!getApps().length) initializeApp();
    const decoded = await getAuth().verifyIdToken(authorization.slice("Bearer ".length));
    if (decoded.admin !== true) {
      res.status(403).json({error: "Admin claim required."});
      return;
    }
    next();
  } catch {
    res.status(401).json({error: "Invalid authentication token."});
  }
}

/** Admin-only endpoint registration (secret is returned once). */
export async function registerWebhookEndpoint(input: {
  url: string;
  events: string[];
  description?: string;
}): Promise<{id: string; url: string; secret: string; events: WebhookEventType[]}> {
  const url = assertSafeWebhookUrl(input.url);
  const events = Array.from(new Set(input.events))
    .filter((e): e is WebhookEventType => (WEBHOOK_EVENT_TYPES as readonly string[]).includes(e));
  if (!events.length) throw new Error("At least one valid event type is required.");
  const secret = randomBytes(32).toString("hex");
  const ref = await db().collection("webhookEndpoints").add({
    url,
    secret,
    events,
    active: true,
    description: typeof input.description === "string" ? input.description.slice(0, 120) : "",
    createdAt: FieldValue.serverTimestamp(),
  });
  return {id: ref.id, url, secret, events};
}

/** Mount admin webhook management routes on an existing Express router. */
export function attachWebhookAdminRoutes(router: Router): void {
  router.get("/webhooks", requireAdmin, async (_req: Request, res: Response) => {
    const snap = await db().collection("webhookEndpoints").get();
    res.json({
      endpoints: snap.docs.map((d) => {
        const ep = d.data() as WebhookEndpoint;
        return {
          id: d.id,
          url: ep.url,
          events: ep.events,
          active: ep.active,
          description: ep.description,
          createdAt: ep.createdAt,
        };
      }),
    });
  });

  router.post("/webhooks", requireAdmin, async (req: Request, res: Response) => {
    try {
      const created = await registerWebhookEndpoint({
        url: String(req.body?.url ?? ""),
        events: Array.isArray(req.body?.events) ? req.body.events.map(String) : [],
        description: req.body?.description,
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : "Invalid webhook registration."});
    }
  });

  router.delete("/webhooks/:id", requireAdmin, async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const ref = db().collection("webhookEndpoints").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({error: "Webhook endpoint not found."});
      return;
    }
    await ref.update({active: false, updatedAt: FieldValue.serverTimestamp()});
    res.json({deleted: true, id});
  });
}
