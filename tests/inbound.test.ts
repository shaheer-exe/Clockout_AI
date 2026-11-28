import { describe, expect, it } from "vitest";
import { createSeed } from "../src/engine/seed";
import { dispatch, memoryCtx } from "../src/engine/runner";
import { classify, handleInboundSms } from "../src/engine/inbound";
import { CANCELLATION_WORKFLOW, REMINDER_WORKFLOW } from "../src/engine/recipes";

function setup() {
  const s = createSeed();
  s.workflows = [{ ...REMINDER_WORKFLOW }, { ...CANCELLATION_WORKFLOW }];
  return memoryCtx(s);
}
const phoneOf = (ctx: ReturnType<typeof setup>, id: string) => ctx.state.customers.find((c) => c.id === id)!.phone;

describe("inbound SMS", () => {
  it("classifies common replies", () => {
    expect(classify("yes!")).toBe("accept_offer");
    expect(classify("yes please!")).toBe("unrecognised");
    expect(classify(" Y ")).toBe("accept_offer");
    expect(classify("c")).toBe("confirm");
    expect(classify("X")).toBe("cancel");
    expect(classify("Stop")).toBe("opt_out");
    expect(classify("can I move to 3pm?")).toBe("unrecognised");
  });

  it("X from a booked customer cancels their booking and starts waitlist recovery", async () => {
    const ctx = setup();
    const r = await handleInboundSms(ctx, phoneOf(ctx, "cus_1"), "X");
    expect(r.intent).toBe("cancel");
    expect(ctx.state.bookings.find((b) => b.id === "bkg_7")!.status).toBe("cancelled");
    expect(ctx.state.messages.filter((m) => m.kind === "offer" && m.status === "delivered")).toHaveLength(2);
  });

  it("YES accepts the customer's open offer and fills the slot", async () => {
    const ctx = setup();
    await handleInboundSms(ctx, phoneOf(ctx, "cus_1"), "X");
    await handleInboundSms(ctx, phoneOf(ctx, "cus_12"), "yes");
    const filled = ctx.state.bookings.filter((b) => b.recoveredFrom === "bkg_7");
    expect(filled).toHaveLength(1);
    expect(filled[0].customerId).toBe("cus_12");
  });

  it("STOP withdraws consent so the next reminder is not sent", async () => {
    const ctx = setup();
    await handleInboundSms(ctx, phoneOf(ctx, "cus_2"), "STOP");
    expect(ctx.state.customers.find((c) => c.id === "cus_2")!.smsConsent).toBe(false);
    await dispatch(ctx, { type: "clock.tick" });
    expect(ctx.state.messages.some((m) => m.direction === "out" && m.customerId === "cus_2")).toBe(false);
  });

  it("unknown numbers and free text alert the owner instead of guessing", async () => {
    const ctx = setup();
    const unknown = await handleInboundSms(ctx, "+44 7999 000000", "YES");
    expect(unknown.intent).toBe("unknown_sender");
    const free = await handleInboundSms(ctx, phoneOf(ctx, "cus_3"), "Can I bring my daughter?");
    expect(free.intent).toBe("unrecognised");
    expect(ctx.state.alerts.length).toBeGreaterThanOrEqual(2);
    expect(ctx.state.bookings.every((b) => b.status !== "cancelled")).toBe(true);
  });
});
