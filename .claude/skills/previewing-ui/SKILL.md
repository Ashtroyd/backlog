---
name: previewing-ui
description: Renders Backlog UI in a headless browser and checks it — full-page screenshots at phone and desktop widths, light and dark, plus axe WCAG 2.2 AA scan, sideways-scroll and tap-target checks. Use after changing any component or page, when asked to "show", "screenshot" or "preview" UI, or before calling UI work done.
---

# Previewing Backlog UI

Everything inside `src/app/(app)` sits behind `AppShell`'s sign-in gate and
reads the user's library from Supabase, which this container can't reach. So
render the components you changed on a throwaway page **outside** `(app)`
with sample props, then audit that page. The root layout doesn't gate, so no
route config is needed.

## 1. Make a scratch page

`src/app/preview-scratch/page.tsx`:

```tsx
import { StarRating } from "@/components/StarRating";

export default function Preview() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 bg-paper p-4">
      <h1 className="sr-only">Preview</h1>
      <StarRating value={3.5} />
      {/* each changed component: empty, typical and very long content */}
    </main>
  );
}
```

`w-full min-w-0` on `<main>` matters: without it the page can look fine while
the real layout overflows. Components that read `backlog-store`, call
`supabase` on mount or need the toast/undo providers won't render alone —
preview their presentational children, or pass props that skip the fetch.
The signed-out screen (`AuthScreen`) is simply `/`.

## 2. Start a dev server (background) with dummy env

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_ANON_KEY=preview npx next dev -p 3300
```

Wait until `curl -s -o /dev/null -w '%{http_code}' localhost:3300/preview-scratch` gives 200.

## 3. Run the audit

```bash
node .claude/skills/previewing-ui/scripts/ui-audit.mjs --routes /preview-scratch,/ --dark
```

Options: `--widths 320,390,1280` (320 stresses truncation), `--scale 2` for
screenshots the user will see, `--out <dir>` (default `.ui-audit/`,
git-ignored). `--dark` emulates the OS setting, which the theme follows on
"Automatic". Exit 1 means serious/critical axe violations, sideways scroll,
targets under 24 px or a console error on load; `report.json` has the
failing element and the reason. Phone targets under 44 px are warnings: fix
them on anything tapped often (list rows, steppers, bottom nav, sheet actions).

Then **look at every PNG** with the Read tool — the script can't judge
layout, hierarchy or truncation. Review them with `reviewing-ui-design`.
Fix, re-run, repeat until clean.

## 4. Clean up (always, even if you stop early)

```bash
pkill -f "next dev -p 3300"
rm -rf src/app/preview-scratch .next/dev .ui-audit
```

`git status` must show none of these before you commit.

## Gotchas

- Before auditing, make sure port 3300 is free (`curl -s localhost:3300` should
  fail). A server left over from another repo, or the `next-server` child that
  `next start` leaves behind, will answer instead and you'll audit the wrong
  app. Stop leftovers with `pkill -f next-server`.
- This repo pins its own `@playwright/test`, whose browser build may not be
  downloaded. The script then falls back to the container's preinstalled
  Chromium (`/opt/pw-browsers/chromium`, or `$UI_AUDIT_CHROMIUM`). Never run
  `playwright install` here.
- After editing tokens in `globals.css`, restart the dev server and
  `rm -rf .next/dev` first: hot reload can keep serving old values.
- The round "N" in the bottom-left of screenshots is the Next dev indicator.
- Screenshots use `reducedMotion: "reduce"`, so check motion (Framer Motion
  respects `MotionConfig reducedMotion="user"`) by reading the code.
- axe can't judge focus order or contrast inside images — check those by
  reading the markup.
