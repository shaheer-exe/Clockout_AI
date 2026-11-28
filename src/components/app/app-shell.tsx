"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { toast } from "sonner";
import {
  Activity, BarChart3, Bell, BookOpen, CalendarDays, LayoutDashboard, MessageSquare, Plug, Settings, Smartphone,
  Sparkles, Users, Workflow, Loader2, QrCode, Play, MessageSquareX, RotateCcw, ChevronDown, ChevronUp, AlertTriangle, CheckCircle2, Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";
import { act, sendInboundSms, useClock, useData, useLive } from "./live";
import { PhoneView } from "./phone-view";
import { cn } from "@/lib/utils";
import { STATIC_DEMO } from "@/lib/static-demo";
import { BRAND } from "@/lib/brand";
import type { SmsMode } from "@/engine/types";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/automations", label: "Automations", icon: Workflow },
  { href: "/recipes", label: "Recipes", icon: BookOpen },
  { href: "/assistant", label: "Assistant", icon: Sparkles },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/bookings", label: "Bookings", icon: CalendarDays },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/activity", label: "Activity & checks", icon: Activity },
  { href: "/integrations", label: "Integrations", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { snap, status } = useLive();
  if (!snap) return <LoadingShell status={status} />;
  return <Shell>{children}</Shell>;
}

function LoadingShell({ status }: { status: string }) {
  return (
    <div className="flex h-full">
      <div className="w-56 border-r bg-sidebar p-4"><Skeleton className="h-6 w-28" /></div>
      <div className="flex-1 p-8">
        <Skeleton className="mb-6 h-8 w-64" />
        <div className="grid grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        <p className="mt-6 text-sm text-muted-foreground">{status === "reconnecting" ? "Can't reach the server — retrying…" : "Connecting to live data…"}</p>
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const data = useData();
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneCustomer, setPhoneCustomer] = useState<string | null>(null);
  const attention = data.runs.filter((r) => r.status === "needs_attention" && !r.resolvedBy).length;
  useAlertToasts();

  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col border-r bg-sidebar">
        <div className="flex h-14 items-center gap-2 px-4">
          <div className="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground"><ClockGlyph /></div>
          <span className="font-semibold tracking-tight">{BRAND.name}</span>
        </div>
        <nav className="flex-1 space-y-0.5 px-2 py-2">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = path.startsWith(href);
            return (
              <Link key={href} href={href} className={cn("relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors", active ? "text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground")}>
                {active && <motion.span layoutId="nav" className="absolute inset-0 rounded-md bg-sidebar-accent" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <Icon className={cn("relative size-4", active && "text-primary")} />
                <span className="relative">{label}</span>
                {href === "/activity" && attention > 0 && <span className="relative ml-auto rounded bg-destructive/15 px-1.5 text-[11px] font-medium text-destructive tabular">{attention}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="border-t p-3 text-xs">
          <div className="font-medium">{data.business.name}</div>
          <div className="text-muted-foreground">{data.business.owner} · Owner</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Header phoneOpen={phoneOpen} onTogglePhone={() => setPhoneOpen((v) => !v)} />
        <div className="flex min-h-0 flex-1">
          <main className="min-w-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[1360px] px-8 pb-28 pt-6">{children}</div>
          </main>
          <AnimatePresence>
            {phoneOpen && (
              <motion.aside initial={{ width: 0, opacity: 0 }} animate={{ width: 340, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="flex shrink-0 flex-col overflow-hidden border-l bg-sidebar">
                <div className="flex h-11 shrink-0 items-center justify-between border-b px-3">
                  <span className="text-sm font-medium">Customer phone</span>
                  {!STATIC_DEMO && <PhoneQrDialog />}
                </div>
                <PhoneView className="min-h-0 flex-1" data={data} selected={phoneCustomer} onSelect={setPhoneCustomer} />
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      </div>
      <PresenterBar />
    </div>
  );
}

function ClockGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="8" cy="8" r="6" /><path d="M8 4.8V8l2.2 1.4" />
    </svg>
  );
}

function Header({ phoneOpen, onTogglePhone }: { phoneOpen: boolean; onTogglePhone: () => void }) {
  const { snap, status } = useLive();
  const data = useData();
  const now = useClock(data.settings.clockOffsetMs);
  const busy = snap!.meta.busy > 0;
  const shifted = Math.abs(data.settings.clockOffsetMs) > 60_000;
  const mode = data.provider.mode;

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b px-6">
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">{now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>
            <span className="font-mono tabular">{now.toLocaleTimeString("en-GB")}</span>
            {shifted && <Badge variant="outline" className="text-muted-foreground">demo clock</Badge>}
            {STATIC_DEMO && (
              <Tooltip>
                <TooltipTrigger asChild><Badge variant="outline" className="border-primary/40 text-primary">Browser demo</Badge></TooltipTrigger>
                <TooltipContent className="max-w-64">Everything runs inside this page and is saved in this browser. Texts are mock, and Claude drafting is off. Run the app locally for the full version.</TooltipContent>
              </Tooltip>
            )}
          </div>
        </TooltipTrigger>
        <TooltipContent>{shifted ? "Clock started at 7 PM for the demo and runs in real time. Change in Settings." : "Real time"}</TooltipContent>
      </Tooltip>
      <Separator orientation="vertical" className="h-5" />
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className={cn("size-1.5 rounded-full", status === "live" ? "bg-success" : "animate-pulse bg-warning")} />
        {status === "live" ? "Live" : "Reconnecting"}
      </span>
      <AnimatePresence>
        {busy && (
          <motion.span initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5 text-xs text-primary">
            <Loader2 className="size-3 animate-spin" /> {snap!.meta.lastEvent ?? "Working"}
          </motion.span>
        )}
      </AnimatePresence>
      <div className="ml-auto flex items-center gap-2">
        <Link href="/integrations">
          <Badge variant="outline" className={cn("gap-1.5", mode === "ok" ? "text-muted-foreground" : "border-destructive/40 text-destructive")}>
            <span className={cn("size-1.5 rounded-full", mode === "ok" ? "bg-success" : "bg-destructive")} />
            SMS (mock): {MODE_LABEL[mode]}
          </Badge>
        </Link>
        <AlertsMenu />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant={phoneOpen ? "secondary" : "ghost"} size="icon" onClick={onTogglePhone} aria-label="Customer phone"><Smartphone /></Button>
          </TooltipTrigger>
          <TooltipContent>Customer phone</TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}

const MODE_LABEL: Record<SmsMode, string> = { ok: "healthy", transient_fail: "flaky", permanent_fail: "outage", accepted_not_delivered: "undelivered" };

function AlertIcon({ level }: { level: string }) {
  if (level === "error") return <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />;
  if (level === "warning") return <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />;
  if (level === "success") return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />;
  return <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />;
}

function AlertsMenu() {
  const data = useData();
  const unread = data.alerts.filter((a) => !a.read).length;
  return (
    <DropdownMenu onOpenChange={(o) => o && unread > 0 && act({ action: "markAlertsRead" })}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
          <Bell />
          {unread > 0 && <span className="absolute right-1 top-1 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground tabular">{unread}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60vh] w-96 overflow-y-auto">
        <DropdownMenuLabel>Notifications</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {data.alerts.length === 0 && <p className="px-2 py-6 text-center text-sm text-muted-foreground">Nothing needs you right now.</p>}
        {data.alerts.slice(0, 30).map((a) => (
          <Link key={a.id} href={a.runId ? `/activity?run=${a.runId}` : "/activity"} className="flex gap-2.5 rounded-md p-2 hover:bg-accent">
            <AlertIcon level={a.level} />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{a.title}</span>
              <span className="block text-xs text-muted-foreground">{a.body}</span>
            </span>
            <span className="ml-auto shrink-0 text-[10px] text-muted-foreground tabular">{a.at.slice(11)}</span>
          </Link>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Turn new server alerts into toasts (alerts that existed before this tab connected are not replayed). */
function useAlertToasts() {
  const alerts = useData().alerts;
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!seen.current) {
      seen.current = new Set(alerts.map((a) => a.id));
      return;
    }
    for (const a of [...alerts].reverse()) {
      if (seen.current.has(a.id)) continue;
      seen.current.add(a.id);
      const fn = a.level === "error" ? toast.error : a.level === "success" ? toast.success : a.level === "warning" ? toast.warning : toast.info;
      fn(a.title, { description: a.body });
    }
  }, [alerts]);
}

export function PhoneQrDialog({ trigger }: { trigger?: ReactNode }) {
  const [info, setInfo] = useState<{ url: string; qr: string; all: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function load() {
    try {
      const meta = (await (await fetch("/api/meta")).json()) as { lanUrls: string[]; host: string };
      const base = meta.lanUrls[0] ?? `http://${meta.host}`;
      const url = `${base}/phone`;
      setInfo({ url, qr: await QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#111114", light: "#ffffff" } }), all: meta.lanUrls });
    } catch {
      setError("Couldn't read this computer's network address.");
    }
  }
  return (
    <Dialog onOpenChange={(o) => o && !info && load()}>
      <DialogTrigger asChild>{trigger ?? <Button variant="ghost" size="xs"><QrCode />Open on a phone</Button>}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Open the customer phone on a real device</DialogTitle>
          <DialogDescription>Scan with a phone on the same Wi-Fi. Texts appear there live, and replies typed on the phone go to the server&apos;s SMS webhook.</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {!info && !error && <Skeleton className="mx-auto size-60" />}
        {info && (
          <div className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={info.qr} alt="QR code for the phone page" className="size-60 rounded-lg" />
            <code className="rounded bg-muted px-2 py-1 text-sm">{info.url}</code>
            {info.all.length === 0 && <p className="text-xs text-warning">No network address found — is this computer on Wi-Fi?</p>}
            <p className="text-xs text-muted-foreground">If the phone can&apos;t connect, allow Node.js through the Windows firewall (Private networks) and start the app with <code>npm run demo</code>.</p>
          </div>
        )}
        <DialogFooter>
          {info && <Button variant="outline" asChild><a href="/phone" target="_blank" rel="noreferrer">Open in new tab</a></Button>}
          <DialogClose asChild><Button>Done</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const MODES: { id: SmsMode; label: string }[] = [
  { id: "ok", label: "Healthy" },
  { id: "transient_fail", label: "Flaky" },
  { id: "permanent_fail", label: "Outage" },
  { id: "accepted_not_delivered", label: "Undelivered" },
];

// Customers whose cancellation exercises the waitlist (the pitch order). Falls back to any upcoming booking.
const SCRIPTED_CANCELLERS = ["bkg_7", "bkg_2"];

/** Presenter controls: everything here goes through the same server paths as real usage. */
function PresenterBar() {
  const data = useData();
  const { snap } = useLive();
  const [open, setOpen] = useState(true);
  const busy = snap!.meta.busy > 0;
  const next =
    SCRIPTED_CANCELLERS.map((id) => data.bookings.find((b) => b.id === id && b.status !== "cancelled")).find(Boolean) ??
    data.bookings.find((b) => b.status !== "cancelled" && !b.recoveredFrom && b.start > data.now);
  const nextCustomer = next && data.customers.find((c) => c.id === next.customerId);
  const lastCancelled = [...data.bookings].reverse().find((b) => b.status === "cancelled");

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center pl-56">
      <motion.div layout className="pointer-events-auto flex items-center gap-1 rounded-xl border bg-popover/95 p-1 shadow-lg backdrop-blur">
        <Button variant="ghost" size="icon-sm" onClick={() => setOpen(!open)} aria-label={open ? "Collapse" : "Expand"}>{open ? <ChevronDown /> : <ChevronUp />}</Button>
        {!open ? (
          <span className="pr-3 text-xs text-muted-foreground">Presenter controls</span>
        ) : (
          <>
            <Button size="sm" onClick={() => act({ action: "runSchedule" })} disabled={busy}><Play />Run schedule now</Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" disabled={!nextCustomer}
                  onClick={() => nextCustomer && sendInboundSms(nextCustomer.phone, "X").catch((e) => toast.error(String(e)))}>
                  <MessageSquareX />{nextCustomer ? `${nextCustomer.name.split(" ")[0]} texts "X"` : "No bookings"}
                </Button>
              </TooltipTrigger>
              <TooltipContent>Sends a real inbound SMS &quot;X&quot; from this customer&apos;s number to the webhook</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" size="sm" disabled={!lastCancelled} onClick={() => lastCancelled && act({ action: "cancelBooking", bookingId: lastCancelled.id, replay: true })}>
                  <RotateCcw />Replay event
                </Button>
              </TooltipTrigger>
              <TooltipContent>Re-deliver the last cancellation event — it must be blocked as a duplicate</TooltipContent>
            </Tooltip>
            <Separator orientation="vertical" className="mx-1 h-5" />
            <MessageSquare className="ml-1 size-3.5 text-muted-foreground" />
            <div className="flex rounded-lg bg-muted p-0.5">
              {MODES.map((m) => (
                <button key={m.id} onClick={() => act({ action: "smsMode", mode: m.id })}
                  className={cn("relative h-6 rounded-md px-2 text-xs transition-colors", data.provider.mode === m.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {data.provider.mode === m.id && <motion.span layoutId="mode" className={cn("absolute inset-0 rounded-md", m.id === "ok" ? "bg-background" : "bg-destructive/25")} transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className="relative">{m.label}</span>
                </button>
              ))}
            </div>
            <Separator orientation="vertical" className="mx-1 h-5" />
            <Tooltip>
              <TooltipTrigger asChild>
                <label className="flex items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
                  <Switch checked={data.settings.scheduler} onCheckedChange={(v) => act({ action: "settings", scheduler: v })} />
                  Auto
                </label>
              </TooltipTrigger>
              <TooltipContent>Background scheduler: checks every 10 seconds for appointments due a reminder</TooltipContent>
            </Tooltip>
          </>
        )}
      </motion.div>
    </div>
  );
}
