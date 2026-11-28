// Builds the browser-only version of Clockout (no server) into ./out, for GitHub Pages.
//   node scripts/build-static.mjs [basePath]      e.g.  node scripts/build-static.mjs /NBG-Start_Hackathon
// A static export cannot contain API routes, and it cannot use the Cache Components feature that the pages'
// `export const instant = false` line belongs to. So for the build only, src/app/api is moved aside and that line is
// removed from each page. Both are put back when the build ends or fails, and when you press Ctrl-C in a terminal.
// A kill aimed only at this process (or a hard kill, crash or closed window) cannot be caught: the next run then
// refuses to start and says how to put things back.
// It also clears ./out and ./.next, so stop a running dev or production server first.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const INSTANT = /^export const instant = false;\r?\n/m;
const basePath = process.argv[2] ?? "";
const api = "src/app/api";
const aside = ".static-build-api";

function pages(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pages(join(dir, e.name)) : e.name === "page.tsx" ? [join(dir, e.name)] : [],
  );
}

if (existsSync(aside)) {
  throw new Error(
    `${aside} already exists, so an earlier static build was killed before it could clean up. Put things back first:\n` +
      `  move ${aside} to ${api}, then run: git checkout -- "src/app/**/page.tsx"`,
  );
}
rmSync("out", { recursive: true, force: true });
rmSync(".next", { recursive: true, force: true }); // stale generated types from a dev server would still point at the API routes

const original = new Map();
let restored = false;
function restore() {
  if (restored) return;
  restored = true;
  const problems = [];
  for (const [file, text] of original) {
    try {
      writeFileSync(file, text);
    } catch (e) {
      problems.push(`${file}: ${e.message}`);
    }
  }
  try {
    if (existsSync(aside)) renameSync(aside, api);
  } catch (e) {
    problems.push(`${aside} -> ${api}: ${e.message}`);
  }
  if (problems.length) console.error(`Could not put everything back. Fix by hand:\n  ${problems.join("\n  ")}`);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    restore();
    process.exit(130);
  });
}

renameSync(api, aside);
let status = 1;
try {
  for (const file of pages("src/app")) {
    const text = readFileSync(file, "utf8");
    if (INSTANT.test(text)) {
      original.set(file, text);
      writeFileSync(file, text.replace(INSTANT, ""));
    }
  }
  const result = spawnSync("npx", ["next", "build"], {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, STATIC_DEMO: "1", STATIC_BASE_PATH: basePath },
  });
  status = result.status ?? 1;
} finally {
  restore();
}
if (status === 0 && !existsSync("out/index.html")) {
  console.error("The build finished but out/index.html is missing.");
  status = 1;
}
process.exit(status);
