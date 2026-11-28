// Owner actions. Every request is validated; engine work is queued and runs on the server.
import { z } from "zod";
import { RECIPES } from "@/engine/recipes";
import { PHONE_RE } from "@/engine/runner";
import { findCustomerByPhone } from "@/engine/inbound";
import { refuseCrossSite } from "@/server/guard";
import { fireEvent, mutateNow, resetState, retry, runtime, setClock } from "@/server/runtime";

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("runSchedule") }),
  z.object({ action: z.literal("cancelBooking"), bookingId: z.string(), replay: z.boolean().optional() }),
  z.object({ action: z.literal("retryRun"), runId: z.string() }),
  z.object({ action: z.literal("smsMode"), mode: z.enum(["ok", "transient_fail", "permanent_fail", "accepted_not_delivered"]) }),
  z.object({ action: z.literal("workflowStatus"), ids: z.array(z.string()).min(1), status: z.enum(["active", "paused", "draft"]) }),
  z.object({ action: z.literal("deleteWorkflow"), id: z.string() }),
  z.object({ action: z.literal("duplicateWorkflow"), id: z.string() }),
  z.object({ action: z.literal("installRecipe"), recipeId: z.string() }),
  z.object({ action: z.literal("updateCustomer"), id: z.string(), phone: z.string().max(32).optional(), smsConsent: z.boolean().optional() }),
  z.object({ action: z.literal("markAlertsRead") }),
  z.object({ action: z.literal("settings"), speed: z.number().min(0).max(2).optional(), scheduler: z.boolean().optional() }),
  z.object({ action: z.literal("clock"), mode: z.enum(["evening", "live"]) }),
  z.object({ action: z.literal("reset") }),
]);
export type ActionInput = z.infer<typeof Action>;

const ok = () => Response.json({ ok: true });
const queued = () => Response.json({ queued: true }, { status: 202 });
const background = (p: Promise<unknown>) => void p.catch(() => undefined);

export async function POST(req: Request) {
  const refused = refuseCrossSite(req, { json: true });
  if (refused) return refused;
  const parsed = Action.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid action" }, { status: 400 });
  const a = parsed.data;

  switch (a.action) {
    case "runSchedule":
      background(fireEvent({ type: "clock.tick" }, "Run schedule now"));
      return queued();
    case "cancelBooking":
      background(fireEvent({ type: "booking.cancelled", bookingId: a.bookingId, via: "owner" }, a.replay ? "Replayed cancellation" : "Owner cancellation"));
      return queued();
    case "retryRun":
      background(retry(a.runId));
      return queued();
    case "smsMode":
      mutateNow((d) => { d.provider.mode = a.mode; });
      return ok();
    case "markAlertsRead":
      mutateNow((d) => d.alerts.forEach((x) => (x.read = true)));
      return ok();
    case "settings":
      mutateNow((d) => {
        if (a.speed !== undefined) d.settings.speed = a.speed;
        if (a.scheduler !== undefined) d.settings.scheduler = a.scheduler;
      });
      return ok();
    case "clock":
      await setClock(a.mode);
      return ok();
    case "reset":
      await resetState();
      return ok();
    case "workflowStatus":
      // Applied immediately (not queued behind running jobs); a run already in progress keeps its snapshot of active workflows.
      mutateNow((d) => {
        for (const w of d.workflows) if (a.ids.includes(w.id)) w.status = a.status;
      });
      return ok();
    case "deleteWorkflow":
      mutateNow((d) => { d.workflows = d.workflows.filter((w) => w.id !== a.id); });
      return ok();
    case "duplicateWorkflow":
      mutateNow((d) => {
        const w = d.workflows.find((x) => x.id === a.id);
        if (w) d.workflows.unshift({ ...structuredClone(w), id: `${w.id}_copy${d.seq++}`, name: `${w.name} (copy)`, status: "draft", source: "user", createdAt: d.now });
      });
      return ok();
    case "installRecipe": {
      const recipe = RECIPES.find((r) => r.id === a.recipeId && r.live);
      if (!recipe) return Response.json({ error: "Recipe not available" }, { status: 404 });
      mutateNow((d) => {
        if (!d.workflows.some((w) => w.id === recipe.workflow.id)) d.workflows.unshift({ ...structuredClone(recipe.workflow), status: "active", createdAt: d.now });
      });
      return ok();
    }
    case "updateCustomer": {
      if (a.phone !== undefined) {
        // Replies are matched to customers by number, so two customers must never share one.
        const clash = findCustomerByPhone(runtime().state, a.phone);
        if (clash && clash.id !== a.id) return Response.json({ error: `That number already belongs to ${clash.name}` }, { status: 409 });
      }
      mutateNow((d) => {
        const c = d.customers.find((x) => x.id === a.id);
        if (!c) return;
        if (a.phone !== undefined) c.phone = a.phone.trim();
        if (a.smsConsent !== undefined) c.smsConsent = a.smsConsent;
        if (a.phone !== undefined && PHONE_RE.test(c.phone) && c.notes?.startsWith("Phone")) c.notes = undefined;
      });
      return ok();
    }
  }
}
