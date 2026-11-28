// Read-only, compact view of live business data for the AI assistant. Built server-side from the runtime.
import { runtime } from "./runtime";
import { tomorrowOf } from "@/engine/time";

export function assistantSnapshot() {
  const d = runtime().state;
  const c = (id: string) => d.customers.find((x) => x.id === id)!;
  const s = (id: string) => d.services.find((x) => x.id === id)!;
  const tomorrow = tomorrowOf(d.now);
  return {
    business: d.business,
    now: d.now,
    services: d.services.map(({ name, price, durationMin }) => ({ name, price, durationMin })),
    staff: d.staff.map((x) => x.name),
    tomorrow_date: tomorrow,
    bookings: d.bookings.map((b) => ({
      date: b.start.slice(0, 10), time: b.start.slice(11), customer: c(b.customerId).name, service: s(b.serviceId).name,
      price: s(b.serviceId).price, stylist: d.staff.find((x) => x.id === b.staffId)!.name, status: b.status,
      confirmed_by_customer: b.confirmedByCustomer, recovered_from_waitlist: !!b.recoveredFrom,
    })),
    customers: d.customers.map((x) => ({ name: x.name, total_spend: x.totalSpend, visits: x.visits, last_visit: x.lastVisit.slice(0, 10), vip: x.vip, sms_consent: x.smsConsent })),
    vip_note: "The vip flag in this sample data was set for customers whose lifetime spend is over £900. That threshold is a sample-data setting, not a rule the owner has confirmed.",
    data_note: "Customers, bookings, prices and the 6-month revenue history are sample data for a demo salon.",
    waitlist: d.waitlist.map((w) => ({ customer: c(w.customerId).name, service: s(w.serviceId).name, date: w.date, window: `${w.fromHour}:00-${w.toHour}:00`, status: w.status })),
    monthly_revenue_history: d.monthlyRevenue.map((m) => ({ month: m.month, revenue: m.revenue, lost_to_cancellations: m.lost })),
    automations: d.workflows.map((w) => ({ name: w.name, status: w.status })),
    recent_runs: d.runs.slice(0, 40).map((r) => ({ workflow: r.workflowName, status: r.status, summary: r.summary, resolved_by_retry: !!r.resolvedBy })),
    outbound_messages: d.messages.filter((m) => m.direction === "out").map((m) => ({ to: c(m.customerId).name, kind: m.kind, status: m.status, at: m.at })),
    inbound_replies: d.messages.filter((m) => m.direction === "in").map((m) => ({ from: c(m.customerId).name, text: m.body.slice(0, 200), understood_as: m.intent, at: m.at })),
  };
}
