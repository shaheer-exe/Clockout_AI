"use client";
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, Copy, Loader2, ShieldCheck, Trash2, Wand2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageHeader } from "@/components/app/page-header";
import { FlowCanvas } from "@/components/app/flow-canvas";
import { RunBadge } from "@/components/app/status";
import { act, useData } from "@/components/app/live";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  "Text customers 24 hours before their appointment. If someone cancels, offer the slot to people on the waiting list.",
  "Send a reminder 48 hours before each booking",
  "When a booking is cancelled, text up to 2 waitlist customers and tell me",
];

type Review = { ids: string[]; fixes: string[]; unsupported: string[] };

export default function Automations() {
  const data = useData();
  const [selected, setSelected] = useState<string | null>(null);
  const [prompt, setPrompt] = useState(EXAMPLES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);

  const wf = data.workflows.find((w) => w.id === selected) ?? data.workflows[0];
  const run = wf && data.runs.find((r) => r.workflowId === wf.id && r.status !== "duplicate");
  const runCount = (id: string) => data.runs.filter((r) => r.workflowId === id && r.status !== "duplicate").length;

  async function build() {
    setLoading(true);
    setError(null);
    setReview(null);
    try {
      const res = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "workflow", prompt }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Request failed");
      setReview(json as Review);
      setSelected(json.ids[0]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <PageHeader title="Automations" description="Describe what you want in plain English. Claude drafts it, safety checks are added, you switch it on." />

      <Card className="mb-6 gap-0 py-0">
        <div className="flex items-start gap-3 p-4">
          <Wand2 className="mt-2 size-4 shrink-0 text-muted-foreground" />
          <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} placeholder="e.g. Text customers 24 hours before their appointment"
            className="min-h-0 resize-none border-0 bg-transparent p-1 text-[15px] shadow-none focus-visible:ring-0 dark:bg-transparent"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) build(); }} />
          <Button onClick={build} disabled={loading || !prompt.trim()} className="shrink-0">
            {loading ? <Loader2 className="animate-spin" /> : null}
            {loading ? "Drafting" : "Draft automation"}
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5 border-t px-4 py-2.5">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => setPrompt(e)} className="rounded-md px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">{e.length > 64 ? `${e.slice(0, 62)}…` : e}</button>
          ))}
        </div>
        <AnimatePresence initial={false}>
          {error && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="flex items-center gap-2 border-t px-4 py-3 text-sm text-destructive">
                <AlertCircle className="size-4" />{error}. Nothing was created.
                <Link href="/recipes" className="ml-auto text-foreground underline underline-offset-4">Use a recipe instead</Link>
              </div>
            </motion.div>
          )}
          {review && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="grid grid-cols-[1fr_1fr_auto] items-start gap-6 border-t px-4 py-3 text-sm">
                <div>
                  <div className="mb-1 flex items-center gap-1.5 font-medium"><ShieldCheck className="size-4 text-success" />{review.ids.length} draft{review.ids.length > 1 ? "s" : ""} created</div>
                  {review.fixes.length ? review.fixes.map((f) => <div key={f} className="text-xs text-muted-foreground">Added: {f.replace(/^Added /, "")}</div>)
                    : <div className="text-xs text-muted-foreground">Consent check, duplicate guard and delivery verification were already in place.</div>}
                </div>
                <div>
                  <div className="mb-1 font-medium">Left out</div>
                  {review.unsupported.length ? review.unsupported.map((u) => <div key={u} className="text-xs text-warning">{u}</div>)
                    : <div className="text-xs text-muted-foreground">Nothing. Every part of the request is covered.</div>}
                </div>
                <Button onClick={async () => { if (await act({ action: "workflowStatus", ids: review.ids, status: "active" })) setReview(null); }}>
                  Turn on {review.ids.length > 1 ? "both" : ""}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      <div className="grid grid-cols-[320px_1fr] gap-4">
        <div className="space-y-2">
          {data.workflows.length === 0 && (
            <Card><CardContent className="py-2 text-sm text-muted-foreground">No automations yet. Draft one above or <Link href="/recipes" className="text-foreground underline underline-offset-4">start from a recipe</Link>.</CardContent></Card>
          )}
          <AnimatePresence initial={false}>
            {data.workflows.map((w) => (
              <motion.div key={w.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
                <div role="button" tabIndex={0} onClick={() => setSelected(w.id)} onKeyDown={(e) => e.key === "Enter" && setSelected(w.id)}
                  className={cn("rounded-lg border p-3.5 text-left transition-colors", wf?.id === w.id ? "border-primary/50 bg-card" : "bg-card/50 hover:bg-card")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{w.name}</div>
                      <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{w.description}</div>
                    </div>
                    <Switch checked={w.status === "active"} onClick={(e) => e.stopPropagation()} onCheckedChange={(v) => act({ action: "workflowStatus", ids: [w.id], status: v ? "active" : "paused" })} aria-label="Active" />
                  </div>
                  <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Badge variant="outline" className={cn(w.status === "active" ? "text-success" : w.status === "draft" ? "text-warning" : "text-muted-foreground")}>{w.status === "active" ? "On" : w.status === "draft" ? "Draft" : "Paused"}</Badge>
                    <span>{w.source === "ai" ? "Drafted by Claude" : w.source === "recipe" ? "Recipe" : "Copy"}</span>
                    <span>·</span>
                    <span className="tabular">{runCount(w.id)} runs</span>
                    <span className="ml-auto flex">
                      <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-xs" onClick={(e) => { e.stopPropagation(); act({ action: "duplicateWorkflow", id: w.id }); }} aria-label="Duplicate"><Copy /></Button></TooltipTrigger><TooltipContent>Duplicate</TooltipContent></Tooltip>
                      <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-xs" onClick={(e) => { e.stopPropagation(); act({ action: "deleteWorkflow", id: w.id }); }} aria-label="Delete"><Trash2 /></Button></TooltipTrigger><TooltipContent>Delete</TooltipContent></Tooltip>
                    </span>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <Card className="gap-2 py-4">
          {wf ? (
            <>
              <CardHeader className="flex items-start justify-between">
                <div>
                  <CardTitle>{wf.name}</CardTitle>
                  <CardDescription>{run ? `Showing the latest run · ${run.trigger}` : "Hasn't run yet. Steps update live while a run executes."}</CardDescription>
                </div>
                {run && <RunBadge status={run.status} resolved={!!run.resolvedBy} />}
              </CardHeader>
              <FlowCanvas workflow={wf} run={run} />
            </>
          ) : (
            <div className="grid h-[600px] place-items-center text-sm text-muted-foreground">{loading ? "Claude is drafting…" : "Select or create an automation"}</div>
          )}
        </Card>
      </div>
    </div>
  );
}
