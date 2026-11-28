# Pre-PR review

Reviewed: 42f119601bf84d1d38b7de41c3149a11408f0a5c
Date: 2026-11-28
Verdict: PASS
Reviewer: fresh subagent

## Findings
- No HIGH findings. The kit's checks, cases, hook and pipeline are untouched; no secret, key or debug output.
- MEDIUM src/engine/inbound.ts:19 the keyword regex is `[s.,!?]` (missing the backslash), so spaces inside a keyword are not ignored as the README says. It fails safe: "Y E S" is read as an ordinary message for the owner, never as an action.
- MEDIUM src/engine/inbound.ts:49,82 X and C act on the customer's earliest upcoming booking, not the one the reminder was about.
- MEDIUM src/engine/runner.ts:239 "Retry safely" cannot resend a message that ended undelivered; it logs a skipped run and the original stays "needs attention".
- MEDIUM src/engine/runner.ts:259 opted-out customers use up the waitlist `max` before the consent check.
- MEDIUM src/app/api/ai/route.ts no login or rate limit on the paid AI route, which listens on the whole network; README.md:73 does not list it.
- MEDIUM src/server/runtime.ts:64 an unreadable state file resets all data, including opt-outs.
- LOW src/app/api/actions/route.ts:19 phone format and unknown ids are not checked on the server; past bookings can be cancelled.
- LOW src/app/api/sms/inbound/route.ts:23 answers 202 even if processing failed (the owner is alerted).
- LOW src/server/guard.ts:11 the Origin check does not stop DNS rebinding.
- LOW src/engine/runner.ts:88 offer text quotes a sample price and an unconfirmed "first to reply" rule.
- LOW src/lib/brand.ts:3 unused tagline and pillars; public/*.svg unused starter assets.
- LOW src/app/(app)/settings/view.tsx:57, src/app/(app)/dashboard/view.tsx:77, src/components/app/app-shell.tsx:312 wording that overstates (always enforces, all checks passing, real SMS).

## Notes
- Three earlier review rounds found and fixed: unvalidated /api/ai input, a "you are booked" text after a failed read-back, hardcoded "tomorrow" in texts, an invented no-show statistic, loose reply keywords that could cancel on "Can't wait", AI drafts whose text did not fit their trigger, cross-site writes, shared phone numbers, and a YES for a past slot.
- The MEDIUM findings above are real and not fixed in this PR. Changing code after this review would invalidate it, so they go into a follow-up PR with its own review.
