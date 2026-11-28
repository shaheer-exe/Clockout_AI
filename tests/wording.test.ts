import { describe, expect, it } from "vitest";
import { createSeed } from "../src/engine/seed";
import { dispatch, memoryCtx } from "../src/engine/runner";
import { REMINDER_WORKFLOW } from "../src/engine/recipes";
import { lintWorkflow } from "../src/engine/catalog";

describe("message wording and model output limits", () => {
  it("names the real day instead of always saying tomorrow", async () => {
    const s = createSeed();
    const booking = s.bookings.find((b) => b.id === "bkg_1")!;
    booking.start = `${new Date(Date.parse(`${s.now.slice(0, 10)}T12:00`) + 3 * 86_400_000).toISOString().slice(0, 10)}T09:00`;
    s.workflows = [{ ...REMINDER_WORKFLOW, nodes: REMINDER_WORKFLOW.nodes.map((n) => (n.hours ? { ...n, hours: 96 } : n)) }];
    const ctx = memoryCtx(s);
    await dispatch(ctx, { type: "clock.tick" });
    const text = ctx.state.messages.find((m) => m.bookingId === "bkg_1" && m.kind === "reminder")!.body;
    expect(text).not.toContain("tomorrow");
    expect(text).toMatch(/(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) \d/);
    const tomorrowText = ctx.state.messages.find((m) => m.bookingId === "bkg_2" && m.kind === "reminder")!.body;
    expect(tomorrowText).toContain("tomorrow at 09:30");
  });

  it("keeps AI-supplied lead time and recipient limits in a sane range", () => {
    const wf = (hours: number, max: number) =>
      lintWorkflow({ name: "x", description: "x", nodes: [
        { type: "trigger.booking_cancelled", label: "t", hours, template: null, max: null },
        { type: "find.waitlist_matches", label: "f", hours: null, template: null, max },
      ] }, 0, "2026-12-03T19:00").workflow;
    expect(wf(0, 1000).nodes[1].max).toBe(5);
    expect(wf(0, 0).nodes[1].max).toBe(1);
    const reminder = lintWorkflow({ name: "x", description: "x", nodes: [{ type: "trigger.before_appointment", label: "t", hours: 99999, template: null, max: null }] }, 0, "2026-12-03T19:00").workflow;
    expect(reminder.nodes[0].hours).toBe(168);
  });
});

describe("what counts as a reply keyword", () => {
  it("only acts when the whole message is the keyword", async () => {
    const { classify } = await import("../src/engine/inbound");
    for (const text of ["Can't wait for tomorrow!", "Book me in for Friday", "End of the month works", "Yes please", "x marks the spot", "C u there"])
      expect(classify(text), text).toBe("unrecognised");
    for (const [text, intent] of [["YES", "accept_offer"], [" y! ", "accept_offer"], ["c", "confirm"], ["X.", "cancel"], ["Stop", "opt_out"], ["start", "opt_in"]] as const)
      expect(classify(text), text).toBe(intent);
  });

  it("matches the AI draft's text to its trigger", () => {
    const wf = lintWorkflow({ name: "x", description: "x", nodes: [
      { type: "trigger.before_appointment", label: "t", hours: 24, template: null, max: null },
      { type: "find.waitlist_matches", label: "f", hours: null, template: null, max: 3 },
      { type: "action.send_sms", label: "s", hours: null, template: "offer", max: null },
    ] }, 0, "2026-12-03T19:00");
    expect(wf.workflow.nodes.some((n) => n.type === "find.waitlist_matches")).toBe(false);
    expect(wf.workflow.nodes.find((n) => n.type === "action.send_sms")!.template).toBe("reminder");
    expect(wf.fixes.join(" ")).toContain("fit the trigger");
  });
});
