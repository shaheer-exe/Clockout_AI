"use client";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/page-header";
import { PhoneQrDialog } from "@/components/app/app-shell";
import { STATIC_DEMO } from "@/lib/static-demo";
import { act, useData } from "@/components/app/live";
import type { SmsMode } from "@/engine/types";
import { cn } from "@/lib/utils";

const MODES: { id: SmsMode; label: string; desc: string }[] = [
  { id: "ok", label: "Healthy", desc: "Accepts every message, delivery confirmed" },
  { id: "transient_fail", label: "Flaky", desc: "HTTP 503 twice per message, then accepts" },
  { id: "permanent_fail", label: "Outage", desc: "HTTP 503 on every attempt" },
  { id: "accepted_not_delivered", label: "Undelivered", desc: "Accepts (201) but the handset never receives it" },
];

const OTHERS = [
  { name: "Twilio", desc: "Not built. The mock follows Twilio's request and webhook shape, so a real provider can replace it later." },
  { name: "Square", desc: "Not built: bookings, customers and payments." },
  { name: "Google Calendar", desc: "Not built: diary sync per stylist." },
  { name: "SendGrid", desc: "Not built: email for receipts and campaigns." },
];

export default function Integrations() {
  const data = useData();
  return (
    <div className="max-w-4xl">
      <PageHeader title="Integrations" />
      <Card className="mb-4">
        <CardHeader>
          <CardTitle>SMS provider (mock)</CardTitle>
          <CardDescription>
            Stands in for Twilio: same request/response shape, idempotency keys and delivery receipts. Switch modes to see how the engine reacts. {data.provider.totalApiCalls} API calls so far.
          </CardDescription>
          <CardAction><Badge variant="outline" className="text-muted-foreground">Built-in mock</Badge></CardAction>
        </CardHeader>
        <CardContent className="grid grid-cols-4 gap-2">
          {MODES.map((m) => (
            <button key={m.id} onClick={() => act({ action: "smsMode", mode: m.id })}
              className={cn("rounded-md border p-3 text-left transition-colors", data.provider.mode === m.id ? "border-primary/60 bg-primary/5" : "hover:bg-accent")}>
              <div className="text-sm font-medium">{m.label}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{m.desc}</div>
            </button>
          ))}
        </CardContent>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Inbound SMS webhook</CardTitle>
            <CardDescription>Customer replies arrive here. Accepts Twilio&apos;s form-encoded <code>From</code>/<code>Body</code> or JSON.</CardDescription>
          </CardHeader>
          <CardContent>
            {STATIC_DEMO
              ? <p className="text-sm text-muted-foreground">Not available in the browser demo. Replies typed in the phone panel use the same reply-handling code, in this page.</p>
              : <code className="block rounded-md bg-muted px-3 py-2 text-xs">POST /api/sms/inbound</code>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Customer phone</CardTitle>
            <CardDescription>{STATIC_DEMO ? "Use the phone icon in the header to text the salon as any customer." : "Open the SMS view on a real phone on this Wi-Fi to text the salon as a customer."}</CardDescription>
          </CardHeader>
          {!STATIC_DEMO && <CardContent><PhoneQrDialog trigger={<Button variant="outline" size="sm">Show QR code</Button>} /></CardContent>}
        </Card>
      </div>
      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Claude</CardTitle>
          <CardDescription>Drafts automations and answers questions from a read-only snapshot. It can&apos;t send messages or change bookings and customers. Its only write is saving an inactive draft automation that you review and switch on. {STATIC_DEMO ? " Switched off in the browser demo." : " Needs Claude credentials on the server."}</CardDescription>
        </CardHeader>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        {OTHERS.map((o) => (
          <div key={o.name} className="rounded-lg border border-dashed p-4">
            <div className="flex items-center justify-between text-sm font-medium">{o.name}<span className="text-xs font-normal text-muted-foreground">Not available</span></div>
            <p className="mt-1 text-xs text-muted-foreground">{o.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
