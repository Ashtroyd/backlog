#!/usr/bin/env node
// Screenshots + automated checks for pages served by a running dev/prod server.
// Usage: node ui-audit.mjs --base http://localhost:3300 --routes /preview-scratch,/ [--widths 390,1280] [--out .ui-audit] [--dark]
// Prints a compact report and writes PNGs + report.json to --out.
// Exit code 1 when there are serious/critical axe violations, sideways scrolling or targets under 24px.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "true"]);
    return acc;
  }, []),
);
if (args.help || !args.routes) {
  console.log(`ui-audit — screenshots, axe (WCAG 2.2 A/AA), overflow and tap-target checks
  --base     server URL (default http://localhost:3300)
  --routes   comma-separated paths, e.g. /preview-scratch
  --widths   comma-separated viewport widths (default 390,1280)
  --out      output folder (default .ui-audit)
  --dark     also capture with prefers-color-scheme: dark
  --scale    deviceScaleFactor for screenshots (default 1)`);
  process.exit(args.help ? 0 : 2);
}

const req = createRequire(join(process.cwd(), "package.json"));
const load = (name) => { try { return req(name); } catch { try { return createRequire(import.meta.url)(name); } catch { return null; } } };
const playwright = load("playwright") ?? load("@playwright/test");
if (!playwright) { console.error("Playwright not found. In this cloud container it is preinstalled; elsewhere run: npm i -D @playwright/test"); process.exit(2); }
const axeMod = load("@axe-core/playwright");
const AxeBuilder = axeMod?.default ?? axeMod?.AxeBuilder ?? null;

const base = (args.base ?? "http://localhost:3300").replace(/\/$/, "");
const routes = args.routes.split(",").map((r) => r.trim()).filter(Boolean);
const widths = (args.widths ?? "390,1280").split(",").map(Number);
const out = resolve(args.out ?? ".ui-audit");
const schemes = args.dark ? ["light", "dark"] : ["light"];
mkdirSync(out, { recursive: true });

const slug = (r) => (r.replace(/^\/|\/$/g, "").replace(/[^a-z0-9]+/gi, "-") || "home");
// A repo can pin a Playwright whose browser build isn't downloaded. Fall back to the
// cloud container's preinstalled Chromium (or $UI_AUDIT_CHROMIUM) instead of downloading.
const fallbackChrome = process.env.UI_AUDIT_CHROMIUM ?? "/opt/pw-browsers/chromium";
const browser = await playwright.chromium.launch().catch(async (err) => {
  const { existsSync } = await import("node:fs");
  if (!existsSync(fallbackChrome)) throw err;
  return playwright.chromium.launch({ executablePath: fallbackChrome, args: ["--headless=new", "--no-sandbox"] });
});
const report = [];
/** @type {any} */
let failing = false;

for (const scheme of schemes) for (const width of widths) {
  const ctx = await browser.newContext({
    viewport: { width, height: width < 768 ? 844 : 900 },
    deviceScaleFactor: Number(args.scale ?? 1),
    reducedMotion: "reduce",
    colorScheme: scheme,
    hasTouch: width < 768,
  });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on("pageerror", (e) => consoleErrors.push(String(e.message).slice(0, 200)));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200)); });
  for (const route of routes) {
    const entry = { route, width, scheme, file: null, overflowPx: 0, smallTargets: [], axe: null, consoleErrors: [] };
    try {
      await page.goto(base + route, { waitUntil: "networkidle", timeout: 90_000 });
      await page.waitForTimeout(300);
      entry.file = join(out, `${slug(route)}-${width}${scheme === "dark" ? "-dark" : ""}.png`);
      await page.screenshot({ path: entry.file, fullPage: true });
      entry.overflowPx = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      // Targets under 24px fail WCAG 2.2 (2.5.8); on phones we also count those under 44px (house rule).
      const targets = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=switch],[role=checkbox],[role=tab]")) {
          let r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          // A checkbox or radio is hit through its <label> too; measure the larger of the two.
          if (el.tagName === "INPUT" && /^(checkbox|radio)$/.test(el.type) && el.labels?.length) {
            const lr = el.labels[0].getBoundingClientRect();
            if (Math.min(lr.width, lr.height) > Math.min(r.width, r.height)) r = lr;
          }
          const inlineLink = el.tagName === "A" && el.closest("p") !== null;
          const name = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || el.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
          out.push({ label: `${el.tagName.toLowerCase()} "${name}" ${Math.round(r.width)}×${Math.round(r.height)}`, min: Math.min(r.width, r.height), inlineLink });
        }
        return out;
      });
      entry.smallTargets = targets.filter((t) => !t.inlineLink && t.min < 24).map((t) => t.label).slice(0, 15);
      entry.under44 = width < 768 ? targets.filter((t) => !t.inlineLink && t.min < 44).length : 0;
      if (AxeBuilder) {
        const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        entry.axe = res.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")), details: v.nodes.slice(0, 5).map((n) => ({ target: n.target.join(" "), html: n.html.slice(0, 160), why: (n.failureSummary ?? "").split("\n").slice(1).join(" ").trim() })) }));
      }
      if (entry.overflowPx > 0 || entry.smallTargets.length > 0 || entry.axe?.some((v) => v.impact === "serious" || v.impact === "critical")) failing = true;
    } catch (e) {
      entry.error = String(e.message).split("\n")[0];
      failing = true;
    }
    entry.consoleErrors = consoleErrors.splice(0);
    report.push(entry);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));

for (const e of report) {
  console.log(`\n${e.route} @ ${e.width}px ${e.scheme}${e.file ? ` → ${e.file}` : ""}`);
  if (e.error) { console.log(`  ❌ load failed: ${e.error}`); continue; }
  console.log(`  ${e.overflowPx > 0 ? `❌ scrolls sideways by ${e.overflowPx}px` : "✅ no sideways scroll"}`);
  if (e.smallTargets.length) console.log(`  ❌ tap targets under 24px (WCAG 2.5.8): ${e.smallTargets.join("; ")}`);
  if (e.under44) console.log(`  ⚠️ ${e.under44} tap targets under 44px on this phone width (check the main actions)`);
  if (e.axe === null) console.log("  ⚠️ axe not installed — run: npm i -D @axe-core/playwright");
  else if (e.axe.length === 0) console.log("  ✅ 0 axe violations (WCAG 2.2 A/AA)");
  else for (const v of e.axe) console.log(`  ${v.impact === "serious" || v.impact === "critical" ? "❌" : "⚠️"} axe ${v.impact} ${v.id}: ${v.help} — ${v.targets.join(" | ")}`);
  if (e.consoleErrors.length) console.log(`  ⚠️ console errors: ${e.consoleErrors.slice(0, 3).join(" | ")}`);
}
console.log(`\nReport: ${join(out, "report.json")}`);
process.exit(failing ? 1 : 0);
