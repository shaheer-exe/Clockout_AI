// Workflow execution engine.
// Rule: a run is only "succeeded" when every required check passed AND every outbound message was
// verified as delivered. "Attempted" and "accepted by provider" are recorded but never count as done.
import { providerSend, providerStatus } from "./provider";
import { addMinutes, fmtTime } from "./time";
export { addMinutes, fmtTime };
import type {
  Booking, DemoState, DomainEvent, Run, RunStatus, Step, StepItem, StepStatus, WfNode, Workflow,
} from "./types";

export interface EngineCtx {
  get(): DemoState;
  update(fn: (d: DemoState) => void): void;
  pace(ms: number): Promise<void>;
}

const MAX_ATTEMPTS = 3;
export const PHONE_RE = /^\+44 7\d{3} \d{6}$/;

interface Target {
  customerId: string;
  bookingId?: string;
  waitlistId?: string;
  offerId?: string;
}

interface RunCtx {
  runId: string;
  bookingId?: string; // triggering booking (reminder) or cancelled booking (recovery)
  targets: Target[];
  messageKeys: string[]; // provider idempotency keys sent in this run
  stopped?: { status: RunStatus; reason: string };
}

// ---------------- helpers ----------------

function nid(d: DemoState, prefix: string) {
  return `${prefix}_${(d.seq++).toString().padStart(4, "0")}`;
}


const kindOf = (t: WfNode["type"]): Step["kind"] =>
  t.startsWith("trigger") ? "trigger" : t.startsWith("check") ? "check" : t.startsWith("find") ? "find" : t.startsWith("verify") ? "verify" : "action";

function patchStep(ctx: EngineCtx, runId: string, idx: number, patch: Partial<Step>) {
  ctx.update((d) => {
    const run = d.runs.find((r) => r.id === runId);
    if (!run) return;
    run.steps[idx] = { ...run.steps[idx], ...patch, at: d.now };
  });
}

function setItems(ctx: EngineCtx, runId: string, idx: number, items: StepItem[]) {
  patchStep(ctx, runId, idx, { items: items.map((i) => ({ ...i })) });
}

function alert(d: DemoState, level: "info" | "warning" | "error" | "success", title: string, body: string, runId?: string) {
  d.alerts.unshift({ id: nid(d, "alr"), level, title, body, runId, at: d.now, read: false });
}

function names(d: DemoState) {
  const c = (id: string) => d.customers.find((x) => x.id === id)!;
  const s = (id: string) => d.services.find((x) => x.id === id)!;
  const st = (id: string) => d.staff.find((x) => x.id === id)!;
  return { c, s, st };
}

function msgKey(template: string, slotOrBookingId: string, customerId: string) {
  return `${template}:${slotOrBookingId}:${customerId}`;
}

/** "today", "tomorrow" or the weekday and date, worked out from the booking and the current time. */
function dayWord(startIso: string, nowIso: string) {
  const days = Math.round((Date.parse(`${startIso.slice(0, 10)}T12:00`) - Date.parse(`${nowIso.slice(0, 10)}T12:00`)) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return new Date(startIso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
}

function composeBody(d: DemoState, template: "reminder" | "offer" | "confirmation", t: Target, slot: Booking) {
  const { c, s, st } = names(d);
  const first = c(t.customerId).name.split(" ")[0];
  const when = `${dayWord(slot.start, d.now)} at ${fmtTime(slot.start)}`;
  if (template === "reminder")
    return `Hi ${first}, reminder: your ${s(slot.serviceId).name} with ${st(slot.staffId).name} at ${d.business.name} is ${when}. Reply C to confirm or X to cancel.`;
  if (template === "offer")
    return `Hi ${first}, good news! A ${s(slot.serviceId).name} slot just opened ${when} with ${st(slot.staffId).name} (£${s(slot.serviceId).price}). You're on our waitlist — reply YES to grab it. First to reply gets it.`;
  return `You're booked, ${first}! ${s(slot.serviceId).name} ${when} with ${st(slot.staffId).name}. See you then.`;
}

// ---------------- SMS send with retry + idempotency ----------------

async function sendOne(
  ctx: EngineCtx, runId: string, stepIdx: number, items: StepItem[], itemIdx: number,
  key: string, customerId: string, phone: string, body: string, kind: "reminder" | "offer" | "confirmation",
  extra: { bookingId?: string; offerId?: string },
): Promise<boolean> {
  let messageId = "";
  ctx.update((d) => {
    messageId = nid(d, "msg");
    d.messages.push({ id: messageId, customerId, phone, body, kind, direction: "out", status: "attempted", idempotencyKey: key, at: d.now, ...extra });
  });
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    items[itemIdx] = { ...items[itemIdx], status: "attempted", detail: `Attempt ${attempt}: POST /Messages (key ${key})` };
    setItems(ctx, runId, stepIdx, items);
    await ctx.pace(350);
    let res!: ReturnType<typeof providerSend>;
    ctx.update((d) => {
      res = providerSend(d.provider, key, phone);
      const run = d.runs.find((r) => r.id === runId)!;
      run.steps[stepIdx].providerResponses.push({ attempt, key, ...res });
      run.steps[stepIdx].attempts += 1;
    });
    if (res.ok) {
      ctx.update((d) => {
        const m = d.messages.find((x) => x.id === messageId)!;
        m.status = "accepted";
        m.providerId = res.ok ? res.providerId : undefined;
      });
      items[itemIdx] = { ...items[itemIdx], status: "accepted", detail: `HTTP ${res.httpStatus} accepted · ${res.providerId}${res.deduped ? " (deduped by provider)" : ""}${attempt > 1 ? ` · after ${attempt} attempts` : ""}` };
      setItems(ctx, runId, stepIdx, items);
      return true;
    }
    if (!res.retryable || attempt === MAX_ATTEMPTS) {
      ctx.update((d) => {
        d.messages.find((x) => x.id === messageId)!.status = "failed";
      });
      items[itemIdx] = { ...items[itemIdx], status: "failed", detail: `HTTP ${res.httpStatus} ${res.error} · gave up after ${attempt} attempt${attempt > 1 ? "s" : ""}` };
      setItems(ctx, runId, stepIdx, items);
      return false;
    }
    items[itemIdx] = { ...items[itemIdx], status: "retrying", detail: `HTTP ${res.httpStatus} ${res.error} · retrying with the same idempotency key` };
    setItems(ctx, runId, stepIdx, items);
    await ctx.pace(500 * attempt);
  }
  return false;
}

async function verifyDelivery(ctx: EngineCtx, runId: string, stepIdx: number, keys: string[]) {
  const d0 = ctx.get();
  const items: StepItem[] = keys.map((k) => {
    const m = d0.messages.find((x) => x.idempotencyKey === k && x.direction === "out")!;
    return { label: names(d0).c(m.customerId).name, status: "running" as StepStatus, detail: "Awaiting delivery receipt…" };
  });
  patchStep(ctx, runId, stepIdx, { status: "running", items });
  await ctx.pace(700);
  let allOk = true;
  keys.forEach((k, i) => {
    ctx.update((d) => {
      const msgs = d.messages.filter((x) => x.idempotencyKey === k && x.direction === "out");
      const m = msgs[msgs.length - 1];
      if (m.status === "failed") {
        items[i] = { ...items[i], status: "failed", detail: "Never accepted by provider — not delivered" };
        allOk = false;
        return;
      }
      const st = providerStatus(d.provider, k);
      if (st.found && st.status === "delivered") {
        m.status = "delivered";
        items[i] = { ...items[i], status: "verified", detail: `Delivered ✓ (${st.providerId})` };
      } else {
        m.status = "undelivered";
        items[i] = { ...items[i], status: "failed", detail: st.found ? `Accepted but NOT delivered: ${st.errorCode}` : "No provider record" };
        allOk = false;
      }
    });
  });
  patchStep(ctx, runId, stepIdx, { status: allOk ? "verified" : "failed", items, detail: allOk ? `${keys.length}/${keys.length} delivered` : "Delivery could not be verified" });
  return allOk;
}

// ---------------- node handlers ----------------

type Handler = (ctx: EngineCtx, rc: RunCtx, node: WfNode, idx: number) => Promise<void>;

const handlers: Record<WfNode["type"], Handler> = {
  "trigger.before_appointment": async (ctx, rc, node, idx) => {
    const d = ctx.get();
    const b = d.bookings.find((x) => x.id === rc.bookingId)!;
    const { c, s } = names(d);
    rc.targets = [{ customerId: b.customerId, bookingId: b.id }];
    patchStep(ctx, rc.runId, idx, { status: "passed", detail: `${c(b.customerId).name} · ${s(b.serviceId).name} at ${fmtTime(b.start)} (within ${node.hours ?? 24}h)` });
  },
  "trigger.booking_cancelled": async (ctx, rc, _n, idx) => {
    const d = ctx.get();
    const b = d.bookings.find((x) => x.id === rc.bookingId)!;
    const { c, s } = names(d);
    patchStep(ctx, rc.runId, idx, { status: "passed", detail: `${c(b.customerId).name} cancelled ${s(b.serviceId).name} at ${fmtTime(b.start)} — £${s(b.serviceId).price} at risk` });
  },
  "check.booking_active": async (ctx, rc, _n, idx) => {
    const d = ctx.get();
    const b = d.bookings.find((x) => x.id === rc.bookingId);
    const ok = !!b && (b.status === "confirmed" || b.status === "pending") && b.start > d.now;
    if (ok) patchStep(ctx, rc.runId, idx, { status: "passed", detail: `Status "${b!.status}", starts ${b!.start.replace("T", " ")}` });
    else {
      patchStep(ctx, rc.runId, idx, { status: "skipped", detail: `Booking is ${b?.status ?? "missing"} — action suppressed` });
      rc.stopped = { status: "skipped", reason: "Booking no longer active" };
    }
  },
  "check.sms_consent": async (ctx, rc, _n, idx) => {
    const d = ctx.get();
    const { c } = names(d);
    const items: StepItem[] = [];
    const keep: Target[] = [];
    let invalid = 0;
    for (const t of rc.targets) {
      const cu = c(t.customerId);
      if (!cu.smsConsent) items.push({ label: cu.name, status: "skipped", detail: "No SMS consent — respected, not contacted" });
      else if (!PHONE_RE.test(cu.phone)) {
        invalid++;
        items.push({ label: cu.name, status: "failed", detail: `Invalid phone "${cu.phone}" — needs owner fix` });
      } else {
        items.push({ label: cu.name, status: "passed", detail: `Consent ✓ · ${cu.phone}` });
        keep.push(t);
      }
    }
    rc.targets = keep;
    if (invalid > 0) {
      patchStep(ctx, rc.runId, idx, { status: "failed", items, detail: `${invalid} contact(s) have invalid data` });
      if (keep.length === 0) rc.stopped = { status: "needs_attention", reason: "Customer contact data invalid" };
      return;
    }
    if (keep.length === 0) {
      patchStep(ctx, rc.runId, idx, { status: "skipped", items, detail: "No eligible recipients" });
      rc.stopped = { status: "skipped", reason: "Customer has not consented to SMS" };
      return;
    }
    patchStep(ctx, rc.runId, idx, { status: "passed", items, detail: `${keep.length} eligible` });
  },
  "check.not_already_sent": async (ctx, rc, _n, idx) => {
    const d = ctx.get();
    const { c } = names(d);
    const wfId = d.runs.find((r) => r.id === rc.runId)?.workflowId;
    const template = d.workflows.find((w) => w.id === wfId)?.nodes.find((n) => n.type === "action.send_sms")?.template ?? "reminder";
    const items: StepItem[] = [];
    const keep: Target[] = [];
    for (const t of rc.targets) {
      const key = msgKey(template, rc.bookingId!, t.customerId);
      const prior = d.messages.find((m) => m.idempotencyKey === key && m.direction === "out" && m.status !== "failed");
      if (prior) items.push({ label: c(t.customerId).name, status: "skipped", detail: `Already sent (${prior.providerId ?? prior.id}, ${prior.status}) — not sent again` });
      else {
        items.push({ label: c(t.customerId).name, status: "passed", detail: "No prior message for this booking" });
        keep.push(t);
      }
    }
    rc.targets = keep;
    if (keep.length === 0) {
      patchStep(ctx, rc.runId, idx, { status: "skipped", items, detail: "Everything already sent" });
      rc.stopped = { status: "skipped", reason: "Already sent — duplicate prevented" };
    } else patchStep(ctx, rc.runId, idx, { status: "passed", items });
  },
  "find.waitlist_matches": async (ctx, rc, node, idx) => {
    const d = ctx.get();
    const { c, s } = names(d);
    const b = d.bookings.find((x) => x.id === rc.bookingId)!;
    const hour = Number(b.start.slice(11, 13));
    const items: StepItem[] = [];
    const matches: Target[] = [];
    const max = node.max ?? 3;
    const sorted = [...d.waitlist].sort((a, z) => a.addedAt.localeCompare(z.addedAt));
    for (const w of sorted) {
      const name = c(w.customerId).name;
      if (w.status !== "waiting") { items.push({ label: name, status: "skipped", detail: `Already ${w.status}` }); continue; }
      if (w.serviceId !== b.serviceId) { items.push({ label: name, status: "skipped", detail: `Wants ${s(w.serviceId).name}` }); continue; }
      if (w.date !== b.start.slice(0, 10)) { items.push({ label: name, status: "skipped", detail: `Wants ${w.date}` }); continue; }
      if (hour < w.fromHour || hour >= w.toHour) { items.push({ label: name, status: "skipped", detail: `Available ${w.fromHour}:00–${w.toHour}:00 only` }); continue; }
      if (matches.length >= max) { items.push({ label: name, status: "skipped", detail: `Over limit of ${max}` }); continue; }
      items.push({ label: name, status: "passed", detail: `Match · waiting since ${w.addedAt.slice(0, 10)}` });
      matches.push({ customerId: w.customerId, waitlistId: w.id });
    }
    rc.targets = matches;
    if (matches.length === 0) {
      patchStep(ctx, rc.runId, idx, { status: "skipped", items, detail: "No suitable waitlist customers" });
      rc.stopped = { status: "needs_attention", reason: "Slot open but no waitlist match" };
      ctx.update((dd) => alert(dd, "warning", "Open slot, no waitlist match", `${s(b.serviceId).name} at ${fmtTime(b.start)} is free. Consider posting it on social.`, rc.runId));
    } else patchStep(ctx, rc.runId, idx, { status: "passed", items, detail: `${matches.length} matching customer(s)` });
  },
  "action.send_sms": async (ctx, rc, node, idx) => {
    const template = node.template ?? "reminder";
    const d = ctx.get();
    const slot = d.bookings.find((x) => x.id === rc.bookingId)!;
    const { c } = names(d);
    const items: StepItem[] = rc.targets.map((t) => ({ label: c(t.customerId).name, status: "pending" }));
    patchStep(ctx, rc.runId, idx, { status: "running", items });
    let allOk = true;
    for (let i = 0; i < rc.targets.length; i++) {
      const t = rc.targets[i];
      const cu = c(t.customerId);
      const key = msgKey(template, rc.bookingId!, t.customerId);
      let offerId: string | undefined;
      if (template === "offer") {
        ctx.update((dd) => {
          offerId = nid(dd, "ofr");
          dd.offers.push({ id: offerId, cancelledBookingId: slot.id, waitlistId: t.waitlistId!, customerId: t.customerId, status: "sent", at: dd.now });
        });
      }
      const body = composeBody(ctx.get(), template, t, slot);
      const ok = await sendOne(ctx, rc.runId, idx, items, i, key, t.customerId, cu.phone, body, template, { bookingId: slot.id, offerId });
      if (ok) {
        rc.messageKeys.push(key);
        if (template === "offer") ctx.update((dd) => { dd.waitlist.find((w) => w.id === t.waitlistId)!.status = "offered"; });
      } else {
        allOk = false;
        rc.messageKeys.push(key); // still verified (will fail) so the run can't be marked done
        if (offerId) ctx.update((dd) => { dd.offers.find((o) => o.id === offerId)!.status = "expired"; });
      }
    }
    patchStep(ctx, rc.runId, idx, { status: allOk ? "accepted" : "failed", items, detail: allOk ? "Provider accepted all messages (not yet verified)" : "Some messages failed after retries" });
  },
  "verify.delivery": async (ctx, rc, _n, idx) => {
    if (rc.messageKeys.length === 0) {
      patchStep(ctx, rc.runId, idx, { status: "skipped", detail: "Nothing to verify" });
      return;
    }
    await verifyDelivery(ctx, rc.runId, idx, rc.messageKeys);
  },
  "action.notify_owner": async (ctx, rc, _n, idx) => {
    const d = ctx.get();
    const delivered = rc.messageKeys.filter((k) => d.messages.some((m) => m.idempotencyKey === k && m.status === "delivered")).length;
    ctx.update((dd) => alert(dd, "info", "Automation update", `${delivered} verified message(s) sent by this run.`, rc.runId));
    patchStep(ctx, rc.runId, idx, { status: "passed", detail: "Owner notified in dashboard" });
  },
};

// ---------------- run lifecycle ----------------

function createRun(ctx: EngineCtx, wf: Pick<Workflow, "id" | "name" | "nodes">, trigger: string, key: string, input: Record<string, unknown>): string | null {
  let runId: string | null = null;
  ctx.update((d) => {
    const duplicate = d.idempotencyKeys.includes(key);
    const id = nid(d, "run");
    const base: Run = {
      id, workflowId: wf.id, workflowName: wf.name, trigger, idempotencyKey: key, input,
      status: duplicate ? "duplicate" : "running", steps: [], startedAt: d.now, startedAtMs: Date.now(),
    };
    if (duplicate) {
      const original = d.runs.find((r) => r.idempotencyKey === key && r.status !== "duplicate");
      base.summary = `Duplicate event blocked — already handled by ${original?.id ?? "a previous run"}`;
      base.finishedAt = d.now;
      d.runs.unshift(base);
      return;
    }
    d.idempotencyKeys.push(key);
    base.steps = wf.nodes.map((n) => ({
      id: nid(d, "stp"), nodeId: n.id, kind: kindOf(n.type), label: n.label, status: "pending",
      items: [], providerResponses: [], attempts: 0, at: d.now,
    }));
    d.runs.unshift(base);
    runId = id;
  });
  return runId;
}

function finishRun(ctx: EngineCtx, rc: RunCtx, fallbackSummary: string) {
  ctx.update((d) => {
    const run = d.runs.find((r) => r.id === rc.runId)!;
    for (const s of run.steps) if (s.status === "pending" || s.status === "running") s.status = "skipped";
    const anyFailed = run.steps.some((s) => s.status === "failed");
    const undelivered = rc.messageKeys.some((k) => !d.messages.some((m) => m.idempotencyKey === k && m.status === "delivered"));
    let status: RunStatus;
    if (anyFailed || undelivered) status = "needs_attention";
    else if (rc.stopped) status = rc.stopped.status;
    else status = "succeeded";
    run.status = status;
    run.finishedAt = d.now;
    run.summary = status === "needs_attention" ? rc.stopped?.reason ?? "A required check failed — not marked complete" : rc.stopped?.reason ?? fallbackSummary;
    if (status === "needs_attention") {
      alert(d, "error", `Needs attention: ${run.workflowName}`, `${run.summary}. Nothing was reported as done. Review in Activity & Checks.`, run.id);
    }
  });
}

async function executeWorkflow(ctx: EngineCtx, wf: Workflow, trigger: string, key: string, bookingId: string) {
  const runId = createRun(ctx, wf, trigger, key, { bookingId });
  if (!runId) return;
  const rc: RunCtx = { runId, bookingId, targets: [], messageKeys: [] };
  for (let i = 0; i < wf.nodes.length; i++) {
    patchStep(ctx, runId, i, { status: "running" });
    await ctx.pace(250);
    try {
      await handlers[wf.nodes[i].type](ctx, rc, wf.nodes[i], i);
    } catch (e) {
      patchStep(ctx, runId, i, { status: "failed", detail: `Unexpected error: ${String(e)}` });
      rc.stopped = { status: "needs_attention", reason: `A step crashed (${String(e)}), so nothing was marked complete` };
    }
    if (rc.stopped) break;
  }
  finishRun(ctx, rc, `Completed — ${rc.messageKeys.length} message(s) verified delivered`);
}

// ---------------- offer acceptance (system workflow) ----------------

const ACCEPT_WF: Pick<Workflow, "id" | "name" | "nodes"> = {
  id: "sys_offer_accept",
  name: "Waitlist Offer Accepted",
  nodes: [
    { id: "a1", type: "trigger.booking_cancelled", label: "Customer replied YES" },
    { id: "a2", type: "check.booking_active", label: "Offer still valid" },
    { id: "a3", type: "check.booking_active", label: "Slot still free (no double-booking)" },
    { id: "a4", type: "action.send_sms", label: "Book the slot" },
    { id: "a5", type: "verify.delivery", label: "Check the booking" },
    { id: "a6", type: "action.send_sms", label: "Send confirmation SMS" },
    { id: "a7", type: "verify.delivery", label: "Verify delivery" },
  ],
};

async function acceptOffer(ctx: EngineCtx, offerId: string) {
  const d0 = ctx.get();
  const offer = d0.offers.find((o) => o.id === offerId);
  if (!offer) return;
  const { c, s } = names(d0);
  const cust = c(offer.customerId);
  const runId = createRun(ctx, ACCEPT_WF, `Reply YES from ${cust.name}`, `sys:accept:${offerId}`, { offerId });
  if (!runId) return;
  const rc: RunCtx = { runId, targets: [], messageKeys: [] };
  const step = async (i: number, fn: () => Promise<void> | void) => {
    patchStep(ctx, runId, i, { status: "running" });
    await ctx.pace(300);
    try {
      await fn();
    } catch (e) {
      patchStep(ctx, runId, i, { status: "failed", detail: `Unexpected error: ${String(e)}` });
      rc.stopped = { status: "needs_attention", reason: `A step crashed (${String(e)}), so nothing was marked complete` };
    }
  };
  const old = d0.bookings.find((b) => b.id === offer.cancelledBookingId)!;

  await step(0, () => patchStep(ctx, runId, 0, { status: "passed", detail: `Inbound SMS "YES" from ${cust.phone}` }));
  await step(1, () => {
    const o = ctx.get().offers.find((x) => x.id === offerId)!;
    const live = ctx.get();
    if (o.status === "sent" && !live.customers.find((x) => x.id === offer.customerId)?.smsConsent) {
      patchStep(ctx, runId, 1, { status: "skipped", detail: "The customer has opted out of texts, so nothing is booked or sent" });
      rc.stopped = { status: "skipped", reason: "Customer opted out of texts" };
    } else if (o.status === "sent" && old.start <= live.now) {
      patchStep(ctx, runId, 1, { status: "skipped", detail: "The slot has already started" });
      ctx.update((d) => { d.offers.find((x) => x.id === offerId)!.status = "expired"; });
      rc.stopped = { status: "skipped", reason: "The slot is in the past" };
    } else if (o.status === "sent") patchStep(ctx, runId, 1, { status: "passed", detail: `Offer ${offerId} is open` });
    else {
      patchStep(ctx, runId, 1, { status: "skipped", detail: `Offer is ${o.status}` });
      rc.stopped = { status: "skipped", reason: `Offer already ${o.status}` };
    }
  });
  if (!rc.stopped)
    await step(2, () => {
      const taken = ctx.get().bookings.find((b) => b.recoveredFrom === old.id && b.status !== "cancelled");
      if (!taken) patchStep(ctx, runId, 2, { status: "passed", detail: `${fmtTime(old.start)} with ${names(ctx.get()).st(old.staffId).name} is free` });
      else {
        patchStep(ctx, runId, 2, { status: "skipped", detail: `Already taken by ${c(taken.customerId).name} — double-booking prevented` });
        ctx.update((d) => { d.offers.find((x) => x.id === offerId)!.status = "expired"; });
        rc.stopped = { status: "skipped", reason: "Slot already filled — double-booking prevented" };
      }
    });
  let newId = "";
  if (!rc.stopped)
    await step(3, () => {
      ctx.update((d) => {
        newId = nid(d, "bkg");
        d.bookings.push({ id: newId, customerId: offer.customerId, staffId: old.staffId, serviceId: old.serviceId, start: old.start, status: "confirmed", confirmedByCustomer: true, recoveredFrom: old.id, source: "demo" });
        d.offers.forEach((o) => {
          if (o.cancelledBookingId === old.id) o.status = o.id === offerId ? "accepted" : o.status === "sent" ? "expired" : o.status;
        });
        d.waitlist.find((w) => w.id === offer.waitlistId)!.status = "booked";
        d.waitlist.forEach((w) => { if (w.status === "offered" && d.offers.some((o) => o.waitlistId === w.id && o.status === "expired")) w.status = "waiting"; });
      });
      patchStep(ctx, runId, 3, { status: "accepted", detail: `Created ${newId}; other offers withdrawn` });
    });
  if (!rc.stopped)
    await step(4, () => {
      const d = ctx.get();
      const nb = d.bookings.find((b) => b.id === newId);
      const recovered = d.bookings.filter((b) => b.recoveredFrom === old.id && b.status !== "cancelled");
      const clash = d.bookings.filter((b) => b.staffId === old.staffId && b.start === old.start && b.status !== "cancelled");
      const items: StepItem[] = [
        { label: "Booking exists & confirmed", status: nb?.status === "confirmed" ? "verified" : "failed" },
        { label: "Exactly one booking fills the slot", status: recovered.length === 1 ? "verified" : "failed", detail: `${recovered.length} found` },
        { label: "No staff calendar clash", status: clash.length === 1 ? "verified" : "failed" },
        { label: "Waitlist entry marked booked", status: d.waitlist.find((w) => w.id === offer.waitlistId)?.status === "booked" ? "verified" : "failed" },
      ];
      const ok = items.every((i) => i.status === "verified");
      patchStep(ctx, runId, 4, { status: ok ? "verified" : "failed", items, detail: ok ? "Read-back checks passed" : "Booking verification failed" });
      if (!ok) rc.stopped = { status: "needs_attention", reason: "The booking could not be verified, so the customer was not told they are booked" };
    });
  if (!rc.stopped) {
    const key = msgKey("confirmation", old.id, offer.customerId);
    await step(5, async () => {
      const items: StepItem[] = [{ label: cust.name, status: "pending" }];
      const body = composeBody(ctx.get(), "confirmation", { customerId: offer.customerId }, old);
      const ok = await sendOne(ctx, runId, 5, items, 0, key, offer.customerId, cust.phone, body, "confirmation", { bookingId: newId });
      rc.messageKeys.push(key);
      patchStep(ctx, runId, 5, { status: ok ? "accepted" : "failed", items });
    });
    await step(6, () => verifyDelivery(ctx, runId, 6, rc.messageKeys).then(() => undefined));
  }
  finishRun(ctx, rc, `Slot recovered — £${s(old.serviceId).price} back in the diary`);
  const run = ctx.get().runs.find((r) => r.id === runId)!;
  if (run.status === "succeeded")
    ctx.update((d) => alert(d, "success", "Slot recovered", `${cust.name} booked the ${fmtTime(old.start)} ${s(old.serviceId).name}. +£${s(old.serviceId).price} recovered.`, runId));
}

// ---------------- dispatcher ----------------

export async function dispatch(ctx: EngineCtx, ev: DomainEvent) {
  const d = ctx.get();
  const active = d.workflows.filter((w) => w.status === "active");

  if (ev.type === "clock.tick") {
    for (const wf of active) {
      const trig = wf.nodes[0];
      if (trig?.type !== "trigger.before_appointment") continue;
      const horizon = addMinutes(d.now, (trig.hours ?? 24) * 60);
      const due = ctx.get().bookings
        .filter((b) => b.start > d.now && b.start <= horizon && b.status !== "completed" && !b.recoveredFrom)
        .sort((a, z) => a.start.localeCompare(z.start));
      for (const b of due) {
        if (ev.quiet && ctx.get().idempotencyKeys.includes(`${wf.id}:remind:${b.id}`)) continue;
        await executeWorkflow(ctx, wf, `Schedule: ${trig.hours ?? 24}h before ${fmtTime(b.start)}`, `${wf.id}:remind:${b.id}`, b.id);
      }
    }
    return;
  }

  if (ev.type === "booking.cancelled") {
    const b = d.bookings.find((x) => x.id === ev.bookingId);
    if (!b) return;
    if (b.status !== "cancelled") {
      ctx.update((dd) => {
        dd.bookings.find((x) => x.id === b.id)!.status = "cancelled";
      });
    }
    for (const wf of active) {
      if (wf.nodes[0]?.type !== "trigger.booking_cancelled") continue;
      await executeWorkflow(ctx, wf, ev.via === "sms" ? `Customer texted cancellation (${b.id})` : `Owner cancelled ${b.id}`, `${wf.id}:cancel:${b.id}`, b.id);
    }
    return;
  }

  if (ev.type === "offer.accepted") return acceptOffer(ctx, ev.offerId);

  if (ev.type === "reminder.confirmed") {
    ctx.update((dd) => {
      const b = dd.bookings.find((x) => x.id === ev.bookingId);
      if (!b) return;
      b.confirmedByCustomer = true;
      b.status = "confirmed";
    });
  }
}

/** Owner-initiated safe retry: new run, but per-message idempotency still prevents re-sending anything delivered. */
export async function retryRun(ctx: EngineCtx, runId: string) {
  const d = ctx.get();
  const run = d.runs.find((r) => r.id === runId);
  const wf = run && d.workflows.find((w) => w.id === run.workflowId);
  if (!run || !wf || !run.input.bookingId) return;
  const n = d.runs.filter((r) => r.idempotencyKey.startsWith(run.idempotencyKey.split(":retry")[0] + ":retry")).length + 1;
  ctx.update((dd) => {
    const r = dd.runs.find((x) => x.id === runId);
    if (r) r.summary = `${r.summary ?? ""} · retried by owner`;
  });
  const key = `${run.idempotencyKey.split(":retry")[0]}:retry${n}`;
  await executeWorkflow(ctx, wf, `Owner retry of ${run.id}`, key, String(run.input.bookingId));
  ctx.update((dd) => {
    const retried = dd.runs.find((r) => r.idempotencyKey === key);
    const orig = dd.runs.find((r) => r.id === runId);
    if (retried?.status === "succeeded" && orig) {
      orig.resolvedBy = retried.id;
      orig.summary = `${orig.summary} · resolved by ${retried.id}`;
      dd.alerts.unshift({ id: `alr_r${dd.seq++}`, level: "success", title: "Issue resolved", body: `Retry ${retried.id} verified delivery. Original failure kept in history.`, runId: retried.id, at: dd.now, read: false });
    }
  });
}

/** Plain in-memory context — used by tests and the in-app Test Lab. */
export function memoryCtx(initial: DemoState): EngineCtx & { state: DemoState } {
  const box = { state: initial };
  return {
    get state() { return box.state; },
    get: () => box.state,
    update: (fn) => fn(box.state),
    pace: async () => {},
  };
}
