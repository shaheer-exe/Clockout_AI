"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/page-header";
import { Initials } from "@/components/app/status";
import { act, useData } from "@/components/app/live";
import { PHONE_RE } from "@/engine/runner";
import { addDays } from "@/engine/time";
import { cn, gbp } from "@/lib/utils";

type Segment = "all" | "vip" | "lapsed" | "no-sms";

export default function Customers() {
  const data = useData();
  const [q, setQ] = useState(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("q") ?? ""));
  const [seg, setSeg] = useState<Segment>("all");
  const lapsedBefore = addDays(data.now, -90);
  const lastMsg = (id: string) => [...data.messages].reverse().find((m) => m.customerId === id);

  const list = data.customers
    .filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q))
    .filter((c) => seg === "all" || (seg === "vip" && c.vip) || (seg === "lapsed" && c.lastVisit < lapsedBefore) || (seg === "no-sms" && !c.smsConsent))
    .sort((a, b) => b.totalSpend - a.totalSpend);

  return (
    <div>
      <PageHeader title="Customers" description={`${data.customers.length} customers · ${data.customers.filter((c) => c.vip).length} VIP · ${data.customers.filter((c) => !c.smsConsent).length} opted out of texts`} />
      <div className="mb-4 flex items-center gap-3">
        <div className="relative w-72">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or number" className="h-9 pl-8" />
        </div>
        <Tabs value={seg} onValueChange={(v) => setSeg(v as Segment)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="vip">VIP</TabsTrigger>
            <TabsTrigger value="lapsed">Not seen in 90 days</TabsTrigger>
            <TabsTrigger value="no-sms">No texts</TabsTrigger>
          </TabsList>
        </Tabs>
        <span className="ml-auto text-xs text-muted-foreground tabular">{list.length} shown</span>
      </div>
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Customer</TableHead>
              <TableHead>Mobile</TableHead>
              <TableHead>Texts allowed</TableHead>
              <TableHead className="text-right">Visits</TableHead>
              <TableHead className="text-right">Lifetime spend</TableHead>
              <TableHead>Last visit</TableHead>
              <TableHead className="pr-4">Last message</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((c) => {
              const bad = !PHONE_RE.test(c.phone);
              const m = lastMsg(c.id);
              return (
                <TableRow key={c.id}>
                  <TableCell className="pl-4">
                    <div className="flex items-center gap-2.5">
                      <Initials name={c.name} className="size-7" />
                      <div>
                        <div className="flex items-center gap-1.5 font-medium">{c.name}{c.vip && <Badge variant="outline" className="border-primary/30 text-primary" title="Sample data: spend over £900">VIP</Badge>}</div>
                        {c.notes && <div className="text-xs text-muted-foreground">{c.notes}</div>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <PhoneField key={c.phone} id={c.id} phone={c.phone} invalid={bad} />
                  </TableCell>
                  <TableCell>
                    <Switch checked={c.smsConsent} onCheckedChange={(v) => act({ action: "updateCustomer", id: c.id, smsConsent: v })} aria-label="SMS consent" />
                  </TableCell>
                  <TableCell className="text-right tabular">{c.visits}</TableCell>
                  <TableCell className="text-right font-medium tabular">{gbp(c.totalSpend)}</TableCell>
                  <TableCell className="text-muted-foreground tabular">{c.lastVisit.slice(0, 10)}</TableCell>
                  <TableCell className="max-w-56 pr-4">
                    {m ? <span className="block truncate text-xs text-muted-foreground">{m.direction === "in" ? "Them: " : "Salon: "}{m.body}</span> : <span className="text-xs text-muted-foreground">—</span>}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

/** Inline edit. Saved to the server on blur/Enter; invalid UK mobiles stay flagged. */
function PhoneField({ id, phone, invalid }: { id: string; phone: string; invalid: boolean }) {
  const [v, setV] = useState(phone);
  const save = () => v !== phone && act({ action: "updateCustomer", id, phone: v });
  return (
    <Input value={v} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      aria-invalid={invalid} title={invalid ? "Not a valid UK mobile (+44 7xxx xxxxxx)" : undefined}
      className={cn("h-7 w-40 font-mono text-xs", !invalid && "border-transparent bg-transparent shadow-none dark:bg-transparent")} />
  );
}
