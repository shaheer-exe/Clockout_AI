"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, ArrowUp, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/app/page-header";
import { cn } from "@/lib/utils";

const SUGGESTIONS = [
  "Who's booked tomorrow and who hasn't confirmed?",
  "How much did cancellations cost us over the last 6 months?",
  "Which customers are VIPs?",
  "Who hasn't visited in over three months?",
  "Did every text tonight actually get delivered?",
];

type Msg = { role: "user" | "assistant" | "error"; text: string };

export default function Assistant() {
  const [chat, setChat] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.length, loading]);

  async function ask(question: string) {
    if (!question.trim() || loading) return;
    const history = chat.filter((m): m is Msg & { role: "user" | "assistant" } => m.role !== "error");
    setChat((c) => [...c, { role: "user", text: question }]);
    setQ("");
    setLoading(true);
    try {
      const res = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "chat", question, history }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setChat((c) => [...c, { role: "assistant", text: json.answer }]);
    } catch (e) {
      setChat((c) => [...c, { role: "error", text: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Assistant" description="Ask about bookings, customers, revenue or tonight's automations. Answers come only from your live data; it can't send messages or change your bookings or customers." />
      <Card className="flex min-h-[520px] flex-col gap-0 py-0">
        <div className="max-h-[60vh] flex-1 space-y-4 overflow-y-auto p-5">
          {chat.length === 0 && (
            <div className="space-y-1">
              <p className="mb-3 text-sm text-muted-foreground">Try:</p>
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => ask(s)} className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-accent">{s}</button>
              ))}
            </div>
          )}
          <AnimatePresence initial={false}>
            {chat.map((m, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("flex", m.role === "user" && "justify-end")}>
                <div className={cn("max-w-[85%] whitespace-pre-wrap rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
                  m.role === "user" ? "bg-secondary" : m.role === "error" ? "flex gap-2 border border-destructive/40 text-destructive" : "")}>
                  {m.role === "error" && <AlertCircle className="mt-0.5 size-4 shrink-0" />}
                  {m.text}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          {loading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Reading the latest data</div>}
          <div ref={end} />
        </div>
        <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="flex gap-2 border-t p-3">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask a question" className="h-9" />
          <Button type="submit" size="icon-lg" disabled={loading || !q.trim()} aria-label="Send"><ArrowUp /></Button>
        </form>
      </Card>
    </div>
  );
}
