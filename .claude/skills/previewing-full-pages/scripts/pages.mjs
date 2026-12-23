#!/usr/bin/env node
// Signs in to the sample library (review server + app running) and screenshots real pages.
// node pages.mjs [--routes /,/games] [--widths 390,1280] [--dark] [--fold] [--scale 1] [--out .ui-preview] [--base http://localhost:3102]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const has = (name) => process.argv.includes(`--${name}`);
let playwright;
try { playwright = createRequire(import.meta.url)("playwright"); } catch { playwright = createRequire(join(process.cwd(), "package.json"))("@playwright/test"); }
const base = arg("base", "http://localhost:3102");
const ALL = "/,/games,/movies,/series,/anime,item:games:saltmarsh,item:series:the-weather-room,item:movies:night-ferry,/year,/calendar,/diary,/recap,/friends,/friends/priya,/messages,/messages/priya,/shared,/profile";
const routes = arg("routes", ALL).split(",");
const widths = arg("widths", "390,1280").split(",").map(Number);
const out = arg("out", ".ui-preview");
mkdirSync(out, { recursive: true });
const browser = await playwright.chromium.launch().catch(() => playwright.chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }));
let bad = 0;
await Promise.all((has("dark") ? ["light", "dark"] : ["light"]).map(async (scheme) => {
  for (const width of widths) {
    const phone = width < 768;
    const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: Number(arg("scale", 1)), colorScheme: scheme, hasTouch: phone, isMobile: phone, reducedMotion: "reduce", serviceWorkers: "block" });
    await ctx.addInitScript(() => localStorage.setItem("backlog:tourSeen", "true"));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/WebSocket|realtime/i.test(m.text())) errors.push(m.text()); });
    await page.goto(base);
    // Until React has taken over, typing is lost and the button does nothing.
    await page.waitForFunction(() => { const b = document.querySelector("input[type=password]"); return b && Object.keys(b).some((k) => k.startsWith("__react")); });
    await page.waitForTimeout(500);
    await page.getByRole("textbox", { name: /email/i }).last().fill("reviewer@example.test");
    await page.getByLabel("Password", { exact: true }).last().fill("review-only");
    await page.getByRole("button", { name: "Log in", exact: true }).last().click();
    await page.getByRole("navigation", { name: "Main" }).first().waitFor();
    for (const route of routes) {
      const [kind, section, slug] = route.split(":");
      const path = kind === "item" ? `/${section}?item=item-${slug}` : route;
      await page.goto(base + path);
      await page.waitForTimeout(route === "/" ? 5000 : 1500);
      await page.addStyleTag({ content: "nextjs-portal{display:none}" });
      const name = route.replace(/^\/$/, "home").replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-");
      await page.screenshot({ path: join(out, `${name}-${width}${scheme === "dark" ? "-dark" : ""}.png`), fullPage: !has("fold") && kind !== "item" });
      // Against the width asked for: a phone page that is too wide zooms out, and innerWidth grows with it.
      const over = await page.evaluate((w) => document.documentElement.scrollWidth - w, width);
      if (over > 0 || errors.length) { bad++; console.log(`${route} ${width} ${scheme}: ${over > 0 ? `${over}px cut off; ` : ""}${[...new Set(errors)].slice(0, 2).join(" | ").slice(0, 300)}`); }
      errors.length = 0;
    }
    await ctx.close();
  }
}));
await browser.close();
console.log(bad ? `${bad} pages to look at.` : `Screenshots in ${out}. Nothing cut off, no console errors.`);
