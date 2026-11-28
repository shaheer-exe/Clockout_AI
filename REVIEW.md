# Pre-PR review

Reviewed: 127d11e244e1de6a9ad6726f7ad12763a6f752b8
Date: 2026-11-28
Verdict: PASS
Reviewer: fresh subagent

## Findings
- No HIGH findings. No secret, no paid-API call in the browser build, and the Go live job still runs only after the Checks job passes.
- MEDIUM scripts/build-static.mjs:51 the signal handlers cannot run while the build blocks, so a kill aimed only at the script can leave src/app/api moved aside and the pages edited. The claim was overstated; the comment now says what is and is not cleaned up, and the next run refuses to start and explains the recovery. The limitation remains.
- MEDIUM pitch/BRIEF.md a note file written by a different session into the same folder was swept into a commit by `git add -A`. It is not part of this change: it was removed from the commit before anything was pushed, and it is untouched on disk.
- LOW .github/workflows/pipeline.yml:96, app.yml the base path is /<repo name>, which is wrong for a <user>.github.io site or a custom domain.
- LOW src/static/backend.ts the fetch stand-in matches any /api/ path (including other origins) and ignores the method of a Request object; the live-update stand-in has no addEventListener. Both are fine for how the app uses them.
- LOW src/static/backend.ts saved browser state has no schema version, and two tabs overwrite each other's saved state.
- LOW README.md the documented static-check command only works if the build used the same base path.
- LOW scripts/static-check.mjs a few checks print "ok" unconditionally and rely on an earlier wait that throws.
- LOW src/runtime/core.ts the interrupted-run and save-failure texts were reworded.

## Notes
- Earlier rounds on this change found and fixed: saved state that could not be read made the runtime throw, the deploy did not run the app's own tests, sample phone numbers outside the reserved fictional range, and gaps in the build script's cleanup.
- After the last review ran, two things changed: the stray notes file was removed from the commit, and the build script's header comment was made accurate. No behaviour changed.
