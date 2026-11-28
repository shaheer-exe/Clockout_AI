import { runtime } from "./runtime";
import type { FullSnapshot, LiveMeta, PhoneSnapshot } from "@/lib/live-types";

const RUN_LIMIT = 120;

function meta(): LiveMeta {
  const r = runtime();
  return { version: r.version, busy: r.busy, lastEvent: r.lastEvent, serverTime: Date.now() };
}

export function fullSnapshot(): FullSnapshot {
  const s = runtime().state;
  const { idempotencyKeys: _k, provider, ...rest } = s;
  void _k;
  return {
    view: "full",
    meta: meta(),
    data: { ...rest, runs: s.runs.slice(0, RUN_LIMIT), provider: { mode: provider.mode, totalApiCalls: provider.totalApiCalls } },
  };
}

export function phoneSnapshot(): PhoneSnapshot {
  const s = runtime().state;
  return {
    view: "phone",
    meta: meta(),
    business: s.business.name,
    now: s.now,
    customers: s.customers.map(({ id, name, phone, smsConsent }) => ({ id, name, phone, smsConsent })),
    messages: s.messages,
    offers: s.offers.map(({ id, customerId, status }) => ({ id, customerId, status })),
  };
}
