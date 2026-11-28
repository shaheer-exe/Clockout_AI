// Server-side runtime: the single source of truth shared by every open screen.
// The logic lives in src/runtime/core.ts; this file adds the part that needs Node: saving state to
// .data/state.json (it survives restarts) and keeping one core per server process.
import fs from "node:fs";
import path from "node:path";
import { createCore, type Core } from "@/runtime/core";
import type { DemoState } from "@/engine/types";

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "state.json");

const g = globalThis as unknown as { __clockout?: Core };

export function runtime(): Core {
  g.__clockout ??= createCore({
    where: "a server restart",
    log: (message, error) => console.error(`[clockout] ${message}`, error ?? ""),
    load: () => {
      try {
        return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as DemoState;
      } catch {
        return null;
      }
    },
    save: (state) => {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DATA_FILE + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(state));
      fs.renameSync(tmp, DATA_FILE); // atomic replace
    },
  });
  return g.__clockout;
}

export const enqueue: Core["enqueue"] = (label, job) => runtime().enqueue(label, job);
export const fireEvent: Core["fireEvent"] = (ev, label) => runtime().fireEvent(ev, label);
export const retry: Core["retry"] = (runId) => runtime().retry(runId);
export const inboundSms: Core["inboundSms"] = (from, body) => runtime().inboundSms(from, body);
export const mutate: Core["mutate"] = (label, fn) => runtime().mutate(label, fn);
export const mutateNow: Core["mutateNow"] = (fn) => runtime().mutateNow(fn);
export const resetState: Core["resetState"] = () => runtime().resetState();
export const setClock: Core["setClock"] = (mode) => runtime().setClock(mode);
export const subscribe: Core["subscribe"] = (fn) => runtime().subscribe(fn);
