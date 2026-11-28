# Rules for working in this project

This project is a small helper for a real business. Wrong answers cost the owner money,
so "looks finished" is not the bar. "The checks pass" is the bar.

## The one rule

Nothing is done until `node checks/all.mjs` says `RESULT: all checks passed`.
Run it yourself before you say you are finished. A hook runs it too.

## How to change the helper

1. A new or changed business rule starts as a case in `cases/cases.json`, with the answer
   the business owner confirmed and who confirmed it in `confirmedBy`.
2. Run the checks and watch the new case fail.
3. Change `site/quote.js` until every case passes.

## What you must not do

- Do not change an `expected` value or delete a case to make a check pass. If a case looks
  wrong, stop and ask the person. Only the business can change a right answer.
- Do not edit `cases/retired.json` or a `confirmedBy` entry yourself. Those record what a
  person in the business agreed to. Ask the person to make that change.
- Do not invent prices, rates, rules or `confirmedBy` entries. If you do not know a rule, ask.
- Do not weaken or remove a check, the hook or the pipeline to get to green.
- Do not leave filler in `site/`: no unfinished markers, no sample text, no promises of
  features that are not there.

## Where things are

- `site/` is what the customer sees. `site/quote.js` holds the business rules.
- `cases/cases.json` holds the real cases and their confirmed answers.
- `checks/` holds the checks. `checks/all.mjs` runs all of them: a self-test, the real cases,
  a comparison with the last saved cases, and the slop scan.
- `.claude/settings.json` wires the hook. `.github/workflows/pipeline.yml` is the pipeline.

## The Clockout app

The repository also holds the Clockout app (Next.js, TypeScript). The rules above apply to
everything in it. It is verified differently from the quote helper:

- Run `npm test`, `npx tsc --noEmit` and `npm run lint` as well as `node checks/all.mjs`.
  The engine tests in `tests/` and the scenarios in `src/engine/scenarios.ts` are its cases.
- `src/engine/` is the workflow engine and verification. It has no React code. A run may only
  be `succeeded` when every check passed and every text is confirmed delivered. Do not
  weaken that to make a scenario pass.
- SMS goes through a mock provider (`src/engine/provider.ts`). It is labelled as a mock in the
  UI. Do not present it as real delivery.
- Claude (`src/app/api/ai/route.ts`) may answer questions and have its validated output saved as an
  inactive draft automation. It must not be given a way to send messages or change bookings,
  customers or live automations.
- This Next.js version differs from older ones. Read the guide in `node_modules/next/dist/docs/`
  before changing routing or caching code (see `AGENTS.md`).
- The prices, VIP threshold, offer limits and retry counts in the app are sample or default settings,
  not rules the business confirmed. Do not present them as confirmed, and ask the owner before
  changing what customers are told.
- `src/runtime/` is the runtime core, owner actions and snapshots. It is shared by the server
  (`src/server/`) and the browser-only build (`src/static/`), so a change there affects both.
- GitHub Pages serves a browser-only build of the app (`node scripts/build-static.mjs`, checked by
  `node scripts/static-check.mjs`). Keep that check passing; the pipeline publishes it only if it does.
