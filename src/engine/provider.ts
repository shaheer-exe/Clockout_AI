// MOCK SMS provider (stands in for Twilio). Behaviour is explicit and switchable so failures can be demoed.
// It honours idempotency keys provider-side: re-sending the same key never creates a second message.
import type { ProviderState } from "./types";

export type SendResult =
  | { ok: true; providerId: string; httpStatus: 201 | 200; deduped: boolean; status: "queued" }
  | { ok: false; retryable: boolean; httpStatus: number; error: string };

export function providerSend(p: ProviderState, key: string, phone: string): SendResult {
  p.totalApiCalls++;
  const existing = p.records[key];
  if (existing) {
    // Provider-side idempotency: return the original message instead of sending again.
    return { ok: true, providerId: existing.providerId, httpStatus: 200, deduped: true, status: "queued" };
  }
  if (!/^\+44 7\d{3} \d{6}$/.test(phone)) {
    return { ok: false, retryable: false, httpStatus: 400, error: "21211 Invalid 'To' phone number" };
  }
  const n = (p.failedAttempts[key] ?? 0) + 1; // attempts so far for this key
  p.failedAttempts[key] = n;
  if (p.mode === "permanent_fail") {
    return { ok: false, retryable: true, httpStatus: 503, error: "Service Unavailable (provider outage)" };
  }
  if (p.mode === "transient_fail") {
    if (n <= 2) return { ok: false, retryable: true, httpStatus: 503, error: "Service Unavailable (transient)" };
  }
  const providerId = "SM" + hash(key + p.totalApiCalls).slice(0, 12);
  p.records[key] = {
    providerId,
    attempts: n,
    status: "queued",
    outcome: p.mode === "accepted_not_delivered" ? "undelivered" : "delivered",
  };
  return { ok: true, providerId, httpStatus: 201, deduped: false, status: "queued" };
}

/** Delivery-status lookup (stands in for a status callback / GET /Messages/{sid}). */
export function providerStatus(p: ProviderState, key: string) {
  const rec = p.records[key];
  if (!rec) return { found: false as const };
  rec.status = rec.outcome;
  return { found: true as const, providerId: rec.providerId, status: rec.status, errorCode: rec.outcome === "undelivered" ? "30003 Unreachable destination handset" : null };
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0") + ((h * 31) >>> 0).toString(16).padStart(8, "0");
}
