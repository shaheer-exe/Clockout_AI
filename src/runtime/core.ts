// The runtime core: one state, one serialized job queue, a background scheduler and change notification.
// It uses no Node-only or browser-only APIs (only timers). The server wraps it with file storage (src/server/runtime.ts);
// the browser-only demo wraps it with localStorage (src/static/backend.ts).
import { createSeed } from "@/engine/seed";
import { dispatch, retryRun, type EngineCtx } from "@/engine/runner";
import { handleInboundSms } from "@/engine/inbound";
import { toLocalIso } from "@/engine/time";
import type { DemoState, DomainEvent } from "@/engine/types";

const SCHEDULER_MS = 10_000;

export interface CoreOptions {
  /** Return saved state, or null when there is none (or it can't be read). */
  load: () => DemoState | null;
  /** Called (debounced) after every change. */
  save: (state: DemoState) => void;
  /** Where interrupted work is explained to the owner. */
  where: string;
  log?: (message: string, error?: unknown) => void;
}

type Listener = () => void;

/** Offset that makes the clock read 19:00 today and then run forward in real time. */
export function eveningOffset() {
  const target = new Date();
  target.setHours(19, 0, 0, 0);
  return target.getTime() - Date.now();
}

export const clockNow = (s: DemoState) => toLocalIso(new Date(Date.now() + s.settings.clockOffsetMs));

export function freshState(): DemoState {
  const offset = eveningOffset();
  const s = createSeed(toLocalIso(new Date(Date.now() + offset)));
  s.settings.clockOffsetMs = offset;
  return s;
}

export function createCore(opts: CoreOptions) {
  const log = opts.log ?? (() => undefined);
  const listeners = new Set<Listener>();
  let queue: Promise<unknown> = Promise.resolve();
  let notifyTimer: ReturnType<typeof setTimeout> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const core = {
    state: loadState(),
    version: 1,
    busy: 0,
    lastEvent: null as string | null,
  };

  function loadState(): DemoState {
    try {
      const saved = opts.load();
      if (!saved || !saved.settings || !Array.isArray(saved.customers) || !Array.isArray(saved.runs)) return freshState();
      // Anything that was mid-flight when this stopped is NOT done. Say so.
      for (const r of saved.runs) {
        if (r.status === "running") {
          r.status = "needs_attention";
          r.summary = `Interrupted by ${opts.where} before its checks finished, so it is not marked complete`;
          for (const st of r.steps) if (st.status === "running" || st.status === "pending") st.status = "skipped";
        }
      }
      return saved;
    } catch (e) {
      // Saved data that cannot be used must never stop the app from starting.
      log("saved state could not be used, starting fresh", e);
      return freshState();
    }
  }

  function changed() {
    core.version++;
    if (!saveTimer) {
      saveTimer = setTimeout(() => {
        saveTimer = null;
        try {
          opts.save(core.state);
        } catch (e) {
          log("failed to save state", e);
        }
      }, 400);
    }
    if (notifyTimer) return;
    notifyTimer = setTimeout(() => {
      notifyTimer = null;
      for (const l of listeners) l();
    }, 80);
  }

  const ctxFor = (): EngineCtx => ({
    get: () => core.state,
    update: (fn) => {
      fn(core.state);
      changed();
    },
    pace: (ms) => new Promise((res) => setTimeout(res, ms * core.state.settings.speed)),
  });

  /** Run engine work strictly one job at a time. Resolves when the job has finished. */
  function enqueue<T>(label: string, job: (ctx: EngineCtx) => Promise<T>): Promise<T> {
    core.busy++;
    core.lastEvent = label;
    changed();
    const p = queue.then(async () => {
      core.state.now = clockNow(core.state);
      try {
        return await job(ctxFor());
      } catch (e) {
        log(`job "${label}" failed`, e);
        core.state.alerts.unshift({ id: `alr_err${core.state.seq++}`, level: "error", title: "Internal error", body: `${label}: ${String(e)}`, at: core.state.now, read: false });
        throw e;
      } finally {
        core.busy--;
        changed();
      }
    });
    queue = p.catch(() => undefined);
    return p;
  }

  function schedulerTick() {
    core.state.now = clockNow(core.state);
    changed(); // the clock moved
    const hasTimeTrigger = core.state.workflows.some((w) => w.status === "active" && w.nodes[0]?.type === "trigger.before_appointment");
    if (core.state.settings.scheduler && hasTimeTrigger && core.busy === 0) {
      enqueue("Scheduler", (ctx) => dispatch(ctx, { type: "clock.tick", quiet: true })).catch(() => undefined);
    }
  }
  core.state.now = clockNow(core.state);
  const schedulerHandle = setInterval(schedulerTick, SCHEDULER_MS);

  /** Synchronous state edit that must not wait behind running jobs (e.g. an outage starting mid-run). */
  const mutateNow = (fn: (d: DemoState) => void) => {
    fn(core.state);
    changed();
  };
  const mutate = (label: string, fn: (d: DemoState) => void) => enqueue(label, async (ctx) => ctx.update(fn));

  return Object.assign(core, {
    enqueue,
    mutate,
    mutateNow,
    fireEvent: (ev: DomainEvent, label: string) => enqueue(label, (ctx) => dispatch(ctx, ev)),
    retry: (runId: string) => enqueue("Owner retry", (ctx) => retryRun(ctx, runId)),
    inboundSms: (from: string, body: string) => enqueue(`SMS from ${from}`, (ctx) => handleInboundSms(ctx, from, body)),
    resetState: () =>
      enqueue("Reset", async () => {
        core.state = freshState();
        changed();
      }),
    setClock: (mode: "evening" | "live") =>
      mutate("Clock", (d) => {
        d.settings.clockOffsetMs = mode === "live" ? 0 : eveningOffset();
        d.now = clockNow(d);
      }),
    subscribe: (fn: Listener) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    stop: () => clearInterval(schedulerHandle),
  });
}

export type Core = ReturnType<typeof createCore>;
