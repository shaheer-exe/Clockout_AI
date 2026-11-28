// Projections of the runtime state that are sent to screens. Shared by the server (SSE) and the browser demo.
import type { Core } from "./core";
import type { FullSnapshot, LiveMeta, PhoneSnapshot } from "@/lib/live-types";

const RUN_LIMIT = 120;

function meta(core: Core): LiveMeta {
  return { version: core.version, busy: core.busy, lastEvent: core.lastEvent, serverTime: Date.now() };
}

export function fullSnapshot(core: Core): FullSnapshot {
  const s = core.state;
  const { idempotencyKeys: _k, provider, ...rest } = s;
  void _k;
  return {
    view: "full",
    meta: meta(core),
    data: { ...rest, runs: s.runs.slice(0, RUN_LIMIT), provider: { mode: provider.mode, totalApiCalls: provider.totalApiCalls } },
  };
}

export function phoneSnapshot(core: Core): PhoneSnapshot {
  const s = core.state;
  return {
    view: "phone",
    meta: meta(core),
    business: s.business.name,
    now: s.now,
    customers: s.customers.map(({ id, name, phone, smsConsent }) => ({ id, name, phone, smsConsent })),
    messages: s.messages,
    offers: s.offers.map(({ id, customerId, status }) => ({ id, customerId, status })),
  };
}
