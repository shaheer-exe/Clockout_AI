import { describe, expect, it } from "vitest";
import { createSeed } from "../src/engine/seed";
import { memoryCtx } from "../src/engine/runner";
import { handleInboundSms } from "../src/engine/inbound";
import { CANCELLATION_WORKFLOW } from "../src/engine/recipes";
import { refuseCrossSite } from "../src/server/guard";

const req = (headers: Record<string, string>) => new Request("http://10.0.0.5:3000/api/actions", { method: "POST", headers });

describe("cross-site guard", () => {
  it("refuses another website, allows same-site and server-to-server callers", () => {
    expect(refuseCrossSite(req({ host: "10.0.0.5:3000", origin: "https://evil.example" }), { json: false })?.status).toBe(403);
    expect(refuseCrossSite(req({ host: "10.0.0.5:3000", origin: "http://10.0.0.5:3000", "content-type": "application/json" }), { json: true })).toBeNull();
    expect(refuseCrossSite(req({ host: "10.0.0.5:3000" }), { json: false })).toBeNull(); // Twilio sends no Origin
  });
  it("requires JSON where asked, so a plain-text cross-site post cannot slip through", () => {
    expect(refuseCrossSite(req({ host: "x", "content-type": "text/plain" }), { json: true })?.status).toBe(415);
  });
});

describe("accepting an offer", () => {
  const cancelled = async () => {
    const s = createSeed();
    s.workflows = [{ ...CANCELLATION_WORKFLOW }];
    const ctx = memoryCtx(s);
    await handleInboundSms(ctx, s.customers.find((c) => c.id === "cus_1")!.phone, "X");
    return ctx;
  };
  const lucy = (ctx: Awaited<ReturnType<typeof cancelled>>) => ctx.state.customers.find((c) => c.id === "cus_12")!;

  it("books nothing after the customer opted out", async () => {
    const ctx = await cancelled();
    lucy(ctx).smsConsent = false;
    await handleInboundSms(ctx, lucy(ctx).phone, "YES");
    expect(ctx.state.bookings.some((b) => b.recoveredFrom === "bkg_7")).toBe(false);
    expect(ctx.state.messages.some((m) => m.kind === "confirmation")).toBe(false);
  });

  it("books nothing once the slot has started, and expires the offer", async () => {
    const ctx = await cancelled();
    ctx.state.now = "2026-12-04T15:00";
    await handleInboundSms(ctx, lucy(ctx).phone, "YES");
    expect(ctx.state.bookings.some((b) => b.recoveredFrom === "bkg_7")).toBe(false);
    expect(ctx.state.offers.find((o) => o.customerId === "cus_12")!.status).toBe("expired");
  });
});
