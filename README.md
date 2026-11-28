# Clockout

Automations for small businesses (first target: a hair salon) that check their own work. A run only counts as done once every check has passed and every text is confirmed delivered.

## Run it

```bash
npm install
npm run demo      # production build, served on your network at http://<this-computer>:3000
npm run dev       # development, also reachable on your network
npm test          # engine, inbound SMS and wording tests
node scripts/demo-check.mjs screenshots   # full two-device flow in a headless browser (server must be running)
npx playwright install chromium           # once, before either browser script
```

## The checks, the hook and the pipeline

This repo started from the anti-slop starter kit (its full guide is in [`docs/anti-slop-kit.md`](docs/anti-slop-kit.md)). Nothing counts as done until the checks pass:

```bash
node checks/all.mjs          # the kit's checks: self-test, real cases, confirmed answers, slop scan
node tools/basic-ci.mjs      # secrets, .env files, file sizes, valid JSON (and the review check on a PR)
npm test && npx tsc --noEmit && npm run lint   # the Clockout app: engine tests, types, lint
```

- **Hook** (`.claude/settings.json`): Claude Code runs `checks/all.mjs` after every edit and before it finishes, and is sent back to work while a check is red.
- **Pipeline** (`.github/workflows/pipeline.yml`): runs the checks on every change and publishes to GitHub Pages only from `main` and only when they pass. It builds the Clockout browser demo, drives it in a real browser, and publishes it only if that check passes.
- **App CI** (`.github/workflows/app.yml`): runs the app's tests, type check, lint and production build on every change, and builds and checks the browser demo.
- **Pre-PR review** (`.claude/skills/pre-pr-review`): a fresh reviewer reads the diff and writes `REVIEW.md`. Basic CI refuses a pull request without a passing review of exactly that code.

## Two ways to run Clockout

| | Full app (`npm run demo`) | Browser demo (GitHub Pages) |
|---|---|---|
| Where the engine runs | On the server | Inside the page |
| Data | `.data/state.json` on the server | This browser (localStorage) |
| Live updates | To every screen, on any device | One page only |
| Phone on a real handset (`/phone`, QR code) | Yes | No |
| Inbound SMS webhook | Yes | No (replies typed in the phone panel use the same code) |
| Claude drafting and the assistant | Yes, with credentials | Off (it needs a server and a key) |

The Pages site is at `https://<your-user>.github.io/<repo>/`. Build it yourself with `npm run build:static` (give it your base path, for example `node scripts/build-static.mjs /NBG-Start_Hackathon`) and check it with `node scripts/static-check.mjs`.

`site/` and `cases/` are the kit's sample helper (a painting-quote calculator). The pipeline publishes it under `/quote-helper/` on the same Pages site.

**Phone on the same Wi-Fi:** click the phone icon in the header, then **Open on a phone**, and scan the QR code. The first time the server starts, Windows asks whether Node.js may use the network. Allow it on **Private networks**, or other devices can't connect.

**Claude:** uses `ANTHROPIC_API_KEY` or an `ant auth login` profile. Without one, drafting and the assistant show an error. Everything else still works.

## How it works

```
Browser(s) ──POST /api/actions──────────▶ ┌───────────────────────────┐
           ◀──SSE /api/stream (snapshots)─ │  Server runtime           │
Phone ─────POST /api/sms/inbound─────────▶ │  • one state, one queue    │
           ◀──SSE /api/stream?view=phone── │  • scheduler (every 10 s)  │
                                           │  • .data/state.json        │
                                           └────────────┬──────────────┘
                                                        ▼
                                         Engine (src/engine, pure TS)
                                         checks → send → retry → verify
```

- **Live sync.** All state lives on the server (`src/server/runtime.ts`). Every change is pushed to every open screen over Server-Sent Events, usually in well under a second.
- **Real clock.** The scheduler checks every 10 seconds for appointments due a reminder. The demo clock starts at 7 PM today and runs forward in real time; switch to real time in Settings.
- **Inbound SMS.** `POST /api/sms/inbound` accepts Twilio's form-encoded `From`/`Body` or JSON. Replies are understood as follows:
  - YES: accept an open waitlist offer
  - C: confirm the booking
  - X: cancel the booking, which starts waitlist recovery
  - STOP / START: withdraw or restore SMS consent
  - Anything else goes to the owner.
- **Never false success.**
  - Each trigger has an idempotency key, and repeats are logged as duplicates.
  - Failed sends retry with backoff using the same provider key.
  - A run that was mid-way when the server stopped is flagged as interrupted after a restart.
- **Claude** drafts automations and answers questions from a read-only snapshot built on the server. Drafts get safety checks added automatically and are never switched on without the owner.

| Part | Status |
|---|---|
| Engine, scheduler, inbound SMS parsing, persistence, live sync | Real |
| Claude drafting and assistant | Real API calls |
| SMS delivery | **Mock provider** with a Twilio-shaped interface and switchable failure modes (Healthy / Flaky / Outage / Undelivered) |
| Salon data | Sample data, reset from Settings |

## Known limits (read before showing it to anyone)

- **No login.** Other websites cannot drive the API from your browser (cross-site requests are refused), but anyone who can reach the server can use the owner screens, `POST /api/actions` (including reset), `POST /api/sms/inbound` and `/phone`. The inbound webhook trusts the `From` number it is given, so it can be spoofed: with a real Twilio number you would verify Twilio's request signature first. The server listens on your whole network on purpose so a phone can connect. Use a network you trust, or your phone's hotspot.
- **SMS is a mock.** Nothing leaves this computer. "Delivered" means the mock said so.
- **Sample data.** Customers, prices, the 6-month revenue history and the VIP flag (spend over £900) are made up for the demo.
- **Reply matching is strict.** A text is only acted on when the whole message is YES or Y, C or CONFIRM, X or CANCEL, STOP, STOPALL or UNSUBSCRIBE, or START or UNSTOP (any case; spaces and . , ! ? ignored). Anything else, including "Can't wait for tomorrow", goes to the owner.
- **Not built:** Twilio, Square, Google Calendar and email integrations; VIP, reactivation, gift-card, invoice and rota recipes.

## 2-minute pitch

Before you start: run `npm run demo`, go to Settings and click **Reset all data**, then open `/phone` on a real phone using the QR code.

1. **Dashboard.** "7 PM. Maya's done for the day." Point out the live clock, tomorrow's diary and the "Needs you" list.
2. **Automations.** Click **Draft automation**. Claude creates two drafts with safety checks added. Click **Turn on both**. Within about 10 seconds, the scheduler texts every eligible customer, and the texts appear on the phone page. Tom has opted out, so he's skipped. Daisy's number is invalid, so it's flagged in "Needs you".
3. **On the phone**, as Sophie, tap **X**. The booking cancels on the big screen, and matching waitlist customers get offers. Imogen matches but has opted out, so she isn't texted.
4. **On the phone**, as Lucy, tap **YES**. The slot turns green, and the dashboard shows **£95 recovered**.
5. **Failure.** Set SMS to **Outage**, then click **Olivia texts "X"**. The run retries 3 times, turns red and alerts the owner; nothing is reported as done. Click **Replay event** and it's blocked as a duplicate. Switch back to Healthy and go to Activity, then **Retry safely**: delivered after one call.
6. **Test lab: Run checks.** Close with: "Easy to set up. Works while you're home. And every step is checked."

## Layout

- `src/engine/`: workflow engine, verification, inbound SMS parsing, test scenarios (no React)
- `src/server/`: runtime (state, queue, scheduler, persistence) and snapshot builders
- `src/app/api/`: `stream` (SSE), `actions`, `sms/inbound`, `ai`, `meta`
- `src/app/(app)/*`: owner app; each `page.tsx` renders a client `view.tsx`
- `src/app/phone/`: standalone customer phone
- `src/components/ui/`: shadcn/ui components; `src/components/app/`: app components (Motion for animation)
