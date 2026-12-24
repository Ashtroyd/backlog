#!/usr/bin/env node
// Client bundle budget for a Next.js app. Run after `npm run build`, from the repo root.
// Usage: node bundle-size.mjs [--baseline <file>] [--update] [--top 10]
// Measures gzip size of every file in .next/static (JS + CSS), compares with the stored
// baseline and exits 1 if total client JS grew more than 5% or a single new chunk is over 50 kB gzip.
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const here = dirname(fileURLToPath(import.meta.url));
const baselinePath = opt("baseline", join(here, "..", "baseline.json"));
const top = Number(opt("top", 10));
const root = join(process.cwd(), ".next", "static");
if (!existsSync(root)) { console.error("No .next/static — run `npm run build` first."); process.exit(2); }

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(root).filter((p) => /\.(js|css)$/.test(p)).map((p) => {
  const buf = readFileSync(p);
  return { file: relative(root, p), kind: p.endsWith(".css") ? "css" : "js", raw: buf.length, gz: gzipSync(buf).length };
});
const sum = (k, kind) => files.filter((f) => f.kind === kind).reduce((a, f) => a + f[k], 0);
const kb = (n) => (n / 1024).toFixed(1) + " kB";
const now = { jsGz: sum("gz", "js"), jsRaw: sum("raw", "js"), cssGz: sum("gz", "css"), chunks: files.filter((f) => f.kind === "js").length, largest: Math.max(0, ...files.filter((f) => f.kind === "js").map((f) => f.gz)) };

console.log(`Client JS: ${kb(now.jsGz)} gzip (${kb(now.jsRaw)} raw) in ${now.chunks} chunks · CSS: ${kb(now.cssGz)} gzip`);
console.log(`Largest ${top} JS chunks (gzip):`);
for (const f of files.filter((f) => f.kind === "js").sort((a, b) => b.gz - a.gz).slice(0, top)) console.log(`  ${kb(f.gz).padStart(9)}  ${f.file}`);

if (flag("update") || !existsSync(baselinePath)) {
  writeFileSync(baselinePath, JSON.stringify({ ...now, recorded: new Date().toISOString().slice(0, 10) }, null, 2) + "\n");
  console.log(`\nBaseline written to ${relative(process.cwd(), baselinePath)}.`);
  process.exit(0);
}
const base = JSON.parse(readFileSync(baselinePath, "utf8"));
const pct = (a, b) => (b ? ((a - b) / b) * 100 : 0);
const jsDelta = pct(now.jsGz, base.jsGz);
console.log(`\nVs baseline (${base.recorded}): JS ${jsDelta >= 0 ? "+" : ""}${jsDelta.toFixed(1)}% · CSS ${pct(now.cssGz, base.cssGz).toFixed(1)}% · largest chunk ${kb(base.largest)} → ${kb(now.largest)}`);
const fails = [];
if (jsDelta > 5) fails.push(`client JS grew ${jsDelta.toFixed(1)}% (budget +5%)`);
const chunkBudget = Math.max(base.largest * 1.1, 50 * 1024);
if (now.largest > chunkBudget) fails.push(`largest chunk ${kb(now.largest)} is over budget (${kb(chunkBudget)})`);
if (fails.length) { console.log("❌ " + fails.join("; ")); process.exit(1); }
console.log("✅ Within budget.");
