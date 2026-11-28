// Claude integration. Two modes, neither of which can execute actions:
//  - "workflow": natural language -> structured workflow JSON (validated + linted, saved as a DRAFT by the client)
//  - "chat":     answer questions grounded ONLY in the read-only business snapshot sent by the client
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { GeneratedSchema, NODE_CATALOG, lintWorkflow } from "@/engine/catalog";
import { mutate, runtime } from "@/server/runtime";
import { assistantSnapshot } from "@/server/assistantSnapshot";

const MODEL = "claude-opus-5-5";
const client = new Anthropic();

const catalogText = Object.entries(NODE_CATALOG)
  .map(([type, v]) => `- ${type}: ${v.describe}`)
  .join("\n");

const WORKFLOW_SYSTEM = `You convert a small-business owner's plain-English automation request into workflows for a salon automation platform.
Each workflow is a LINEAR list of nodes. The first node must be a trigger. Use ONLY these node types:
${catalogText}

Rules:
- One workflow per trigger. If the request describes two triggers (e.g. reminders AND cancellations), return two workflows.
- Always include safety checks before sending (booking still active for reminders, SMS consent, not already sent) and verify.delivery after every send_sms.
- For cancellation recovery: trigger.booking_cancelled -> find.waitlist_matches -> checks -> action.send_sms (template "offer") -> verify.delivery -> action.notify_owner.
- Labels are short (max 5 words), friendly, owner-facing.
- Set unused fields (hours, template, max) to null.
- If part of the request cannot be expressed with these nodes (e.g. email, discounts, payments), list it in "unsupported" instead of approximating it.`;

const CHAT_SYSTEM = `You are the AI business assistant inside a salon management app. You answer the owner's questions.
You will receive a JSON snapshot of the business data. Answer ONLY from that snapshot.
- Never invent customers, numbers, bookings or results. If the data needed is not in the snapshot, say so plainly.
- You cannot perform actions yourself. If the owner asks for an action, explain which automation or button in the app does it (e.g. "Automations > describe it", "Recipes", "Bookings").
- Do not claim any message was sent unless the snapshot shows it with status "delivered".
- Be concise and warm: short paragraphs or bullet lists, use £ for money. Max ~120 words.`;

export async function POST(req: Request) {
  let body: { mode?: string; prompt?: string; question?: string; history?: { role: "user" | "assistant"; text: string }[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    if (body.mode === "workflow") {
      if (!body.prompt?.trim()) return Response.json({ error: "Describe the automation first." }, { status: 400 });
      const res = await client.beta.messages.parse({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(GeneratedSchema) },
        system: WORKFLOW_SYSTEM,
        messages: [{ role: "user", content: body.prompt }],
      });
      if (res.stop_reason === "refusal") return Response.json({ error: "The AI declined this request." }, { status: 422 });
      if (!res.parsed_output) return Response.json({ error: "AI returned an invalid workflow — nothing was created." }, { status: 502 });
      const g = res.parsed_output;
      if (g.workflows.length === 0)
        return Response.json({ error: "Nothing in that request maps to an automation I can build.", unsupported: g.unsupported }, { status: 422 });
      // Lint (adds mandatory safety checks) and save as DRAFTS on the server. Never auto-activated.
      const linted = g.workflows.map((w, i) => lintWorkflow(w, i, runtime().state.now));
      await mutate("AI draft", (d) => {
        d.workflows.unshift(...linted.map((l) => l.workflow));
      });
      return Response.json({ ids: linted.map((l) => l.workflow.id), fixes: [...new Set(linted.flatMap((l) => l.fixes))], unsupported: g.unsupported, model: res.model });
    }

    if (body.mode === "chat") {
      if (!body.question?.trim()) return Response.json({ error: "Ask a question first." }, { status: 400 });
      const res = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: CHAT_SYSTEM,
        messages: [
          // Earlier turns (text only) so follow-up questions make sense.
          ...(body.history ?? []).slice(-8).map((m) => ({ role: m.role, content: m.text })),
          {
            role: "user" as const,
            // Built on the server from live state — the browser cannot inject data.
            content: `<business_snapshot>\n${JSON.stringify(assistantSnapshot())}\n</business_snapshot>\n\nOwner's question: ${body.question}`,
          },
        ],
      });
      if (res.stop_reason === "refusal") return Response.json({ error: "The AI declined this request." }, { status: 422 });
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
      return Response.json({ answer: text, model: res.model });
    }

    return Response.json({ error: "Unknown mode" }, { status: 400 });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError)
      return Response.json({ error: "AI unavailable: ANTHROPIC_API_KEY is missing or invalid." }, { status: 503 });
    if (error instanceof Anthropic.RateLimitError)
      return Response.json({ error: "AI is rate-limited — try again in a moment." }, { status: 429 });
    if (error instanceof Anthropic.APIError)
      return Response.json({ error: `AI error ${error.status}: ${error.message}` }, { status: 502 });
    return Response.json({ error: `AI unavailable: ${String(error)}` }, { status: 503 });
  }
}
