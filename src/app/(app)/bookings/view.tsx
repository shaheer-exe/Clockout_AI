"use client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/app/page-header";
import { Schedule } from "@/components/app/schedule";
import { Initials } from "@/components/app/status";
import { useData } from "@/components/app/live";
import { tomorrowOf } from "@/engine/time";
import { cn, dayLabel } from "@/lib/utils";

export default function Bookings() {
  const data = useData();
  const tomorrow = tomorrowOf(data.now);
  const waitlist = [...data.waitlist].sort((a, b) => a.addedAt.localeCompare(b.addedAt));
  return (
    <div>
      <PageHeader title="Bookings" description={`${dayLabel(`${tomorrow}T12:00`, { weekday: "long", day: "numeric", month: "long" })} · cancellations and refills appear here as they happen`} />
      <div className="grid grid-cols-[1fr_340px] gap-4">
        <Card><CardContent><Schedule date={tomorrow} /></CardContent></Card>
        <Card className="self-start">
          <CardHeader>
            <CardTitle>Waiting list</CardTitle>
            <CardDescription>Earliest sign-ups are offered first</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {waitlist.map((w, i) => {
              const c = data.customers.find((x) => x.id === w.customerId)!;
              const s = data.services.find((x) => x.id === w.serviceId)!;
              return (
                <div key={w.id} className="flex items-center gap-3 py-1.5">
                  <span className="w-3 text-xs text-muted-foreground tabular">{i + 1}</span>
                  <Initials name={c.name} className="size-7" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {s.name} · {dayLabel(`${w.date}T12:00`, { weekday: "short" })} {w.fromHour}:00–{w.toHour}:00{!c.smsConsent && " · no texts"}
                    </div>
                  </div>
                  <Badge variant="outline" className={cn("capitalize", w.status === "booked" ? "text-success" : w.status === "offered" ? "text-primary" : "text-muted-foreground")}>{w.status}</Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
