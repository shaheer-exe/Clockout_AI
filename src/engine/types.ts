// Core domain + engine types. Pure TS — no React imports, so the engine is testable in Node.

export type ISO = string; // local "YYYY-MM-DDTHH:mm"

export interface Customer {
  id: string;
  name: string;
  phone: string; // may be invalid on purpose (seed) to exercise checks
  smsConsent: boolean;
  totalSpend: number;
  visits: number;
  lastVisit: ISO;
  vip: boolean;
  notes?: string;
  source: "demo";
}

export interface Staff {
  id: string;
  name: string;
  role: string;
  color: string;
}

export interface Service {
  id: string;
  name: string;
  durationMin: number;
  price: number;
}

export type BookingStatus = "confirmed" | "pending" | "cancelled" | "completed";

export interface Booking {
  id: string;
  customerId: string;
  staffId: string;
  serviceId: string;
  start: ISO;
  status: BookingStatus;
  confirmedByCustomer: boolean;
  recoveredFrom?: string; // booking id this slot was recovered from
  source: "demo";
}

export interface WaitlistEntry {
  id: string;
  customerId: string;
  serviceId: string;
  date: string; // YYYY-MM-DD
  fromHour: number;
  toHour: number;
  status: "waiting" | "offered" | "booked";
  addedAt: ISO;
}

export type MessageStatus = "attempted" | "accepted" | "delivered" | "undelivered" | "failed";

export interface Message {
  id: string;
  customerId: string;
  phone: string;
  body: string;
  kind: "reminder" | "offer" | "confirmation" | "reply";
  direction: "out" | "in";
  status: MessageStatus;
  providerId?: string;
  idempotencyKey?: string;
  offerId?: string;
  bookingId?: string;
  intent?: string; // parsed meaning of an inbound reply
  at: ISO;
}

export interface Offer {
  id: string;
  cancelledBookingId: string;
  waitlistId: string;
  customerId: string;
  status: "sent" | "accepted" | "expired" | "declined";
  at: ISO;
}

// ---------- Workflow definition ----------

export const NODE_TYPES = [
  "trigger.before_appointment",
  "trigger.booking_cancelled",
  "check.booking_active",
  "check.sms_consent",
  "check.not_already_sent",
  "find.waitlist_matches",
  "action.send_sms",
  "verify.delivery",
  "action.notify_owner",
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

export interface WfNode {
  id: string;
  type: NodeType;
  label: string;
  hours?: number | null; // trigger.before_appointment
  template?: "reminder" | "offer" | null; // action.send_sms
  max?: number | null; // find.waitlist_matches
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  status: "draft" | "active" | "paused";
  source: "recipe" | "ai" | "user";
  nodes: WfNode[]; // linear sequence; node[0] is the trigger
  createdAt: ISO;
}

// ---------- Execution / verification ----------

export type StepStatus =
  | "pending"
  | "running"
  | "attempted"
  | "retrying"
  | "accepted"
  | "verified"
  | "passed"
  | "skipped"
  | "failed";

export interface StepItem {
  label: string;
  status: StepStatus;
  detail?: string;
}

export interface Step {
  id: string;
  nodeId: string;
  kind: "trigger" | "check" | "find" | "action" | "verify";
  label: string;
  status: StepStatus;
  detail?: string;
  items: StepItem[];
  providerResponses: unknown[];
  attempts: number;
  at: ISO;
}

export type RunStatus = "running" | "succeeded" | "needs_attention" | "skipped" | "duplicate";

export interface Run {
  id: string;
  workflowId: string;
  workflowName: string;
  trigger: string;
  idempotencyKey: string;
  input: Record<string, unknown>;
  status: RunStatus;
  summary?: string;
  resolvedBy?: string; // later owner retry that verified successfully (history is kept, not rewritten)
  steps: Step[];
  startedAt: ISO;
  finishedAt?: ISO;
  startedAtMs: number;
}

export interface Alert {
  id: string;
  level: "info" | "warning" | "error" | "success";
  title: string;
  body: string;
  runId?: string;
  at: ISO;
  read: boolean;
}

export type SmsMode = "ok" | "transient_fail" | "permanent_fail" | "accepted_not_delivered";

export interface ProviderRecord {
  providerId: string;
  attempts: number;
  status: "queued" | "delivered" | "undelivered";
  outcome: "delivered" | "undelivered";
}

export interface ProviderState {
  mode: SmsMode;
  // keyed by idempotency key — provider-side dedupe, like Stripe/Twilio idempotency
  records: Record<string, ProviderRecord>;
  failedAttempts: Record<string, number>; // attempts per idempotency key
  totalApiCalls: number;
}

export interface DemoState {
  business: { name: string; type: string; owner: string };
  now: ISO;
  customers: Customer[];
  staff: Staff[];
  services: Service[];
  bookings: Booking[];
  waitlist: WaitlistEntry[];
  messages: Message[];
  offers: Offer[];
  workflows: Workflow[];
  runs: Run[];
  alerts: Alert[];
  provider: ProviderState;
  idempotencyKeys: string[];
  monthlyRevenue: { month: string; revenue: number; lost: number }[];
  settings: { speed: number; scheduler: boolean; clockOffsetMs: number };
  seq: number;
}

export type DomainEvent =
  | { type: "clock.tick"; quiet?: boolean } // quiet = background scheduler: skip already-handled bookings without logging duplicates
  | { type: "booking.cancelled"; bookingId: string; via?: "sms" | "owner" }
  | { type: "offer.accepted"; offerId: string }
  | { type: "reminder.confirmed"; bookingId: string };
