import type { Workflow } from "./types";

export interface Recipe {
  id: string;
  name: string;
  tagline: string;
  category: string;
  live: boolean;
  preinstalled: boolean;
  impact: string;
  workflow: Workflow;
}

const at = "2026-12-03T18:00";

export const REMINDER_WORKFLOW: Workflow = {
  id: "wf_reminders",
  name: "Appointment Reminders",
  description: "Text every customer 24 hours before their appointment — verified, never duplicated.",
  status: "active",
  source: "recipe",
  createdAt: at,
  nodes: [
    { id: "n1", type: "trigger.before_appointment", label: "24h before appointment", hours: 24 },
    { id: "n2", type: "check.booking_active", label: "Booking still active" },
    { id: "n3", type: "check.sms_consent", label: "SMS consent & valid phone" },
    { id: "n4", type: "check.not_already_sent", label: "Reminder not already sent" },
    { id: "n5", type: "action.send_sms", label: "Send reminder SMS", template: "reminder" },
    { id: "n6", type: "verify.delivery", label: "Verify delivery" },
  ],
};

export const CANCELLATION_WORKFLOW: Workflow = {
  id: "wf_cancel_recovery",
  name: "Last-Minute Cancellation Recovery",
  description: "When someone cancels, offer the slot to matching waitlist customers and fill it automatically.",
  status: "active",
  source: "recipe",
  createdAt: at,
  nodes: [
    { id: "n1", type: "trigger.booking_cancelled", label: "Booking cancelled" },
    { id: "n2", type: "find.waitlist_matches", label: "Match waitlist (service + time)", max: 3 },
    { id: "n3", type: "check.sms_consent", label: "SMS consent & valid phone" },
    { id: "n4", type: "check.not_already_sent", label: "Offer not already sent" },
    { id: "n5", type: "action.send_sms", label: "Send personalised offers", template: "offer" },
    { id: "n6", type: "verify.delivery", label: "Verify delivery" },
    { id: "n7", type: "action.notify_owner", label: "Notify owner" },
  ],
};

const stub = (id: string, name: string): Workflow => ({
  id, name, description: "", status: "draft", source: "recipe", createdAt: at, nodes: [],
});

export const RECIPES: Recipe[] = [
  { id: "r_reminders", name: "Appointment Reminders", tagline: "SMS 24h before, confirmation requests, no duplicates.", category: "Bookings", live: true, preinstalled: false, impact: "Cuts no-shows ~30%", workflow: REMINDER_WORKFLOW },
  { id: "r_cancel", name: "Cancellation Recovery", tagline: "Fill last-minute gaps from your waiting list.", category: "Bookings", live: true, preinstalled: false, impact: "Recovers lost revenue", workflow: CANCELLATION_WORKFLOW },
  { id: "r_vip", name: "VIP Loyalty Programme", tagline: "Auto-assign VIPs by spend & frequency, send rewards.", category: "Loyalty", live: false, preinstalled: false, impact: "Retention", workflow: stub("wf_vip", "VIP Loyalty") },
  { id: "r_reactivate", name: "Customer Reactivation", tagline: "Win back customers who haven't visited in 3–6 months.", category: "Marketing", live: false, preinstalled: false, impact: "Win-backs", workflow: stub("wf_react", "Reactivation") },
  { id: "r_gift", name: "Gift Cards & Promotions", tagline: "Birthday gifts and seasonal campaigns.", category: "Marketing", live: false, preinstalled: false, impact: "New revenue", workflow: stub("wf_gift", "Gift cards") },
  { id: "r_invoice", name: "Invoices & Payments", tagline: "Invoices from bookings, payment links, chasers.", category: "Finance", live: false, preinstalled: false, impact: "Faster cash", workflow: stub("wf_inv", "Invoices") },
  { id: "r_rota", name: "Staff Rota", tagline: "Weekly schedules, gap detection, shift alerts.", category: "Team", live: false, preinstalled: false, impact: "Hours saved", workflow: stub("wf_rota", "Rota") },
];
