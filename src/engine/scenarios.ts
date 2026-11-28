// Executable verification scenarios. Each runs the REAL engine against a fresh seed in memory and
// asserts expected outcomes. Used by Vitest (npm test) and by the in-app Test Lab.
import { createSeed } from "./seed";
import { dispatch, memoryCtx, retryRun } from "./runner";
import { CANCELLATION_WORKFLOW, REMINDER_WORKFLOW } from "./recipes";
import type { DemoState, SmsMode } from "./types";

export interface Assertion { label: string; pass: boolean; detail?: string }
export interface ScenarioResult { id: string; name: string; pass: boolean; assertions: Assertion[]; ms: number }

function fresh(mode: SmsMode = "ok") {
  const s = createSeed();
  s.workflows = [{ ...REMINDER_WORKFLOW }, { ...CANCELLATION_WORKFLOW }];
  s.provider.mode = mode;
  return memoryCtx(s);
}

const out = (s: DemoState, kind: string) => s.messages.filter((m) => m.direction === "out" && m.kind === kind);
const eq = (label: string, actual: unknown, expected: unknown): Assertion => ({ label, pass: actual === expected, detail: `expected ${String(expected)}, got ${String(actual)}` });
const ok = (label: string, pass: boolean, detail?: string): Assertion => ({ label, pass, detail });

const SOPHIE_BOOKING = "bkg_7"; // 14:00 Full Colour

export const SCENARIOS: { id: string; name: string; run: () => Promise<Assertion[]> }[] = [
  {
    id: "reminders",
    name: "Reminders reach every eligible customer exactly once",
    run: async () => {
      const ctx = fresh();
      await dispatch(ctx, { type: "clock.tick" });
      const s = ctx.state;
      const reminders = out(s, "reminder");
      const perBooking = new Set(reminders.map((m) => m.bookingId));
      return [
        eq("10 reminders delivered (12 bookings − 1 opted-out − 1 invalid phone)", reminders.filter((m) => m.status === "delivered").length, 10),
        eq("No booking reminded twice", perBooking.size, reminders.length),
        ok("Opted-out customer (Tom) not contacted", !reminders.some((m) => m.customerId === "cus_6")),
        ok("Invalid phone flagged as needs_attention, not success", s.runs.some((r) => r.input.bookingId === "bkg_8" && r.status === "needs_attention")),
        ok("Opt-out run recorded as skipped (respected consent)", s.runs.some((r) => r.input.bookingId === "bkg_4" && r.status === "skipped")),
      ];
    },
  },
  {
    id: "duplicate",
    name: "Duplicate trigger events never double-send",
    run: async () => {
      const ctx = fresh();
      await dispatch(ctx, { type: "clock.tick" });
      const before = out(ctx.state, "reminder").length;
      await dispatch(ctx, { type: "clock.tick" });
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      const offers1 = out(ctx.state, "offer").length;
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      return [
        eq("Second schedule tick sends 0 new reminders", out(ctx.state, "reminder").length, before),
        eq("Replayed cancellation sends 0 new offers", out(ctx.state, "offer").length, offers1),
        ok("Duplicate runs logged as 'duplicate'", ctx.state.runs.filter((r) => r.status === "duplicate").length >= 13),
      ];
    },
  },
  {
    id: "cancellation",
    name: "Cancellation offers slot only to matching, consenting waitlist customers",
    run: async () => {
      const ctx = fresh();
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      const offers = out(ctx.state, "offer");
      const ids = offers.map((m) => m.customerId).sort();
      return [
        eq("2 offers sent", offers.length, 2),
        ok("Offers went to Lucy & Zara (service + time window match)", JSON.stringify(ids) === JSON.stringify(["cus_12", "cus_18"]), ids.join(",")),
        ok("Imogen (matches but no consent) not contacted", !ids.includes("cus_22")),
        ok("Mia (wrong time window) not contacted", !ids.includes("cus_13")),
        ok("All offers verified delivered", offers.every((m) => m.status === "delivered")),
        eq("Recovery run succeeded", ctx.state.runs.find((r) => r.workflowId === "wf_cancel_recovery")?.status, "succeeded"),
      ];
    },
  },
  {
    id: "accept",
    name: "Accepting fills the slot once — no double-booking",
    run: async () => {
      const ctx = fresh();
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      const [o1, o2] = ctx.state.offers;
      await dispatch(ctx, { type: "offer.accepted", offerId: o1.id });
      await dispatch(ctx, { type: "offer.accepted", offerId: o2.id });
      const filled = ctx.state.bookings.filter((b) => b.recoveredFrom === SOPHIE_BOOKING);
      const acceptRuns = ctx.state.runs.filter((r) => r.workflowId === "sys_offer_accept");
      return [
        eq("Exactly 1 booking fills the slot", filled.length, 1),
        eq("Filled by first responder", filled[0]?.customerId, o1.customerId),
        ok("Second acceptance rejected (skipped)", acceptRuns.some((r) => r.status === "skipped")),
        ok("Confirmation SMS verified delivered", out(ctx.state, "confirmation").every((m) => m.status === "delivered") && out(ctx.state, "confirmation").length === 1),
      ];
    },
  },
  {
    id: "transient",
    name: "Transient provider failure → safe retry → verified",
    run: async () => {
      const ctx = fresh("transient_fail");
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      const recs = Object.values(ctx.state.provider.records);
      const run = ctx.state.runs.find((r) => r.workflowId === "wf_cancel_recovery")!;
      return [
        eq("Run succeeded after retries", run.status, "succeeded"),
        eq("Provider holds exactly 1 message per recipient", recs.length, 2),
        ok("Each message took 3 attempts", recs.every((r) => r.attempts === 3)),
      ];
    },
  },
  {
    id: "outage",
    name: "Provider outage is never reported as success",
    run: async () => {
      const ctx = fresh("permanent_fail");
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      const run = ctx.state.runs.find((r) => r.workflowId === "wf_cancel_recovery")!;
      return [
        eq("Run status needs_attention", run.status, "needs_attention"),
        ok("No message marked delivered", !ctx.state.messages.some((m) => m.direction === "out" && m.status === "delivered")),
        ok("Owner alerted", ctx.state.alerts.some((a) => a.level === "error")),
        ok("Retried up to the limit (3×) per message", run.steps.some((s) => s.attempts === 6)),
      ];
    },
  },
  {
    id: "retry",
    name: "Owner retry after outage recovers without double-sending",
    run: async () => {
      const ctx = fresh("permanent_fail");
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      const failed = ctx.state.runs.find((r) => r.workflowId === "wf_cancel_recovery")!;
      ctx.state.provider.mode = "ok";
      await retryRun(ctx, failed.id);
      await retryRun(ctx, failed.id); // a second retry must not resend anything
      const delivered = out(ctx.state, "offer").filter((m) => m.status === "delivered");
      return [
        eq("Original run linked to the successful retry", !!failed.resolvedBy, true),
        eq("Exactly 2 offers delivered (one per customer)", delivered.length, 2),
        eq("Provider holds exactly 2 messages", Object.keys(ctx.state.provider.records).length, 2),
        ok("Second retry skipped by duplicate guard", ctx.state.runs.some((r) => r.trigger.startsWith("Owner retry") && r.status === "skipped")),
      ];
    },
  },
  {
    id: "undelivered",
    name: "Accepted ≠ delivered: carrier rejection is caught",
    run: async () => {
      const ctx = fresh("accepted_not_delivered");
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      const run = ctx.state.runs.find((r) => r.workflowId === "wf_cancel_recovery")!;
      return [
        ok("Provider accepted the requests", run.steps.some((s) => s.status === "accepted")),
        ok("Delivery verification failed", run.steps.some((s) => s.kind === "verify" && s.status === "failed")),
        eq("Run status needs_attention", run.status, "needs_attention"),
      ];
    },
  },
  {
    id: "cancelled-before-reminder",
    name: "Cancelled booking gets no reminder",
    run: async () => {
      const ctx = fresh();
      await dispatch(ctx, { type: "booking.cancelled", bookingId: SOPHIE_BOOKING });
      await dispatch(ctx, { type: "clock.tick" });
      return [
        ok("No reminder for cancelled booking", !out(ctx.state, "reminder").some((m) => m.bookingId === SOPHIE_BOOKING)),
        ok("Run skipped by 'booking still active' check", ctx.state.runs.some((r) => r.input.bookingId === SOPHIE_BOOKING && r.workflowId === "wf_reminders" && r.status === "skipped")),
      ];
    },
  },
];

export async function runAllScenarios(): Promise<ScenarioResult[]> {
  const results: ScenarioResult[] = [];
  for (const sc of SCENARIOS) {
    const t = performance.now();
    let assertions: Assertion[];
    try {
      assertions = await sc.run();
    } catch (e) {
      assertions = [{ label: "Scenario threw", pass: false, detail: String(e) }];
    }
    results.push({ id: sc.id, name: sc.name, assertions, pass: assertions.every((a) => a.pass), ms: Math.round(performance.now() - t) });
  }
  return results;
}
