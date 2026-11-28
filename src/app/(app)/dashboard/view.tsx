"use client";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ArrowRight, CalendarX2, MessageSquareText, PhoneOff, Workflow } from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useData } from "@/components/app/live";
import { LiveNumber, RunBadge } from "@/components/app/status";
import { Schedule } from "@/components/app/schedule";
import { PHONE_RE } from "@/engine/runner";
import { tomorrowOf } from "@/engine/time";
import { dayLabel, gbp, hhmm } from "@/lib/utils";

export default function Dashboard() {
  const data = useData();
  const tomorrow = tomorrowOf(data.now);
  const price = (sid: string) => data.services.find((s) => s.id === sid)!.price;
  const customer = (id: string) => data.customers.find((c) => c.id === id)!;

  const tmr = data.bookings.filter((b) => b.start.startsWith(tomorrow));
  const active = tmr.filter((b) => b.status !== "cancelled");
  const unconfirmed = active.filter((b) => !b.confirmedByCustomer);
  const bookedValue = active.reduce((a, b) => a + price(b.serviceId), 0);
  const recovered = data.bookings.filter((b) => b.recoveredFrom).reduce((a, b) => a + price(b.serviceId), 0);
  const delivered = data.messages.filter((m) => m.direction === "out" && m.status === "delivered").length;
  const sent = data.messages.filter((m) => m.direction === "out").length;
  const liveWorkflows = data.workflows.filter((w) => w.status === "active");
  const openSlots = tmr.filter((b) => b.status === "cancelled" && !data.bookings.some((x) => x.recoveredFrom === b.id));

  // Everything in this list is derived from live data and links to where it can be fixed.
  const todo: { key: string; icon: ReactNode; title: string; detail: string; href: string; cta: string; tone: "danger" | "warning" | "neutral" }[] = [];
  for (const r of data.runs.filter((r) => r.status === "needs_attention" && !r.resolvedBy).slice(0, 4))
    todo.push({ key: r.id, icon: <AlertTriangle />, title: r.workflowName, detail: r.summary ?? "A check failed", href: `/activity?run=${r.id}`, cta: "Review", tone: "danger" });
  for (const b of active) {
    const c = customer(b.customerId);
    if (!PHONE_RE.test(c.phone)) todo.push({ key: `ph${c.id}`, icon: <PhoneOff />, title: `${c.name}'s number is invalid`, detail: `Booked ${hhmm(b.start)} tomorrow. They can't get reminders until it's fixed.`, href: `/customers?q=${encodeURIComponent(c.name)}`, cta: "Fix", tone: "warning" });
  }
  for (const b of openSlots) todo.push({ key: `slot${b.id}`, icon: <CalendarX2 />, title: `Open slot ${hhmm(b.start)}`, detail: `${data.services.find((s) => s.id === b.serviceId)!.name} with ${data.staff.find((s) => s.id === b.staffId)!.name} is empty.`, href: "/bookings", cta: "View", tone: "warning" });
  for (const m of data.messages.filter((m) => m.direction === "in" && m.intent === "unrecognised").slice(-3))
    todo.push({ key: m.id, icon: <MessageSquareText />, title: `${customer(m.customerId).name} wrote`, detail: `"${m.body}"`, href: "/customers", cta: "Open", tone: "neutral" });
  if (liveWorkflows.length === 0) todo.push({ key: "setup", icon: <Workflow />, title: "No automations are on", detail: "Reminders and cancellation recovery are off, so nothing will run tonight.", href: "/automations", cta: "Set up", tone: "neutral" });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Good evening, {data.business.owner}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {active.length} appointments tomorrow worth {gbp(bookedValue)}. {liveWorkflows.length} automation{liveWorkflows.length === 1 ? "" : "s"} running.
        </p>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <Stat label="Tomorrow" value={active.length} foot={`${gbp(bookedValue)} booked`} />
        <Stat label="Unconfirmed" value={unconfirmed.length} foot={unconfirmed.length ? unconfirmed.map((b) => customer(b.customerId).name.split(" ")[0]).slice(0, 3).join(", ") : "Everyone has confirmed"} />
        <Stat label="Recovered from waitlist" value={recovered} prefix="£" foot={openSlots.length ? `${openSlots.length} slot still open` : "No open slots"} accent />
        <Stat label="Texts delivered" value={delivered} foot={sent > delivered ? `${sent - delivered} sent but not confirmed delivered` : "Counted only after the carrier confirms"} />
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2">
          <CardHeader>
            <CardTitle>{dayLabel(`${tomorrow}T12:00`, { weekday: "long", day: "numeric", month: "long" })}</CardTitle>
            <CardDescription>Use the ⋯ menu on a booking to cancel it</CardDescription>
            <CardAction><Button variant="ghost" size="sm" asChild><Link href="/bookings">Bookings<ArrowRight /></Link></Button></CardAction>
          </CardHeader>
          <CardContent><Schedule date={tomorrow} hourHeight={48} /></CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Needs you</CardTitle>
              <CardDescription>{todo.length ? `${todo.length} item${todo.length > 1 ? "s" : ""}` : "Nothing right now"}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1">
              {todo.length === 0 && <p className="py-4 text-sm text-muted-foreground">All checks are passing. Go home.</p>}
              <AnimatePresence initial={false}>
                {todo.map((t) => (
                  <motion.div key={t.key} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                    <div className="flex items-start gap-3 rounded-md py-2">
                      <span className={`mt-0.5 [&>svg]:size-4 ${t.tone === "danger" ? "text-destructive" : t.tone === "warning" ? "text-warning" : "text-muted-foreground"}`}>{t.icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium">{t.title}</div>
                        <div className="line-clamp-2 text-xs text-muted-foreground">{t.detail}</div>
                      </div>
                      <Button variant="outline" size="xs" asChild><Link href={t.href}>{t.cta}</Link></Button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </CardContent>
          </Card>

          <Card className="min-h-0 flex-1">
            <CardHeader>
              <CardTitle>Live activity</CardTitle>
              <CardAction><Button variant="ghost" size="sm" asChild><Link href="/activity">All<ArrowRight /></Link></Button></CardAction>
            </CardHeader>
            <CardContent className="max-h-[420px] space-y-0.5 overflow-y-auto">
              {data.runs.length === 0 && <p className="py-4 text-sm text-muted-foreground">No automation has run yet.</p>}
              <AnimatePresence initial={false}>
                {data.runs.slice(0, 25).map((r) => (
                  <motion.div key={r.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
                    <Link href={`/activity?run=${r.id}`} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm">{r.workflowName}</div>
                        <div className="truncate text-xs text-muted-foreground">{r.summary ?? r.trigger}</div>
                      </div>
                      <RunBadge status={r.status} resolved={!!r.resolvedBy} />
                    </Link>
                  </motion.div>
                ))}
              </AnimatePresence>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, foot, prefix, accent }: { label: string; value: number; foot: string; prefix?: string; accent?: boolean }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent>
        <div className="text-xs text-muted-foreground">{label}</div>
        <LiveNumber value={value} prefix={prefix} className={`mt-1 block text-2xl font-semibold tracking-tight ${accent ? "text-primary" : ""}`} />
        <div className="mt-1 truncate text-xs text-muted-foreground">{foot}</div>
      </CardContent>
    </Card>
  );
}
