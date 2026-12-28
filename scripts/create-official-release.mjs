import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { zipSync, strToU8 } from "fflate";

// Package an allowlisted source tree. Never read .env.local, app storage or Git history.
const root = process.cwd();
const files = {};
const add = (name, text) => { files["ministry-tracker/" + name] = strToU8(text); };
const read = (name) => readFileSync(join(root, name), "utf8");
// Binary assets are copied separately.
function addFile(name) {
  const bytes = readFileSync(join(root, name));
  files["ministry-tracker/" + name] = new Uint8Array(bytes);
}
function copyTree(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const name = join(dir, entry.name).split(sep).join("/");
    if (entry.isDirectory()) copyTree(name);
    else if (entry.isFile() && /\.(tsx?|mjs|css|svg|ico|sql|md)$/.test(name)) addFile(name);
  }
}
copyTree("src");
copyTree("public");
copyTree("supabase/migrations");
for (const name of ["package.json", "package-lock.json", "tsconfig.json", "next.config.ts", "eslint.config.mjs", ".env.example", ".gitignore", "README.md", "docs/official-installation.md", "scripts/create-official-release.mjs"]) addFile(name);
addFile("scripts/setup-installation.mjs");
addFile("docs/offline-backup.md");
addFile("vercel.json");
addFile("scripts/upload-notification-storage.mjs");
delete files["ministry-tracker/src/app/api/data-migration/repair-publishers/route.ts"];

const baselinePath = existsSync(join(root, "supabase/000_initial_schema.sql"))
  ? "supabase/000_initial_schema.sql" : "supabase/schema-drafts/20261225000001_clean_schema.sql";
const baseline = read(baselinePath).replace("CREATE SCHEMA public;", "CREATE SCHEMA IF NOT EXISTS public;");
if (/^(?:INSERT INTO|COPY )/im.test(baseline)) throw new Error("Baseline contains data statements.");
add("supabase/000_initial_schema.sql", baseline.startsWith("set check_function_bodies") ? baseline : "set check_function_bodies = false;\n" + baseline);
add("docs/installation.md", read("docs/official-installation.md"));

for (const [name, bytes] of Object.entries(files)) {
  if (!/\.(sql|tsx?|mjs|md|json)$/.test(name)) continue;
  const content = new TextDecoder().decode(bytes).replaceAll("00000000-0000-0000-0000-000000000000", "PLACEHOLDER");
  if (/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(content)
    || /sb_secret_[A-Za-z0-9_-]{12,}/.test(content))
    throw new Error("Private credential or installation ID found in " + name);
}
mkdirSync(join(root, "releases"), { recursive: true });
const output = join(root, "releases", "ministry-tracker-source.zip");
writeFileSync(output, zipSync(files, { level: 6 }));
console.log("Created " + relative(root, output));
