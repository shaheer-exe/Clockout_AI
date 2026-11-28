"use client";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { AlertTriangle, Check, CheckCheck, CircleDashed, Copy, Loader2, Minus, RotateCw, Send, X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { RunStatus, StepStatus } from "@/engine/types";

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "primary";

const TONE: Record<Tone, string> = {
  neutral: "border-border bg-transparent text-muted-foreground",
  success: "border-success/25 bg-success/10 text-success",
  warning: "border-warning/25 bg-warning/10 text-warning",
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
  info: "border-info/25 bg-info/10 text-info",
  primary: "border-primary/30 bg-primary/10 text-primary",
};

export function ToneBadge({ tone, icon, children, className }: { tone: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Badge variant="outline" className={cn("gap-1 font-medium [&>svg]:size-3", TONE[tone], className)}>
      {icon}
      {children}
    </Badge>
  );
}

const STEP: Record<StepStatus, { tone: Tone; icon: ReactNode; label: string }> = {
  pending: { tone: "neutral", icon: <CircleDashed />, label: "Pending" },
  running: { tone: "primary", icon: <Loader2 className="animate-spin" />, label: "Running" },
  attempted: { tone: "info", icon: <Send />, label: "Attempted" },
  retrying: { tone: "warning", icon: <RotateCw className="animate-spin" />, label: "Retrying" },
  accepted: { tone: "info", icon: <Check />, label: "Accepted" },
  verified: { tone: "success", icon: <CheckCheck />, label: "Verified" },
  passed: { tone: "success", icon: <Check />, label: "Passed" },
  skipped: { tone: "neutral", icon: <Minus />, label: "Skipped" },
  failed: { tone: "danger", icon: <X />, label: "Failed" },
};

export function StepBadge({ status }: { status: StepStatus }) {
  const s = STEP[status];
  return <ToneBadge tone={s.tone} icon={s.icon}>{s.label}</ToneBadge>;
}

const RUN: Record<RunStatus, { tone: Tone; icon: ReactNode; label: string }> = {
  running: { tone: "primary", icon: <Loader2 className="animate-spin" />, label: "Running" },
  succeeded: { tone: "success", icon: <CheckCheck />, label: "Verified" },
  needs_attention: { tone: "danger", icon: <AlertTriangle />, label: "Needs attention" },
  skipped: { tone: "neutral", icon: <Minus />, label: "Skipped" },
  duplicate: { tone: "warning", icon: <Copy />, label: "Duplicate blocked" },
};

export function RunBadge({ status, resolved }: { status: RunStatus; resolved?: boolean }) {
  if (status === "needs_attention" && resolved) return <ToneBadge tone="neutral" icon={<Check />}>Resolved</ToneBadge>;
  const s = RUN[status];
  return <ToneBadge tone={s.tone} icon={s.icon}>{s.label}</ToneBadge>;
}

export const stepDot: Record<StepStatus, string> = {
  pending: "bg-muted-foreground/30", running: "bg-primary", attempted: "bg-info", retrying: "bg-warning", accepted: "bg-info",
  verified: "bg-success", passed: "bg-success", skipped: "bg-muted-foreground/30", failed: "bg-destructive",
};

/** Number that tweens to its new value whenever the server pushes a change. */
export function LiveNumber({ value, prefix = "", className }: { value: number; prefix?: string; className?: string }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => `${prefix}${Math.round(v).toLocaleString("en-GB")}`);
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.6, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, mv]);
  return <motion.span className={cn("tabular", className)}>{text}</motion.span>;
}

export function Initials({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-medium text-secondary-foreground", className)}>
      {name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
    </span>
  );
}
