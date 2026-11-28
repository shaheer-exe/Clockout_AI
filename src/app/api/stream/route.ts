// Server-Sent Events: pushes a fresh snapshot to the browser whenever server state changes.
import { subscribe } from "@/server/runtime";
import { fullSnapshot, phoneSnapshot } from "@/server/snapshot";

export async function GET(req: Request) {
  const view = new URL(req.url).searchParams.get("view") === "phone" ? "phone" : "full";
  const snap = view === "phone" ? phoneSnapshot : fullSnapshot;
  const enc = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(chunk));
        } catch {
          cleanup();
        }
      };
      const send = () => write(`data: ${JSON.stringify(snap())}\n\n`);
      send();
      const unsubscribe = subscribe(send);
      const heartbeat = setInterval(() => write(`: ping\n\n`), 15_000);
      cleanup = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
