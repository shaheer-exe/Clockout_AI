import { afterEach, describe, expect, it } from "vitest";
import { createCore, type Core } from "../src/runtime/core";
import { applyAction } from "../src/runtime/actions";
import { fullSnapshot, phoneSnapshot } from "../src/runtime/snapshot";
import { createSeed } from "../src/engine/seed";
import type { DemoState } from "../src/engine/types";

const cores: Core[] = [];
const make = (load: () => DemoState | null) => {
  const c = createCore({ where: "a test restart", load, save: () => undefined });
  cores.push(c);
  return c;
};
afterEach(() => cores.splice(0).forEach((c) => c.stop())); // the scheduler timer would keep the test process alive

describe("runtime core: saved state", () => {
  it("starts fresh when nothing was saved", () => {
    expect(make(() => null).state.customers.length).toBeGreaterThan(0);
  });

  it("starts fresh, instead of throwing, when saved data is unusable", () => {
    const broken = [
      { settings: {}, customers: [] },                          // no runs
      { settings: {}, customers: [], runs: "nope" },
      { customers: [], runs: [] },                              // no settings
    ] as unknown as DemoState[];
    for (const b of broken) expect(make(() => b).state.customers.length).toBeGreaterThan(0);
    expect(make(() => { throw new Error("disk error"); }).state.customers.length).toBeGreaterThan(0);
    const badStep = createSeed();
    badStep.runs.push({ id: "r", status: "running" } as unknown as DemoState["runs"][number]); // a run with no steps
    expect(make(() => badStep).state.customers.length).toBeGreaterThan(0);
  });

  it("marks work that was mid-flight as needs_attention, never as done", () => {
    const saved = createSeed();
    saved.runs.push({
      id: "run_x", workflowId: "w", workflowName: "w", trigger: "t", idempotencyKey: "k", input: {}, status: "running", startedAt: saved.now, startedAtMs: 0,
      steps: [{ id: "s1", nodeId: "n1", kind: "action", label: "send", status: "running", items: [], providerResponses: [], attempts: 0, at: saved.now }],
    });
    const run = make(() => saved).state.runs.find((r) => r.id === "run_x")!;
    expect(run.status).toBe("needs_attention");
    expect(run.summary).toContain("a test restart");
    expect(run.steps[0].status).toBe("skipped");
  });
});

describe("runtime core: actions and snapshots", () => {
  it("applies owner actions and returns the same results the server route does", async () => {
    const core = make(() => null);
    expect((await applyAction(core, { action: "smsMode", mode: "permanent_fail" })).status).toBe(200);
    expect(core.state.provider.mode).toBe("permanent_fail");
    expect((await applyAction(core, { action: "installRecipe", recipeId: "nope" })).status).toBe(404);
    const [a, b] = core.state.customers;
    const clash = await applyAction(core, { action: "updateCustomer", id: b.id, phone: a.phone });
    expect(clash.status).toBe(409);
    expect(core.state.customers[1].phone).not.toBe(a.phone);
  });

  it("never sends internal keys or provider records to screens", () => {
    const core = make(() => null);
    const full = fullSnapshot(core);
    expect(Object.keys(full.data)).not.toContain("idempotencyKeys");
    expect(Object.keys(full.data.provider).sort()).toEqual(["mode", "totalApiCalls"]);
    const phone = phoneSnapshot(core);
    expect(Object.keys(phone.customers[0]).sort()).toEqual(["id", "name", "phone", "smsConsent"]);
  });
});
