// Inbound SMS webhook. Accepts Twilio's form-encoded shape (From, Body) or JSON { from, body }.
// The /phone page posts here, so a reply typed on a real phone takes the same path a carrier webhook would.
import { z } from "zod";
import { refuseCrossSite } from "@/server/guard";
import { inboundSms } from "@/server/runtime";

const Inbound = z.object({ from: z.string().min(3).max(32), body: z.string().trim().min(1).max(480) });

export async function POST(req: Request) {
  const refused = refuseCrossSite(req, { json: false });
  if (refused) return refused;
  let raw: unknown;
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/x-www-form-urlencoded")) {
    const form = new URLSearchParams(await req.text());
    raw = { from: form.get("From") ?? "", body: form.get("Body") ?? "" };
  } else {
    raw = await req.json().catch(() => null);
  }
  const parsed = Inbound.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Expected { from, body }" }, { status: 400 });
  // Acknowledge quickly; any workflow the reply triggers keeps running in the server queue.
  const result = inboundSms(parsed.data.from, parsed.data.body).catch(() => null);
  const quick = await Promise.race([result, new Promise((r) => setTimeout(() => r(null), 300))]);
  return Response.json({ accepted: true, result: quick }, { status: 202 });
}
