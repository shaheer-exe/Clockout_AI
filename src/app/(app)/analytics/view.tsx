"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/app/page-header";
import { useData } from "@/components/app/live";
import { gbp } from "@/lib/utils";

const axis = { stroke: "var(--muted-foreground)", fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltip = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--popover-foreground)" },
  cursor: { fill: "oklch(1 0 0 / 4%)" },
} as const;

export default function Analytics() {
  const data = useData();
  const total = data.monthlyRevenue.reduce((a, m) => a + m.revenue, 0);
  const lost = data.monthlyRevenue.reduce((a, m) => a + m.lost, 0);
  const price = (id: string) => data.services.find((s) => s.id === id)!.price;
  const recovered = data.bookings.filter((b) => b.recoveredFrom).reduce((a, b) => a + price(b.serviceId), 0);
  const out = data.messages.filter((m) => m.direction === "out");
  const byService = data.services.map((s) => ({ name: s.name, bookings: data.bookings.filter((b) => b.serviceId === s.id && b.status !== "cancelled").length }));

  return (
    <div>
      <PageHeader title="Analytics" description="Six months of sample salon history (demo data) plus live numbers from the engine." />
      <div className="mb-4 grid grid-cols-4 gap-4">
        <Figure label="Revenue, 6 months" value={gbp(total)} />
        <Figure label="Lost to cancellations, 6 months" value={gbp(lost)} />
        <Figure label="Recovered this session" value={gbp(recovered)} />
        <Figure label="Delivery rate" value={out.length ? `${Math.round((out.filter((m) => m.status === "delivered").length / out.length) * 100)}%` : "—"} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <ChartCard title="Revenue by month" desc="Completed appointments">
          <BarChart data={data.monthlyRevenue} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="month" {...axis} />
            <YAxis {...axis} width={44} tickFormatter={(v) => `£${(v / 1000).toFixed(0)}k`} />
            <Tooltip {...tooltip} formatter={(v) => [gbp(Number(v)), "Revenue"]} />
            <Bar dataKey="revenue" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ChartCard>
        <ChartCard title="Lost to cancellations" desc="What the recovery automation goes after">
          <BarChart data={data.monthlyRevenue} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="month" {...axis} />
            <YAxis {...axis} width={44} tickFormatter={(v) => `£${v}`} />
            <Tooltip {...tooltip} formatter={(v) => [gbp(Number(v)), "Lost"]} />
            <Bar dataKey="lost" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ChartCard>
        <ChartCard title="Live bookings by service" desc="Updates as bookings change" className="col-span-2">
          <BarChart data={byService} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="name" {...axis} />
            <YAxis {...axis} width={28} allowDecimals={false} />
            <Tooltip {...tooltip} formatter={(v) => [v, "Bookings"]} />
            <Bar dataKey="bookings" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={48} />
          </BarChart>
        </ChartCard>
      </div>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent>
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="mt-1 text-2xl font-semibold tracking-tight tabular">{value}</div>
      </CardContent>
    </Card>
  );
}

function ChartCard({ title, desc, children, className }: { title: string; desc: string; children: React.ReactElement; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{desc}</CardDescription>
      </CardHeader>
      <CardContent className="h-56"><ResponsiveContainer>{children}</ResponsiveContainer></CardContent>
    </Card>
  );
}
