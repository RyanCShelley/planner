// Builds the pages that ship inside the iPhone app: `node scripts/build-app.mjs`, then `npx cap sync ios`.
//
// The app has no web server, so this exports plain files. Parts of Helm that only make sense on the website
// (the session proxy, Google's return address, the coach link, Claude's consent page, the PDF page) are left out,
// and so are pages with an id in their address, which need a fixed list of ids to export. It works on a copy in
// .app-build, so nothing in the project moves.
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const copy = join(root, ".app-build");
const SOURCES = ["app", "components", "lib", "public", "next.config.ts", "postcss.config.mjs", "tsconfig.json", "package.json"];
const WEBSITE_ONLY = [
  "app/auth", "app/coach", "app/oauth", "app/print", "app/(app)/inbox", "app/(app)/bench", "app/(app)/tasks",
  "app/(app)/areas/[id]", "app/(app)/roles/[id]", "app/(app)/goals/[id]", "app/(app)/projects/[id]", "app/(app)/disciplines/[id]",
  "public/sw.js", "public/manifest.webmanifest",
];

const env = { ...process.env };
const local = join(root, ".env.app");
if (existsSync(local))
  for (const line of readFileSync(local, "utf8").split("\n")) {
    const [, name, value] = line.match(/^([A-Z0-9_]+)=(.*)$/) ?? [];
    if (name) env[name] ??= value.trim();
  }
const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_HELM_API_ORIGIN"].filter((n) => !env[n]);
if (missing.length) {
  console.error(`Put ${missing.join(", ")} in .env.app (see .env.example).`);
  process.exit(1);
}

rmSync(copy, { recursive: true, force: true });
for (const s of SOURCES) cpSync(join(root, s), join(copy, s), { recursive: true });
for (const s of WEBSITE_ONLY) rmSync(join(copy, s), { recursive: true, force: true });

const run = spawnSync(process.execPath, [join(root, "node_modules/next/dist/bin/next"), "build"], {
  cwd: copy, stdio: "inherit", env: { ...env, NEXT_PUBLIC_HELM_APP: "1", NEXT_TELEMETRY_DISABLED: "1" },
});
process.exit(run.status ?? 1);
