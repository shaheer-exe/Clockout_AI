"use client";
// Standalone customer phone, built for a real handset on the same network.
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PhoneView } from "@/components/app/phone-view";
import { usePhoneLive } from "@/components/app/live";
import { cn } from "@/lib/utils";

export default function PhonePage() {
  const { snap, status } = usePhoneLive();
  // Remember who this handset is "being" across reloads. (Nothing selection-dependent renders before the first snapshot.)
  const [selected, setSelected] = useState<string | null>(() => (typeof window === "undefined" ? null : localStorage.getItem("clockout-phone-as")));
  const select = (id: string | null) => {
    setSelected(id);
    if (id) localStorage.setItem("clockout-phone-as", id);
    else localStorage.removeItem("clockout-phone-as");
  };

  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center justify-between border-b px-4">
        <div>
          <div className="text-sm font-semibold leading-tight">Messages</div>
          <div className="text-[11px] text-muted-foreground">{snap ? `from ${snap.business} · demo, mock SMS` : "Connecting…"}</div>
        </div>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn("size-1.5 rounded-full", status === "live" ? "bg-success" : "animate-pulse bg-warning")} />
          {status === "live" ? "Live" : "Reconnecting"}
        </span>
      </header>
      {snap ? (
        <PhoneView className="min-h-0 flex-1" data={snap} selected={selected} onSelect={select} />
      ) : (
        <div className="space-y-3 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
      )}
    </div>
  );
}
