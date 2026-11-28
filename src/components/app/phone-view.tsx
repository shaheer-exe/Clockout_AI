"use client";
// Customer-side SMS view. Replies are POSTed to /api/sms/inbound — the same webhook a carrier would call —
// so typing "YES" here goes through exactly the code path a real customer's text would.
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, ArrowUp, Check, CheckCheck, ChevronLeft, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Initials } from "./status";
import { sendInboundSms } from "./live";
import { cn, hhmm } from "@/lib/utils";
import type { Message } from "@/engine/types";

export interface PhoneData {
  customers: { id: string; name: string; phone: string; smsConsent: boolean }[];
  messages: Message[];
  offers: { id: string; customerId: string; status: string }[];
}

const QUICK = [
  { body: "YES", hint: "accept offer" },
  { body: "C", hint: "confirm" },
  { body: "X", hint: "cancel" },
  { body: "STOP", hint: "opt out" },
];

export function PhoneView({ data, selected, onSelect, className }: { data: PhoneData; selected: string | null; onSelect: (id: string | null) => void; className?: string }) {
  const threads = useMemo(() => {
    const last = new Map<string, Message>();
    for (const m of data.messages) last.set(m.customerId, m);
    return [...last.entries()].sort((a, b) => b[1].id.localeCompare(a[1].id));
  }, [data.messages]);
  const customer = selected ? data.customers.find((c) => c.id === selected) : null;

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <AnimatePresence mode="wait" initial={false}>
        {customer ? (
          <motion.div key="thread" className="flex min-h-0 flex-1 flex-col" initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }} transition={{ duration: 0.18 }}>
            <Thread data={data} customer={customer} onBack={() => onSelect(null)} />
          </motion.div>
        ) : (
          <motion.div key="list" className="flex min-h-0 flex-1 flex-col" initial={{ x: -24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -24, opacity: 0 }} transition={{ duration: 0.18 }}>
            <Inbox threads={threads} data={data} onSelect={onSelect} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Inbox({ threads, data, onSelect }: { threads: [string, Message][]; data: PhoneData; onSelect: (id: string) => void }) {
  const [q, setQ] = useState("");
  const others = data.customers.filter((c) => !threads.some(([id]) => id === c.id) && c.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="p-2">
        {threads.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No texts yet. Messages from the salon appear here the moment they&apos;re sent.</p>}
        <AnimatePresence initial={false}>
          {threads.map(([cid, last]) => {
            const c = data.customers.find((x) => x.id === cid)!;
            return (
              <motion.button layout key={cid} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} onClick={() => onSelect(cid)}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-accent">
                <Initials name={c.name} />
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-2 text-sm"><span className="truncate font-medium">{c.name}</span><span className="shrink-0 text-xs text-muted-foreground tabular">{hhmm(last.at)}</span></span>
                  <span className="block truncate text-xs text-muted-foreground">{last.direction === "in" ? "You: " : ""}{last.body}</span>
                </span>
              </motion.button>
            );
          })}
        </AnimatePresence>
        <div className="mt-3 border-t px-1 pt-3">
          <p className="mb-2 px-1.5 text-xs text-muted-foreground">Text the salon as another customer</p>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customers" className="mb-1 h-8" />
          {others.slice(0, 6).map((c) => (
            <button key={c.id} onClick={() => onSelect(c.id)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent">
              <Initials name={c.name} className="size-6 text-[10px]" />
              {c.name}
            </button>
          ))}
        </div>
      </div>
    </ScrollArea>
  );
}

function Thread({ data, customer, onBack }: { data: PhoneData; customer: PhoneData["customers"][number]; onBack: () => void }) {
  const msgs = data.messages.filter((m) => m.customerId === customer.id);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs.length]);

  async function send(body: string) {
    if (!body.trim() || sending) return;
    setSending(true);
    try {
      await sendInboundSms(customer.phone, body.trim());
      setText("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Send failed");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b px-2 py-2">
        <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back"><ChevronLeft /></Button>
        <Initials name={customer.name} className="size-7" />
        <div className="min-w-0">
          <div className="truncate text-sm font-medium leading-tight">{customer.name}</div>
          <div className="text-xs text-muted-foreground tabular">{customer.phone}{!customer.smsConsent && " · opted out"}</div>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-2 px-3 py-3">
          {msgs.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">No messages with {customer.name.split(" ")[0]} yet.</p>}
          <AnimatePresence initial={false}>
            {msgs.map((m) => (
              <motion.div key={m.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}
                className={cn("flex flex-col", m.direction === "in" ? "items-end" : "items-start")}>
                <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-snug",
                  m.direction === "in" ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-secondary",
                  m.status === "failed" && "opacity-60 ring-1 ring-destructive/50")}>
                  {m.body}
                </div>
                <Meta m={m} offerOpen={m.offerId ? data.offers.find((o) => o.id === m.offerId)?.status : undefined} />
              </motion.div>
            ))}
          </AnimatePresence>
          <div ref={end} />
        </div>
      </ScrollArea>
      <div className="border-t p-2">
        <div className="mb-2 flex flex-wrap gap-1">
          {QUICK.map((q) => (
            <Button key={q.body} variant="outline" size="xs" disabled={sending} onClick={() => send(q.body)}>
              {q.body}<span className="text-muted-foreground">{q.hint}</span>
            </Button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-1.5">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Text as ${customer.name.split(" ")[0]}`} className="h-9" />
          <Button type="submit" size="icon-lg" disabled={!text.trim() || sending} aria-label="Send">{sending ? <Loader2 className="animate-spin" /> : <ArrowUp />}</Button>
        </form>
      </div>
    </>
  );
}

function Meta({ m, offerOpen }: { m: Message; offerOpen?: string }) {
  if (m.direction === "in") {
    const label: Record<string, string> = { accept_offer: "Read as: accept offer", confirm: "Read as: confirm", cancel: "Read as: cancel", opt_out: "Read as: opt out", opt_in: "Read as: opt back in", unrecognised: "Sent to owner" };
    return <span className="mt-0.5 text-[10px] text-muted-foreground">{m.intent ? label[m.intent] ?? "" : ""}</span>;
  }
  const map = {
    attempted: { i: <Loader2 className="size-2.5 animate-spin" />, t: "Sending", c: "text-muted-foreground" },
    accepted: { i: <Check className="size-2.5" />, t: "Accepted by provider", c: "text-info" },
    delivered: { i: <CheckCheck className="size-2.5" />, t: "Delivered", c: "text-success" },
    undelivered: { i: <AlertCircle className="size-2.5" />, t: "Not delivered", c: "text-destructive" },
    failed: { i: <AlertCircle className="size-2.5" />, t: "Failed to send", c: "text-destructive" },
  }[m.status];
  return (
    <span className={cn("mt-0.5 flex items-center gap-1 text-[10px]", map.c)}>
      {map.i}{map.t} · {hhmm(m.at)}
      {m.kind === "offer" && offerOpen && offerOpen !== "sent" && <span className="text-muted-foreground">· offer {offerOpen}</span>}
    </span>
  );
}
