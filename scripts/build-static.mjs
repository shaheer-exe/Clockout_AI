// Builds the browser-only version of Clockout (no server) into ./out, for GitHub Pages.
//   node scripts/build-static.mjs [basePath]      e.g.  node scripts/build-static.mjs /NBG-Start_Hackathon
// A static export cannot contain API routes, and it cannot use the Cache Components feature that the pages'
// `export const instant = false` line belongs to. So for the build only, src/app/api is moved aside and that line is
// removed from each page; both are always put back afterwards.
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

if (existsSync(aside)) throw new Error(`${aside} already exists. A previous static build was interrupted: move it back to ${api} first.`);
rmSync("out", { recursive: true, force: true });
rmSync(".next", { recursive: true, force: true }); // stale generated types from a dev server would still point at the API routes

renameSync(api, aside);
const original = new Map();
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
  for (const [file, text] of original) writeFileSync(file, text);
  renameSync(aside, api);
}
if (status === 0 && !existsSync("out/index.html")) {
  console.error("The build finished but out/index.html is missing.");
  status = 1;
}
process.exit(status);
