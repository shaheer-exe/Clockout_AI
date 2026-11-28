// Checks the browser-only build the way GitHub Pages serves it: static files under a sub-path, no server.
//   node scripts/static-check.mjs [screenshotsDir] [basePath]     serves ./out; basePath defaults to /NBG-Start_Hackathon
//   (build first, with the same base path: node scripts/build-static.mjs /NBG-Start_Hackathon)
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const root = join(process.cwd(), "out");
const base = process.argv[3] ?? "/NBG-Start_Hackathon";
const shots = process.argv[2] ?? "screenshots";
mkdirSync(shots, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".txt": "text/plain", ".ico": "image/x-icon", ".woff2": "font/woff2" };

// A static file server that behaves like GitHub Pages: the site lives under `base`, folders serve index.html.
const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (!url.startsWith(base)) { res.writeHead(404).end("not under the base path"); return; }
  let file = normalize(join(root, url.slice(base.length)));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/html" }).end(readFileSync(join(root, "404.html"))); return; }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
}).listen(0);
const origin = `http://localhost:${server.address().port}`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
const apiCalls = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
// Background prefetch files (__next.*.txt) are optional: on Windows this Next version writes them into nested folders, so
// they 404 there and navigation falls back to a normal load. On Linux (CI and GitHub Pages) they must exist.
const prefetch404 = [];
page.on("response", (r) => {
  if (r.status() < 400) return;
  const path = r.url().replace(origin, "");
  (/__next..*.txt/.test(path) ? prefetch404 : errors).push(`${r.status()} ${path}`);
});
page.on("request", (r) => /\/api\//.test(r.url()) && apiCalls.push(r.url()));
const shot = (n) => page.screenshot({ path: `${shots}/static-${n}.png` });
const idle = () => page.waitForFunction(() => !document.querySelector("header .animate-spin"), null, { timeout: 60_000 });
let failed = false;
const check = (label, ok) => { console.log(`${ok ? "ok  " : "FAIL"}  ${label}`); if (!ok) failed = true; };

await page.goto(`${origin}${base}/`);
await page.getByText("Hello, Maya").waitFor({ timeout: 20_000 });
check("opens on the dashboard under the sub-path", page.url().includes(`${base}/dashboard`));
check("labelled as a browser demo", await page.getByText("Browser demo").first().isVisible());
await shot("1-dashboard");

await page.getByRole("link", { name: "Recipes" }).click();
await page.getByRole("button", { name: "Turn on" }).first().click();
await page.getByText("On · view").first().waitFor();
await page.getByRole("button", { name: "Turn on" }).first().click();
await page.getByText("On · view").nth(1).waitFor();
await page.getByRole("link", { name: "Dashboard" }).click();
await page.getByRole("button", { name: /Run schedule now/ }).click();
await page.getByText("Appointment Reminders").first().waitFor({ timeout: 30_000 });
await idle();
check("reminders ran in the page and were verified", (await page.getByText("Verified").count()) > 0);
await shot("2-reminders");

await page.getByRole("button", { name: "Customer phone" }).click();
await page.getByRole("button", { name: /Sophie Turner/ }).click();
await page.getByRole("button", { name: /^X/ }).click();
await page.getByText("Cancelled", { exact: true }).first().waitFor({ timeout: 20_000 });
await idle();
await page.getByRole("button", { name: "Back" }).click();
await page.getByRole("button", { name: /Lucy Evans/ }).click();
await page.getByText(/Hi Lucy, good news/).waitFor();
await page.getByRole("button", { name: /^YES/ }).click();
await page.getByText("Filled from waitlist").waitFor({ timeout: 20_000 });
await idle();
check("cancel -> offer -> YES filled the slot", true);
await shot("3-slot-recovered");

await page.reload();
await page.getByText("Filled from waitlist").waitFor({ timeout: 20_000 });
check("state survives a reload (saved in this browser)", true);

await page.getByRole("link", { name: "Automations" }).click();
await page.getByRole("button", { name: "Draft automation" }).click();
await page.getByText(/switched off in this browser demo/).waitFor({ timeout: 10_000 });
check("AI drafting says it is off instead of failing silently", true);
await shot("4-ai-off");

await page.goto(`${origin}${base}/phone/`);
await page.getByText("This page needs the live server").waitFor();
check("standalone phone page explains itself", true);

check("no request ever left the page for /api", apiCalls.length === 0);
if (prefetch404.length) console.log(`note: ${prefetch404.length} background prefetch files returned 404${process.platform === "win32" ? " (known on Windows; not counted)" : ""}`);
check("no prefetch files missing (Linux only)", process.platform === "win32" || prefetch404.length === 0);
check("no console or page errors", errors.length === 0);
if (errors.length) console.log(errors);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
