// Inbound SMS handling (the shape of a Twilio inbound webhook: From + Body).
// Customer replies drive the engine — nothing is simulated on the owner's side.
import { dispatch, type EngineCtx } from "./runner";
import type { DemoState } from "./types";

export type InboundIntent = "accept_offer" | "confirm" | "cancel" | "opt_out" | "opt_in" | "unrecognised" | "unknown_sender";

const digits = (s: string) => s.replace(/\D/g, "").replace(/^0/, "44");

export function findCustomerByPhone(d: DemoState, from: string) {
  const f = digits(from);
  return d.customers.find((c) => digits(c.phone) === f);
}

export function classify(body: string): Exclude<InboundIntent, "unknown_sender"> {
  const t = body.trim().toUpperCase().replace(/[^A-Z ]/g, "").trim();
  const first = t.split(/\s+/)[0] ?? "";
  if (["STOP", "UNSUBSCRIBE", "STOPALL", "END", "QUIT"].includes(first)) return "opt_out";
  if (["START", "UNSTOP", "SUBSCRIBE"].includes(first)) return "opt_in";
  if (["YES", "Y", "YEP", "YEAH", "BOOK"].includes(first)) return "accept_offer";
  if (["C", "CONFIRM", "CONFIRMED"].includes(first)) return "confirm";
  if (["X", "CANCEL", "CANT", "CANNOT"].includes(first)) return "cancel";
  return "unrecognised";
}

export async function handleInboundSms(ctx: EngineCtx, from: string, body: string): Promise<{ intent: InboundIntent; detail: string }> {
  const d = ctx.get();
  const customer = findCustomerByPhone(d, from);
  const alert = (level: "info" | "warning", title: string, text: string) =>
    ctx.update((dd) => {
      dd.alerts.unshift({ id: `alr_in${dd.seq++}`, level, title, body: text, at: dd.now, read: false });
    });

  if (!customer) {
    alert("warning", "SMS from unknown number", `${from}: "${body.slice(0, 120)}"`);
    return { intent: "unknown_sender", detail: "No customer with this number" };
  }

  const intent = classify(body);
  ctx.update((dd) => {
    dd.messages.push({
      id: `msg_${(dd.seq++).toString().padStart(4, "0")}`, customerId: customer.id, phone: customer.phone, body: body.slice(0, 480),
      kind: "reply", direction: "in", status: "delivered", intent, at: dd.now,
    });
  });

  const upcoming = d.bookings
    .filter((b) => b.customerId === customer.id && b.start > d.now && (b.status === "confirmed" || b.status === "pending"))
    .sort((a, b) => a.start.localeCompare(b.start))[0];

  switch (intent) {
    case "opt_out":
      ctx.update((dd) => {
        const c = dd.customers.find((x) => x.id === customer.id)!;
        c.smsConsent = false;
        c.notes = `Texted STOP at ${dd.now.replace("T", " ")}`;
      });
      alert("info", "Customer opted out", `${customer.name} replied STOP. They won't receive any more texts.`);
      return { intent, detail: "SMS consent withdrawn" };
    case "opt_in":
      ctx.update((dd) => {
        const c = dd.customers.find((x) => x.id === customer.id)!;
        c.smsConsent = true;
        c.notes = undefined;
      });
      return { intent, detail: "SMS consent restored" };
    case "accept_offer": {
      const offer = [...d.offers].reverse().find((o) => o.customerId === customer.id && o.status === "sent");
      if (!offer) {
        alert("info", `${customer.name} replied YES`, "There's no open offer for them, so nothing was booked.");
        return { intent, detail: "No open offer" };
      }
      await dispatch(ctx, { type: "offer.accepted", offerId: offer.id });
      return { intent, detail: `Offer ${offer.id} accepted` };
    }
    case "confirm":
      if (!upcoming) return { intent, detail: "No upcoming booking to confirm" };
      await dispatch(ctx, { type: "reminder.confirmed", bookingId: upcoming.id });
      return { intent, detail: `Booking ${upcoming.id} confirmed` };
    case "cancel":
      if (!upcoming) {
        alert("info", `${customer.name} asked to cancel`, "They have no upcoming booking.");
        return { intent, detail: "No upcoming booking" };
      }
      await dispatch(ctx, { type: "booking.cancelled", bookingId: upcoming.id, via: "sms" });
      return { intent, detail: `Booking ${upcoming.id} cancelled` };
    default:
      alert("info", `New message from ${customer.name}`, `"${body.slice(0, 140)}" — needs a personal reply.`);
      return { intent, detail: "Forwarded to owner" };
  }
}
