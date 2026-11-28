// Deterministic demo dataset for a small hair salon. Everything here is DEMO data (source: "demo").
import type { Booking, Customer, DemoState, Service, Staff, WaitlistEntry } from "./types";
import { RECIPES } from "./recipes";
import { addDays, dateOf, tomorrowOf } from "./time";

/** Fixed clock used by tests so scenarios are deterministic. The live server seeds relative to the real date. */
export const DEMO_NOW = "2026-12-03T19:00";

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const NAMES = [
  "Sophie Turner", "Amelia Hart", "Olivia Bennett", "Isla McKenzie", "Grace Wilson",
  "Tom Fletcher", "Chloe Adams", "Ella Robinson", "Hannah Patel", "Ava Thompson",
  "Mia Clarke", "Lucy Evans", "Ruby Walker", "Freya Hughes", "Daisy Morgan",
  "Jack Harrison", "Leo Edwards", "Zara Khan", "Poppy Wright", "Evie Green",
  "Scarlett Hall", "Imogen Lewis", "Matilda Young", "Rosie King", "Harriet Scott",
  "Noah Baker", "Layla Ahmed", "Florence Price", "Willow Reed", "Phoebe Ward",
];

export const SERVICES: Service[] = [
  { id: "svc_cut", name: "Cut & Finish", durationMin: 60, price: 48 },
  { id: "svc_colour", name: "Full Colour", durationMin: 120, price: 95 },
  { id: "svc_balayage", name: "Balayage", durationMin: 180, price: 160 },
  { id: "svc_blow", name: "Blow-dry", durationMin: 45, price: 32 },
  { id: "svc_mens", name: "Men's Cut", durationMin: 30, price: 26 },
  { id: "svc_treat", name: "Gloss Treatment", durationMin: 45, price: 38 },
];

export const STAFF: Staff[] = [
  { id: "stf_maya", name: "Maya", role: "Owner · Senior Stylist", color: "#ec4899" },
  { id: "stf_jordan", name: "Jordan", role: "Colourist", color: "#a855f7" },
  { id: "stf_priya", name: "Priya", role: "Stylist", color: "#38bdf8" },
];

function phoneFor(i: number) {
  // 07700 900000 to 900999 is the range the UK regulator reserves for TV and fiction, so no sample number can be a real person's.
  return `+44 7700 900${String(100 + i * 29).padStart(3, "0")}`;
}

export function createSeed(now: string = DEMO_NOW): DemoState {
  const r = rng(42);
  const TOMORROW = tomorrowOf(now);
  const daysAgo = (n: number, time = "12:00") => `${dateOf(addDays(now, -n))}T${time}`;
  const customers: Customer[] = NAMES.map((name, i) => {
    const visits = 2 + Math.floor(r() * 18);
    const avg = 35 + Math.floor(r() * 70);
    const monthsAgo = Math.floor(r() * 7);
    return {
      id: `cus_${i + 1}`,
      name,
      phone: phoneFor(i),
      smsConsent: true,
      totalSpend: visits * avg,
      visits,
      lastVisit: daysAgo(monthsAgo * 30 + (i % 24) + 3),
      vip: visits * avg > 900,
      source: "demo",
    };
  });
  // Intentional edge cases the verification layer must catch:
  customers[5].smsConsent = false; // Tom Fletcher opted out of SMS
  customers[5].notes = "Opted out of SMS marketing & reminders";
  customers[14].phone = "07700 12"; // Daisy Morgan: invalid phone number
  customers[14].notes = "Phone number looks incomplete";
  customers[21].smsConsent = false; // Imogen Lewis (waitlist) no consent

  const tomorrowSchedule: [number, string, string, string][] = [
    // customerIdx, staff, service, time
    [1, "stf_maya", "svc_cut", "09:00"],
    [2, "stf_jordan", "svc_colour", "09:30"],
    [3, "stf_priya", "svc_blow", "10:00"],
    [5, "stf_priya", "svc_mens", "11:00"],
    [4, "stf_maya", "svc_balayage", "11:00"],
    [6, "stf_jordan", "svc_treat", "12:00"],
    [0, "stf_jordan", "svc_colour", "14:00"], // Sophie — she will cancel in the demo
    [14, "stf_priya", "svc_cut", "13:00"],
    [7, "stf_maya", "svc_cut", "14:30"],
    [8, "stf_priya", "svc_blow", "15:00"],
    [9, "stf_maya", "svc_treat", "16:00"],
    [10, "stf_jordan", "svc_cut", "16:30"],
  ];

  const bookings: Booking[] = tomorrowSchedule.map(([ci, staffId, serviceId, time], i) => ({
    id: `bkg_${i + 1}`,
    customerId: customers[ci].id,
    staffId,
    serviceId,
    start: `${TOMORROW}T${time}`,
    status: i % 5 === 3 ? "pending" : "confirmed",
    confirmedByCustomer: i % 5 !== 3, // most customers confirmed when booking; 2 still pending
    source: "demo",
  }));

  const waitlist: WaitlistEntry[] = [
    { id: "wl_1", customerId: customers[11].id, serviceId: "svc_colour", date: TOMORROW, fromHour: 12, toHour: 17, status: "waiting", addedAt: daysAgo(6, "10:12") },
    { id: "wl_2", customerId: customers[21].id, serviceId: "svc_colour", date: TOMORROW, fromHour: 9, toHour: 18, status: "waiting", addedAt: daysAgo(5, "15:40") },
    { id: "wl_3", customerId: customers[17].id, serviceId: "svc_colour", date: TOMORROW, fromHour: 13, toHour: 16, status: "waiting", addedAt: daysAgo(3, "09:05") },
    { id: "wl_4", customerId: customers[12].id, serviceId: "svc_colour", date: TOMORROW, fromHour: 9, toHour: 11, status: "waiting", addedAt: daysAgo(2, "18:22") },
    { id: "wl_5", customerId: customers[19].id, serviceId: "svc_cut", date: dateOf(addDays(now, 2)), fromHour: 10, toHour: 14, status: "waiting", addedAt: daysAgo(1, "11:30") },
  ];

  const monthlyRevenue = [5, 4, 3, 2, 1, 0].map((back, i) => ({
    month: new Date(addDays(now, -back * 30)).toLocaleDateString("en-GB", { month: "short" }),
    revenue: Math.round(9800 + i * 420 + r() * 1400),
    lost: Math.round(620 + r() * 480),
  }));

  return {
    business: { name: "Luxe & Lather Salon", type: "Hair salon", owner: "Maya" },
    now,
    customers,
    staff: STAFF,
    services: SERVICES,
    bookings,
    waitlist,
    messages: [],
    offers: [],
    workflows: RECIPES.filter((r) => r.preinstalled).map((r) => ({ ...r.workflow })),
    runs: [],
    alerts: [],
    provider: { mode: "ok", records: {}, failedAttempts: {}, totalApiCalls: 0 },
    idempotencyKeys: [],
    monthlyRevenue,
    settings: { speed: 1, scheduler: true, clockOffsetMs: 0 },
    seq: 1,
  };
}
