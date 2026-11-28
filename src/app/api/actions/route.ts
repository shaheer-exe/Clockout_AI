// Owner actions. Every request is validated; engine work is queued and runs on the server.
import { ActionSchema, applyAction } from "@/runtime/actions";
import { refuseCrossSite } from "@/server/guard";
import { runtime } from "@/server/runtime";

export async function POST(req: Request) {
  const refused = refuseCrossSite(req, { json: true });
  if (refused) return refused;
  const parsed = ActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid action" }, { status: 400 });
  const result = await applyAction(runtime(), parsed.data);
  return Response.json(result.body, { status: result.status });
}
