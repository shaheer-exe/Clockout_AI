// Server-side runtime: the single source of truth shared by every open screen.
//  - state lives in memory, persisted to .data/state.json (survives restarts)
//  - all engine work goes through one serialized queue (no interleaved runs)
//  - a background scheduler advances the clock and fires time-based workflows
//  - every change is pushed to subscribers (SSE) within ~100ms
import fs from "node:fs";
import path from "node:path";
import { createSeed } from "@/engine/seed";
import { dispatch, retryRun, type EngineCtx } from "@/engine/runner";
import { handleInboundSms } from "@/engine/inbound";
import { toLocalIso } from "@/engine/time";
import type { DemoState, DomainEvent } from "@/engine/types";

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "state.json");
const SCHEDULER_MS = 10_000;

type Listener = () => void;

interface Runtime {
  state: DemoState;
  version: number;
  busy: number;
  lastEvent: string | null;
  listeners: Set<Listener>;
  queue: Promise<unknown>;
  notifyTimer: ReturnType<typeof setTimeout> | null;
  saveTimer: ReturnType<typeof setTimeout> | null;
  scheduler: ReturnType<typeof setInterval> | null;
  bootedAt: number;
}

const g = globalThis as unknown as { __clockout?: Runtime };

/** Offset that makes the clock read 19:00 today and then run forward in real time. */
function eveningOffset() {
  const target = new Date();
  target.setHours(19, 0, 0, 0);
  return target.getTime() - Date.now();
}

const clockNow = (s: DemoState) => toLocalIso(new Date(Date.now() + s.settings.clockOffsetMs));

function freshState(): DemoState {
  const offset = eveningOffset();
  const s = createSeed(toLocalIso(new Date(Date.now() + offset)));
  s.settings.clockOffsetMs = offset;
  return s;
}

function load(): DemoState {
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as DemoState;
    if (!raw.settings || !raw.customers) throw new Error("old format");
    // Anything that was mid-flight when the server stopped is NOT done — say so.
    for (const r of raw.runs) {
      if (r.status === "running") {
        r.status = "needs_attention";
        r.summary = "Interrupted by a server restart before its checks finished — not marked complete";
        for (const st of r.steps) if (st.status === "running" || st.status === "pending") st.status = "skipped";
      }
    }
    return raw;
  } catch {
    return freshState();
  }
}

function persist(r: Runtime) {
  if (r.saveTimer) return;
  r.saveTimer = setTimeout(() => {
    r.saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DATA_FILE + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(r.state));
      fs.renameSync(tmp, DATA_FILE); // atomic replace
    } catch (e) {
      console.error("[clockout] failed to persist state", e);
    }
  }, 400);
}

function changed(r: Runtime) {
  r.version++;
  persist(r);
  if (r.notifyTimer) return;
  r.notifyTimer = setTimeout(() => {
    r.notifyTimer = null;
    for (const l of r.listeners) l();
  }, 80);
}

function boot(): Runtime {
  const r: Runtime = {
    state: load(), version: 1, busy: 0, lastEvent: null, listeners: new Set(), queue: Promise.resolve(),
    notifyTimer: null, saveTimer: null, scheduler: null, bootedAt: Date.now(),
  };
  r.state.now = clockNow(r.state);
  r.scheduler = setInterval(() => schedulerTick(r), SCHEDULER_MS);
  return r;
}

export function runtime(): Runtime {
  if (!g.__clockout) g.__clockout = boot();
  return g.__clockout;
}

function ctxFor(r: Runtime): EngineCtx {
  return {
    get: () => r.state,
    update: (fn) => {
      fn(r.state);
      changed(r);
    },
    pace: (ms) => new Promise((res) => setTimeout(res, ms * r.state.settings.speed)),
  };
}

/** Run engine work strictly one job at a time. Resolves when the job has finished. */
export function enqueue<T>(label: string, job: (ctx: EngineCtx) => Promise<T>): Promise<T> {
  const r = runtime();
  r.busy++;
  r.lastEvent = label;
  changed(r);
  const p = r.queue.then(async () => {
    r.state.now = clockNow(r.state);
    try {
      return await job(ctxFor(r));
    } catch (e) {
      console.error(`[clockout] job "${label}" failed`, e);
      r.state.alerts.unshift({ id: `alr_err${r.state.seq++}`, level: "error", title: "Internal error", body: `${label}: ${String(e)}`, at: r.state.now, read: false });
      throw e;
    } finally {
      r.busy--;
      changed(r);
    }
  });
  r.queue = p.catch(() => undefined);
  return p;
}

function schedulerTick(r: Runtime) {
  r.state.now = clockNow(r.state);
  changed(r); // clock moved
  const hasTimeTrigger = r.state.workflows.some((w) => w.status === "active" && w.nodes[0]?.type === "trigger.before_appointment");
  if (r.state.settings.scheduler && hasTimeTrigger && r.busy === 0) {
    enqueue("Scheduler", (ctx) => dispatch(ctx, { type: "clock.tick", quiet: true })).catch(() => undefined);
  }
}

// ---------- public operations ----------

export const fireEvent = (ev: DomainEvent, label: string) => enqueue(label, (ctx) => dispatch(ctx, ev));
export const retry = (runId: string) => enqueue("Owner retry", (ctx) => retryRun(ctx, runId));
export const inboundSms = (from: string, body: string) => enqueue(`SMS from ${from}`, (ctx) => handleInboundSms(ctx, from, body));

/** Synchronous state edit (settings, workflow toggles…) — still serialized behind running jobs. */
export const mutate = (label: string, fn: (d: DemoState) => void) =>
  enqueue(label, async (ctx) => ctx.update(fn));

export function resetState() {
  return enqueue("Reset", async () => {
    const r = runtime();
    r.state = freshState();
    changed(r);
  });
}

export function setClock(mode: "evening" | "live") {
  return mutate("Clock", (d) => {
    d.settings.clockOffsetMs = mode === "live" ? 0 : eveningOffset();
    d.now = clockNow(d);
  });
}

export function subscribe(fn: Listener) {
  const r = runtime();
  r.listeners.add(fn);
  return () => r.listeners.delete(fn);
}

/** Immediate edit that must not wait behind running jobs (e.g. a provider outage starting mid-run). */
export function mutateNow(fn: (d: DemoState) => void) {
  const r = runtime();
  fn(r.state);
  changed(r);
}
