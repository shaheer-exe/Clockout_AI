"use client";
import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PageHeader } from "@/components/app/page-header";
import { act, useData } from "@/components/app/live";
import { STATIC_DEMO } from "@/lib/static-demo";

export default function Settings() {
  const data = useData();
  const live = Math.abs(data.settings.clockOffsetMs) < 60_000;
  const [resetting, setResetting] = useState(false);
  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader title="Settings" />
      <Card>
        <CardHeader>
          <CardTitle>Clock & scheduler</CardTitle>
          <CardDescription>The scheduler checks every 10 seconds for appointments that are due a reminder.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Row label="Clock" hint={live ? "Using the real time" : "Started at 7 PM today, runs forward in real time"}>
            <Select value={live ? "live" : "evening"} onValueChange={(v) => act({ action: "clock", mode: v as "live" | "evening" })}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="evening">Evening (7 PM)</SelectItem>
                <SelectItem value="live">Real time</SelectItem>
              </SelectContent>
            </Select>
          </Row>
          <Separator />
          <Row label="Run automations automatically" hint="Off = only when you press Run schedule now">
            <Switch checked={data.settings.scheduler} onCheckedChange={(v) => act({ action: "settings", scheduler: v })} />
          </Row>
          <Separator />
          <Row label="Step pacing" hint="Slows each step slightly so you can follow it on screen">
            <Select value={String(data.settings.speed)} onValueChange={(v) => act({ action: "settings", speed: Number(v) })}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Presentation</SelectItem>
                <SelectItem value="0.35">Fast</SelectItem>
                <SelectItem value="0">No delay</SelectItem>
              </SelectContent>
            </Select>
          </Row>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Rules the engine always enforces</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>Reminders and offers go only to customers who allow texts and have a valid UK mobile number. Replying STOP withdraws consent immediately.</li>
            <li>Every trigger has an idempotency key; repeats are logged and ignored.</li>
            <li>Failed sends retry with backoff using the same key, so the provider never sends twice.</li>
            <li>A run is complete only once delivery is confirmed; anything less alerts you.</li>
            <li>Work interrupted by a restart is flagged, never assumed finished.</li>
            <li>Claude can answer questions and save inactive draft automations. It can&apos;t send messages or change bookings and customers.</li>
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Demo data</CardTitle>
          <CardDescription>Salon data is sample data, {STATIC_DEMO ? "stored in this browser only." : <>stored on this server in <code>.data/state.json</code>.</>}</CardDescription>
        </CardHeader>
        <CardContent>
          <Dialog>
            <DialogTrigger asChild><Button variant="destructive">Reset all data</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reset everything?</DialogTitle>
                <DialogDescription>Bookings, messages, automations and run history go back to the starting sample. Every open screen updates.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">Keep data</Button></DialogClose>
                <DialogClose asChild>
                  <Button variant="destructive" disabled={resetting} onClick={async () => { setResetting(true); await act({ action: "reset" }); setResetting(false); }}>Reset</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6">
      <div>
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      {children}
    </div>
  );
}
