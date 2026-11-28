"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, ChevronDown, FlaskConical, Loader2, RotateCw, XCircle } from "lucide-react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PageHeader } from "@/components/app/page-header";
import { LiveNumber, RunBadge, StepBadge, stepDot } from "@/components/app/status";
import { act, useData } from "@/components/app/live";
import { runAllScenarios, type ScenarioResult } from "@/engine/scenarios";
import type { RunStatus, Step } from "@/engine/types";
import { cn, hhmm } from "@/lib/utils";

type Filter = "all" | RunStatus;

export default function ActivityPage() {
  const data = useData();
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("run");
    if (id) setSel(id); // eslint-disable-line react-hooks/set-state-in-effect -- read deep link once on mount
  }, []);

  const runs = data.runs.filter((r) => filter === "all" || r.status === filter);
  const run = data.runs.find((r) => r.id === sel) ?? runs[0];
  const count = (s: RunStatus) => data.runs.filter((r) => r.status === s && !(s === "needs_attention" && r.resolvedBy)).length;
  const out = data.messages.filter((m) => m.direction === "out");
  const accepted = out.filter((m) => !["attempted", "failed"].includes(m.status)).length;
  const delivered = out.filter((m) => m.status === "delivered").length;

  return (
    <div>
      <PageHeader title="Activity & checks" description="A run only counts as done when every check passes and every text is confirmed delivered." />

      <div className="mb-4 grid grid-cols-5 gap-4">
        <Metric label="Verified runs" value={count("succeeded")} />
        <Metric label="Need attention" value={count("needs_attention")} danger={count("needs_attention") > 0} />
        <Metric label="Stopped by a check" value={count("skipped")} />
        <Metric label="Duplicates blocked" value={count("duplicate")} />
        <Card className="gap-1 py-4">
          <CardContent>
            <div className="text-xs text-muted-foreground">Texts: attempted → accepted → delivered</div>
            <div className="mt-1 flex items-baseline gap-2 text-2xl font-semibold tracking-tight">
              <LiveNumber value={out.length} /><span className="text-sm text-muted-foreground">→</span>
              <LiveNumber value={accepted} /><span className="text-sm text-muted-foreground">→</span>
              <LiveNumber value={delivered} className="text-success" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-[380px_1fr] gap-4">
        <Card className="h-[calc(100vh-15rem)] min-h-[520px] gap-0 py-0">
          <div className="border-b p-2">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              <TabsList className="w-full">
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="succeeded">Verified</TabsTrigger>
                <TabsTrigger value="needs_attention">Attention</TabsTrigger>
                <TabsTrigger value="skipped">Skipped</TabsTrigger>
                <TabsTrigger value="duplicate">Dupes</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <ScrollArea className="min-h-0 flex-1">
            <div className="p-1.5">
              {runs.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No runs here.</p>}
              <AnimatePresence initial={false}>
                {runs.map((r) => (
                  <motion.button layout key={r.id} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} onClick={() => setSel(r.id)}
                    className={cn("flex w-full items-start gap-3 rounded-md px-2.5 py-2 text-left", run?.id === r.id ? "bg-accent" : "hover:bg-accent/50")}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{r.workflowName}</div>
                      <div className="truncate text-xs text-muted-foreground">{r.trigger}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <RunBadge status={r.status} resolved={!!r.resolvedBy} />
                      <span className="font-mono text-[10px] text-muted-foreground">{hhmm(r.startedAt)} · {r.id}</span>
                    </div>
                  </motion.button>
                ))}
              </AnimatePresence>
            </div>
          </ScrollArea>
        </Card>

        <div className="space-y-4">
          <Card>
            {run ? (
              <>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">{run.workflowName}<RunBadge status={run.status} resolved={!!run.resolvedBy} /></CardTitle>
                  <CardDescription>
                    {run.trigger} · {hhmm(run.startedAt)} · <span className="font-mono">key {run.idempotencyKey}</span>
                  </CardDescription>
                  {run.status === "needs_attention" && !run.resolvedBy && run.workflowId !== "sys_offer_accept" && (
                    <CardAction><Button variant="outline" size="sm" onClick={() => act({ action: "retryRun", runId: run.id })}><RotateCw />Retry safely</Button></CardAction>
                  )}
                </CardHeader>
                <CardContent>
                  {run.summary && <p className={cn("mb-4 text-sm", run.status === "needs_attention" && !run.resolvedBy ? "text-destructive" : "text-muted-foreground")}>{run.summary}</p>}
                  {run.status === "duplicate" ? (
                    <p className="text-sm text-muted-foreground">This event had already been handled. It was logged and ignored, so nobody was contacted twice.</p>
                  ) : (
                    <ol>{run.steps.map((s, i) => <StepRow key={s.id} step={s} last={i === run.steps.length - 1} />)}</ol>
                  )}
                </CardContent>
              </>
            ) : (
              <CardContent className="py-10 text-center text-sm text-muted-foreground">When an automation runs, every check and API response shows up here.</CardContent>
            )}
          </Card>
          <TestLab />
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent>
        <div className="text-xs text-muted-foreground">{label}</div>
        <LiveNumber value={value} className={cn("mt-1 block text-2xl font-semibold tracking-tight", danger && "text-destructive")} />
      </CardContent>
    </Card>
  );
}

function StepRow({ step, last }: { step: Step; last: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <motion.li layout className="relative pb-4 pl-6">
      {!last && <span className="absolute bottom-0 left-[5px] top-4 w-px bg-border" />}
      <span className={cn("absolute left-0 top-1.5 size-[11px] rounded-full ring-4 ring-card transition-colors", stepDot[step.status], step.status === "running" && "animate-pulse")} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-12 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{step.kind}</span>
        <span className="text-sm font-medium">{step.label}</span>
        <StepBadge status={step.status} />
        {step.attempts > 0 && <span className="text-xs text-muted-foreground tabular">{step.attempts} API call{step.attempts > 1 ? "s" : ""}</span>}
        {step.providerResponses.length > 0 && (
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => setOpen(!open)}>Raw responses<ChevronDown className={cn("transition-transform", open && "rotate-180")} /></Button>
        )}
      </div>
      {step.detail && <p className="ml-14 mt-0.5 text-xs text-muted-foreground">{step.detail}</p>}
      {step.items.length > 0 && (
        <div className="ml-14 mt-1.5 space-y-1">
          {step.items.map((it, i) => (
            <div key={i} className="flex items-center gap-2 text-xs">
              <StepBadge status={it.status} />
              <span className="font-medium">{it.label}</span>
              <span className="truncate text-muted-foreground">{it.detail}</span>
            </div>
          ))}
        </div>
      )}
      <AnimatePresence>
        {open && (
          <motion.pre initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="ml-14 mt-2 overflow-hidden rounded-md border bg-background p-2.5 font-mono text-[11px] text-muted-foreground">
            {JSON.stringify(step.providerResponses, null, 2)}
          </motion.pre>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

function TestLab() {
  const [results, setResults] = useState<ScenarioResult[] | null>(null);
  const [running, setRunning] = useState(false);
  async function go() {
    setRunning(true);
    setResults(await runAllScenarios());
    setRunning(false);
  }
  const passed = results?.filter((r) => r.pass).length ?? 0;
  const assertions = results?.reduce((a, r) => a + r.assertions.length, 0) ?? 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FlaskConical className="size-4 text-muted-foreground" />Test lab</CardTitle>
        <CardDescription>Runs the real engine on a throwaway copy of the salon: duplicates, outages, bad numbers, double-booking.</CardDescription>
        <CardAction><Button size="sm" onClick={go} disabled={running}>{running && <Loader2 className="animate-spin" />}Run {results ? "again" : "checks"}</Button></CardAction>
      </CardHeader>
      {results && (
        <CardContent>
          <p className="mb-3 text-sm"><span className={cn("font-semibold tabular", passed === results.length ? "text-success" : "text-destructive")}>{passed}/{results.length}</span> <span className="text-muted-foreground">scenarios passed · {assertions} assertions</span></p>
          <div className="grid grid-cols-2 gap-2">
            {results.map((r, i) => (
              <motion.div key={r.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                className={cn("rounded-md border p-3", r.pass ? "" : "border-destructive/40")}>
                <div className="flex items-start gap-2 text-sm font-medium">
                  {r.pass ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
                  {r.name}
                </div>
                <ul className="ml-6 mt-1 space-y-0.5">
                  {r.assertions.map((a, j) => (
                    <li key={j} className={cn("text-xs", a.pass ? "text-muted-foreground" : "text-destructive")}>{a.pass ? "✓" : "✗"} {a.label}{!a.pass && a.detail ? ` (${a.detail})` : ""}</li>
                  ))}
                </ul>
              </motion.div>
            ))}
          </div>
        </CardContent>
      )}
    </Card>
  );
}
