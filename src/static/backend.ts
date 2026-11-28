// Browser-only backend for the GitHub Pages build. The same runtime core, engine and action handler the
// server uses run inside the page; state is saved in localStorage. fetch("/api/...") and the live
// EventSource are answered here instead of by a server.
import { z } from "zod";
import { createCore, type Core } from "@/runtime/core";
import { ActionSchema, applyAction } from "@/runtime/actions";
import { fullSnapshot, phoneSnapshot } from "@/runtime/snapshot";
import type { DemoState } from "@/engine/types";

const KEY = "clockout-browser-demo-v1";

let core: Core | null = null;
export function getCore(): Core {
  core ??= createCore({
    where: "closing or reloading the page",
    log: (message, error) => console.error(`[clockout] ${message}`, error ?? ""),
    load: () => {
      try {
        const raw = localStorage.getItem(KEY);
        return raw ? (JSON.parse(raw) as DemoState) : null;
      } catch {
        return null;
      }
    },
    save: (state) => localStorage.setItem(KEY, JSON.stringify(state)),
  });
  return core;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const Inbound = z.object({ from: z.string().min(3).max(32), body: z.string().trim().min(1).max(480) });

const AI_OFF = "Drafting and the assistant need the live server and a Claude key, so they are switched off in this browser demo. Run the app locally with npm run demo to use them.";

async function handle(path: string, method: string, body: unknown): Promise<Response> {
  if (path === "/api/actions" && method === "POST") {
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid action" }, 400);
    const result = await applyAction(getCore(), parsed.data);
    return json(result.body, result.status);
  }
  if (path === "/api/sms/inbound" && method === "POST") {
    const parsed = Inbound.safeParse(body);
    if (!parsed.success) return json({ error: "Expected { from, body }" }, 400);
    const result = getCore().inboundSms(parsed.data.from, parsed.data.body).catch(() => null);
    return json({ accepted: true, result: await Promise.race([result, new Promise((r) => setTimeout(() => r(null), 300))]) }, 202);
  }
  if (path === "/api/ai" && method === "POST") return json({ error: AI_OFF }, 503);
  if (path === "/api/meta" && method === "GET") return json({ host: location.host, lanUrls: [] });
  return json({ error: "Not available in the browser demo" }, 404);
}

/** Stands in for EventSource("/api/stream?view=full|phone"): sends a snapshot now and after every change. */
class BrowserEventSource {
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  readyState = 0;
  private stop: (() => void) | null = null;
  private closed = false;

  constructor(url: string | URL) {
    const view = new URL(String(url), location.href).searchParams.get("view") === "phone" ? "phone" : "full";
    queueMicrotask(() => {
      if (this.closed) return;
      const c = getCore();
      const send = () => this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(view === "phone" ? phoneSnapshot(c) : fullSnapshot(c)) }));
      this.readyState = 1;
      this.onopen?.(new Event("open"));
      send();
      this.stop = c.subscribe(send);
    });
  }
  close() {
    this.closed = true;
    this.readyState = 2;
    this.stop?.();
  }
}

let installed = false;
export function installStaticBackend() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(href, location.href);
    const at = pathname.indexOf("/api/");
    if (at === -1) return realFetch(input, init);
    let body: unknown = null;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = null;
      }
    }
    return handle(pathname.slice(at), (init?.method ?? "GET").toUpperCase(), body);
  };
  (window as unknown as { EventSource: unknown }).EventSource = BrowserEventSource;
}
