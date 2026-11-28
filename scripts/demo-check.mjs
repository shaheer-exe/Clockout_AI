// End-to-end check of the pitch flow with TWO independent browser contexts (owner laptop + customer phone)
// talking only through the server. Usage: node scripts/demo-check.mjs [outDir]   (server must be running)
import { chromium, devices } from "playwright";

const out = process.argv[2] ?? "screenshots";
const base = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch();
const ownerCtx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const phoneCtx = await browser.newContext({ ...devices["iPhone 13"] });
const owner = await ownerCtx.newPage();
const phone = await phoneCtx.newPage();
const errors = [];
for (const [name, p] of [["owner", owner], ["phone", phone]]) {
  p.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  p.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
}
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const post = (path, body) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const idle = (p) => p.waitForFunction(() => !document.querySelector("header .animate-spin"), null, { timeout: 90_000 });
const timed = async (label, fn) => { const t = Date.now(); await fn(); console.log(`${label}: ${Date.now() - t}ms`); };

await post("/api/actions", { action: "reset" });
await post("/api/actions", { action: "settings", speed: 0.35 });

await owner.goto(`${base}/dashboard`);
await owner.getByText("Good evening").waitFor();
await phone.goto(`${base}/phone`);
await phone.getByText("Live").waitFor();
await shot(owner, "01-dashboard");
await shot(phone, "01-phone-empty");

// 1. Claude drafts the automations; owner turns them on.
await owner.goto(`${base}/automations`);
await owner.getByRole("button", { name: "Draft automation" }).click();
await owner.getByRole("button", { name: /^Turn on/ }).waitFor({ timeout: 90_000 });
await shot(owner, "02-ai-review");
await owner.getByRole("button", { name: /^Turn on/ }).click();

// 2. The background scheduler (not a button) sends reminders within ~10 s.
await owner.goto(`${base}/dashboard`);
await timed("scheduler picked up reminders", () => owner.getByText("Appointment Reminders").first().waitFor({ timeout: 30_000 }));
await idle(owner);
await shot(owner, "03-reminders-sent");

// 3. On the phone, Sophie texts "X" -> webhook -> cancellation -> waitlist offers.
await phone.getByRole("button", { name: /Sophie Turner/ }).click();
await phone.getByText(/Hi Sophie/).waitFor();
await shot(phone, "04-phone-sophie-reminder");
await timed("phone X -> owner sees cancellation", async () => {
  await phone.getByRole("button", { name: /^X/ }).click();
  await owner.getByText("Cancelled", { exact: true }).first().waitFor({ timeout: 15_000 });
});
await idle(owner);
await shot(owner, "05-owner-after-cancel");

// 4. Lucy's phone receives the offer live and replies YES.
await phone.getByRole("button", { name: "Back" }).click();
await phone.getByRole("button", { name: /Lucy Evans/ }).click();
await phone.getByText(/Hi Lucy, good news/).waitFor();
await shot(phone, "06-phone-lucy-offer");
await timed("phone YES -> owner sees slot filled", async () => {
  await phone.getByRole("button", { name: /^YES/ }).click();
  await owner.getByText("Filled from waitlist").waitFor({ timeout: 20_000 });
});
await idle(owner);
await phone.getByText(/You're booked/).waitFor({ timeout: 10_000 });
await shot(owner, "07-owner-slot-recovered");
await shot(phone, "07-phone-confirmed");

// 5. Provider outage: next cancellation can't be delivered -> needs attention, never "done".
await owner.getByRole("button", { name: "Outage" }).click();
await owner.getByRole("button", { name: /texts "X"/ }).click();
await owner.getByText(/Needs attention/).first().waitFor({ timeout: 30_000 });
await idle(owner);
await shot(owner, "08-outage");
await owner.getByRole("button", { name: "Replay event" }).click();
await idle(owner);
await owner.getByRole("button", { name: "Healthy" }).click();
await owner.goto(`${base}/activity`);
await owner.getByRole("tab", { name: "Attention" }).click();
await owner.getByText("Cancellation Recovery").first().click();
await shot(owner, "09-activity-failed-run");
await owner.getByRole("button", { name: "Retry safely" }).click();
await owner.getByText(/resolved by/).first().waitFor({ timeout: 20_000 });
await owner.getByRole("tab", { name: "All" }).click();
await owner.locator("main button").filter({ hasText: "Owner retry" }).first().click();
await shot(owner, "10-activity-retried");
await owner.getByRole("button", { name: /Run checks/ }).click();
await owner.getByText(/scenarios passed/).waitFor();
await owner.mouse.wheel(0, 1200);
await shot(owner, "11-testlab");

for (const p of ["customers", "bookings", "recipes", "analytics", "integrations", "settings", "assistant"]) {
  await owner.goto(`${base}/${p}`);
  await owner.waitForTimeout(700);
  await shot(owner, `12-${p}`);
}
console.log("errors:", errors.length ? errors : "none");
await browser.close();
