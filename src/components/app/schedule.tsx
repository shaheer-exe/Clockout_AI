"use client";
import { AnimatePresence, motion } from "motion/react";
import { CalendarX2, CheckCircle2, CornerDownRight, MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { act, useData } from "./live";
import { cn, hhmm } from "@/lib/utils";

const START = 9;
const END = 18;

/** Day view, one column per stylist. Cancellations and recovered slots update live as the server pushes them. */
export function Schedule({ date, hourHeight = 56 }: { date: string; hourHeight?: number }) {
  const data = useData();
  const bookings = data.bookings.filter((b) => b.start.startsWith(date));
  const hours = Array.from({ length: END - START + 1 }, (_, i) => START + i);
  const height = (END - START) * hourHeight;

  return (
    <div className="flex text-xs">
      <div className="relative w-11 shrink-0" style={{ height: height + 28 }}>
        {hours.map((h) => (
          <span key={h} className="absolute right-2 -translate-y-1/2 font-mono text-[10px] text-muted-foreground" style={{ top: 28 + (h - START) * hourHeight }}>{String(h).padStart(2, "0")}:00</span>
        ))}
      </div>
      <div className="grid flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${data.staff.length}, minmax(0,1fr))` }}>
        {data.staff.map((st) => (
          <div key={st.id} className="relative" style={{ height: height + 28 }}>
            <div className="flex h-7 items-center gap-1.5 font-medium">
              <span className="size-1.5 rounded-full" style={{ background: st.color }} />
              {st.name}
              <span className="font-normal text-muted-foreground">{st.role.split("·")[0].trim()}</span>
            </div>
            {hours.slice(0, -1).map((h) => <div key={h} className="absolute inset-x-0 border-t border-dashed border-border/70" style={{ top: 28 + (h - START) * hourHeight }} />)}
            <AnimatePresence>
              {bookings.filter((b) => b.staffId === st.id).map((b) => {
                const svc = data.services.find((s) => s.id === b.serviceId)!;
                const cu = data.customers.find((c) => c.id === b.customerId)!;
                const h = Number(b.start.slice(11, 13)) + Number(b.start.slice(14, 16)) / 60;
                const cancelled = b.status === "cancelled";
                const recovered = !!b.recoveredFrom;
                const blockH = (svc.durationMin / 60) * hourHeight - 3;
                return (
                  <motion.div key={b.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
                    className={cn("group absolute overflow-hidden rounded-md border px-2 py-1",
                      cancelled ? "left-0 right-1/2 border-dashed border-destructive/40 bg-destructive/5 text-destructive/90"
                        : recovered ? "left-1/2 right-0 border-success/40 bg-success/10"
                          : "inset-x-0 border-border bg-secondary/60 hover:bg-secondary")}
                    style={{ top: 28 + (h - START) * hourHeight, height: blockH }}>
                    <div className="flex items-start justify-between gap-1">
                      <span className="truncate font-medium">{cu.name}</span>
                      {!cancelled && !recovered && b.start > data.now && (
                        <DropdownMenu>
                          <DropdownMenuTrigger className="-mr-1 rounded p-0.5 text-muted-foreground opacity-0 hover:bg-accent group-hover:opacity-100 data-[state=open]:opacity-100" aria-label="Booking actions">
                            <MoreHorizontal className="size-3.5" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem variant="destructive" onClick={() => act({ action: "cancelBooking", bookingId: b.id })}>
                              <CalendarX2 />Cancel booking (owner)
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                    <div className="truncate text-muted-foreground">{hhmm(b.start)} · {svc.name}</div>
                    {blockH > 52 && (
                      <div className="mt-0.5 flex items-center gap-1 text-[10px]">
                        {cancelled ? <><CalendarX2 className="size-3" />Cancelled</>
                          : recovered ? <span className="flex items-center gap-1 text-success"><CornerDownRight className="size-3" />Filled from waitlist</span>
                            : b.confirmedByCustomer ? <span className="flex items-center gap-1 text-muted-foreground"><CheckCircle2 className="size-3 text-success" />Confirmed</span>
                              : <span className="text-warning">Unconfirmed</span>}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </div>
  );
}
