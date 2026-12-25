// @vitest-environment node
import {describe, it, expect} from "vitest";
import {
  assertSafeWebhookUrl,
  buildWebhookPayload,
  retryDelayMs,
  sanitizeMetadata,
  shouldRetryHttpStatus,
  signWebhookPayload,
  verifyWebhookSignature,
} from "../functions/src/webhookDelivery";

describe("Outbound Webhook Delivery — Zero-Knowledge & Signing", () => {
  it("delivers metadata only: no email, uid, plaintext, or ciphertext", () => {
    const payload = buildWebhookPayload({
      type: "auth.passkey.verified",
      subject: "victim-uid",
      metadata: {
        email: "victim@sovereign.nyc",
        plaintext: "secret password",
        ciphertext: "AES-GCM-ciphertext",
        receiptCount: 16,
        sha256Id: "A".repeat(64),
        mode: "fido2-assertion",
      },
    });
    const body = JSON.stringify(payload);
    expect(body).not.toContain("victim@sovereign.nyc");
    expect(body).not.toContain("victim-uid");
    expect(body).not.toContain("secret password");
    expect(body).not.toContain("AES-GCM-ciphertext");
    expect(payload.piiIncluded).toBe(false);
    expect(payload.subjectHash).toMatch(/^[a-f0-9]{64}$/);
    expect(payload.subjectHash).not.toContain("victim-uid");
    expect(payload.metadata).toEqual({
      receiptCount: 16,
      sha256Id: "A".repeat(64),
      mode: "fido2-assertion",
    });
  });

  it("strips email-like values even under allowlisted keys", () => {
    expect(sanitizeMetadata({reason: "contact me@evil.com"})).toEqual({});
    expect(sanitizeMetadata({sha256Id: "x".repeat(300)})).toEqual({});
  });

  it("signs and verifies payloads in constant time and rejects tampering/replay", () => {
    const secret = "test-secret";
    const raw = JSON.stringify({type: "auth.passkey.verified", metadata: {mode: "fido2-assertion"}});
    const now = 1_800_000_000_000;
    const header = signWebhookPayload(raw, secret, Math.floor(now / 1000));
    expect(verifyWebhookSignature(raw, secret, header, now)).toBe(true);
    expect(verifyWebhookSignature(raw + " ", secret, header, now)).toBe(false);
    expect(verifyWebhookSignature(raw, "wrong-secret", header, now)).toBe(false);
    expect(verifyWebhookSignature(raw, secret, header, now + 6 * 60_000)).toBe(false);
    expect(verifyWebhookSignature(raw, secret, "malformed", now)).toBe(false);
  });

  it("blocks non-HTTPS, credentialed, loopback, and metadata endpoints", () => {
    expect(assertSafeWebhookUrl("https://hooks.example.com/agape")).toBe("https://hooks.example.com/agape");
    for (const bad of [
      "http://hooks.example.com",
      "https://user:pass@hooks.example.com",
      "https://localhost/ingest",
      "https://127.0.0.1/ingest",
      "https://10.0.0.5/ingest",
      "https://192.168.1.10/ingest",
      "https://172.16.0.1/ingest",
      "https://169.254.169.254/latest/meta-data",
      "https://service.internal/ingest",
      "not-a-url",
    ]) {
      expect(() => assertSafeWebhookUrl(bad)).toThrow();
    }
  });

  it("uses bounded exponential retry delays", () => {
    expect(shouldRetryHttpStatus(0)).toBe(true);
    expect(shouldRetryHttpStatus(429)).toBe(true);
    expect(shouldRetryHttpStatus(503)).toBe(true);
    expect(shouldRetryHttpStatus(400)).toBe(false);
    expect(shouldRetryHttpStatus(200)).toBe(false);
    expect(retryDelayMs(0)).toBe(60_000);
    expect(retryDelayMs(1)).toBe(300_000);
    expect(retryDelayMs(2)).toBe(900_000);
    expect(retryDelayMs(3)).toBeNull();
  });
});
