"use client";
// Live connection to the server. One EventSource per tab; every server change arrives as a fresh snapshot.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import "@/static/install";
import type { FullSnapshot, PhoneSnapshot, PublicState } from "@/lib/live-types";
import type { ActionInput } from "@/runtime/actions";

type Status = "connecting" | "live" | "reconnecting";

function useEventSource<T>(url: string) {
  const [snap, setSnap] = useState<T | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  useEffect(() => {
    const es = new EventSource(url);
    es.onopen = () => setStatus("live");
    es.onmessage = (e) => {
      setSnap(JSON.parse(e.data) as T);
      setStatus("live");
    };
    es.onerror = () => setStatus("reconnecting"); // EventSource retries automatically
    return () => es.close();
  }, [url]);
  return { snap, status };
}

const LiveCtx = createContext<{ snap: FullSnapshot | null; status: Status }>({ snap: null, status: "connecting" });

export function LiveProvider({ children }: { children: ReactNode }) {
  const value = useEventSource<FullSnapshot>("/api/stream?view=full");
  return <LiveCtx.Provider value={value}>{children}</LiveCtx.Provider>;
}

export const useLive = () => useContext(LiveCtx);

/** Current server data. Only call below a component that renders after the first snapshot. */
export function useData(): PublicState {
  const { snap } = useContext(LiveCtx);
  if (!snap) throw new Error("useData called before first snapshot");
  return snap.data;
}

export const usePhoneLive = () => useEventSource<PhoneSnapshot>("/api/stream?view=phone");

/** Send an owner action to the server. Errors surface as toasts — never silently swallowed. */
export async function act(input: ActionInput): Promise<boolean> {
  try {
    const res = await fetch("/api/actions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      toast.error(j.error ?? `Request failed (${res.status})`);
      return false;
    }
    return true;
  } catch {
    toast.error("Can't reach the server");
    return false;
  }
}

export async function sendInboundSms(from: string, body: string) {
  const res = await fetch("/api/sms/inbound", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from, body }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Send failed");
}

/** Live clock: server sends its offset; we tick locally every second so the header shows real seconds. */
export function useClock(offsetMs: number) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return new Date(t + offsetMs);
}
