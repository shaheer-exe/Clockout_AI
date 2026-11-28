// Node catalogue + schema shared by the AI generator, the canvas and the runner.
// The LLM can only produce nodes from this closed list; lint() then enforces safety rules.
import { z } from "zod";
import { NODE_TYPES, type WfNode, type Workflow } from "./types";

export const NODE_CATALOG: Record<WfNode["type"], { title: string; describe: string }> = {
  "trigger.before_appointment": { title: "Before appointment", describe: "Time trigger: fires N hours before each booking (use hours)." },
  "trigger.booking_cancelled": { title: "Booking cancelled", describe: "Event trigger: a customer cancels a booking." },
  "check.booking_active": { title: "Booking still active", describe: "Pre-check: booking not cancelled and in the future." },
  "check.sms_consent": { title: "SMS consent", describe: "Pre-check: customer opted in to SMS and has a valid phone." },
  "check.not_already_sent": { title: "Not already sent", describe: "Pre-check: prevents duplicate messages for the same booking." },
  "find.waitlist_matches": { title: "Match waitlist", describe: "Find waitlist customers wanting the same service at that time (use max)." },
  "action.send_sms": { title: "Send SMS", describe: "Send an SMS. template must be 'reminder' or 'offer'." },
  "verify.delivery": { title: "Verify delivery", describe: "Post-check: confirm the provider delivered each message." },
  "action.notify_owner": { title: "Notify owner", describe: "Post a summary to the owner's dashboard." },
};

export const GeneratedSchema = z.object({
  workflows: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      nodes: z.array(
        z.object({
          type: z.enum(NODE_TYPES),
          label: z.string(),
          hours: z.number().nullable(),
          template: z.enum(["reminder", "offer"]).nullable(),
          max: z.number().nullable(),
        }),
      ),
    }),
  ),
  unsupported: z.array(z.string()), // parts of the request the catalogue can't express — shown to the user, never faked
});
export type Generated = z.infer<typeof GeneratedSchema>;

/** Enforce safety invariants on AI output. Returns the fixed workflow + human-readable fixes. */
export function lintWorkflow(g: Generated["workflows"][number], idx: number, now: string): { workflow: Workflow; fixes: string[] } {
  const fixes: string[] = [];
  let nodes = g.nodes.map((n, i) => ({ ...n, id: `n${i + 1}` })) as WfNode[];
  const trigIdx = nodes.findIndex((n) => n.type.startsWith("trigger"));
  if (trigIdx === -1) throw new Error(`Workflow "${g.name}" has no trigger`);
  if (trigIdx !== 0) {
    nodes = [nodes[trigIdx], ...nodes.filter((_, i) => i !== trigIdx)];
    fixes.push("Moved trigger to the start");
  }
  const trigger = nodes[0];
  const out: WfNode[] = [trigger];
  for (const n of nodes.slice(1)) {
    if (n.type.startsWith("trigger")) { fixes.push("Removed extra trigger"); continue; }
    if (n.type === "find.waitlist_matches" && trigger.type !== "trigger.booking_cancelled") {
      fixes.push("Removed waitlist matching (it only works after a cancellation)");
      continue;
    }
    if (n.type === "action.send_sms") {
      // The text must fit the trigger: offers only after a cancellation, reminders only before an appointment.
      const wanted = trigger.type === "trigger.booking_cancelled" ? "offer" : "reminder";
      if (n.template !== wanted) {
        if (n.template) fixes.push(`Changed the "${n.template}" text to "${wanted}" to fit the trigger`);
        n.template = wanted;
      }
      if (trigger.type === "trigger.booking_cancelled" && !out.some((x) => x.type === "find.waitlist_matches")) {
        out.push({ id: "", type: "find.waitlist_matches", label: "Match waitlist", max: 3 });
        fixes.push("Added waitlist matching before sending offers");
      }
      if (trigger.type === "trigger.before_appointment" && !out.some((x) => x.type === "check.booking_active")) {
        out.push({ id: "", type: "check.booking_active", label: "Booking still active" });
        fixes.push("Added 'booking still active' pre-check");
      }
      if (!out.some((x) => x.type === "check.sms_consent")) {
        out.push({ id: "", type: "check.sms_consent", label: "SMS consent & valid phone" });
        fixes.push("Added required SMS-consent check");
      }
      if (!out.some((x) => x.type === "check.not_already_sent")) {
        out.push({ id: "", type: "check.not_already_sent", label: "Not already sent" });
        fixes.push("Added duplicate-send guard");
      }
    }
    out.push(n);
  }
  // Every send must be followed by delivery verification.
  const sendIdx = out.findIndex((n) => n.type === "action.send_sms");
  if (sendIdx !== -1 && !out.slice(sendIdx).some((n) => n.type === "verify.delivery")) {
    out.splice(sendIdx + 1, 0, { id: "", type: "verify.delivery", label: "Verify delivery" });
    fixes.push("Added delivery verification after send");
  }
  // The model can return any number. Keep the lead time and the recipient limit sensible.
  if (trigger.type === "trigger.before_appointment") trigger.hours = Math.min(168, Math.max(1, Math.round(trigger.hours ?? 24)));
  for (const n of out) if (n.type === "find.waitlist_matches") n.max = Math.min(5, Math.max(1, Math.round(n.max ?? 3)));
  return {
    workflow: {
      id: `wf_ai_${Date.now().toString(36)}_${idx}`,
      name: g.name,
      description: g.description,
      status: "draft",
      source: "ai",
      createdAt: now,
      nodes: out.map((n, i) => ({ ...n, id: `n${i + 1}` })),
    },
    fixes,
  };
}
