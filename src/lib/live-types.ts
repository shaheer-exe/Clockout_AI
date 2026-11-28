// Shapes sent from the server to browsers over SSE. Type-only: safe to import from client code.
import type { DemoState } from "@/engine/types";

export interface LiveMeta {
  version: number;
  busy: number;
  lastEvent: string | null;
  serverTime: number; // ms epoch on the server
}

export type PublicState = Omit<DemoState, "idempotencyKeys" | "provider"> & {
  provider: { mode: DemoState["provider"]["mode"]; totalApiCalls: number };
};

export interface FullSnapshot { view: "full"; meta: LiveMeta; data: PublicState }

export interface PhoneSnapshot {
  view: "phone";
  meta: LiveMeta;
  business: string;
  now: string;
  customers: { id: string; name: string; phone: string; smsConsent: boolean }[];
  messages: DemoState["messages"];
  offers: { id: string; customerId: string; status: string }[];
}
