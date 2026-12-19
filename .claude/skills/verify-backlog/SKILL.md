---
name: verify-backlog
description: Runs Backlog's check suite (type check, lint, unit tests, production build, and Playwright end-to-end tests when credentials exist) and reports results. Use after any code change, before committing, or when asked whether everything still works.
---

# Verify Backlog

From the repo root. CI (`.github/workflows/ci.yml`) runs the same steps on
every push and pull request.

```bash
[ -d node_modules ] || npm ci
npx tsc --noEmit
npm run lint
node --experimental-strip-types --test tests/*.unit.mjs
NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL:-http://127.0.0.1:9} \
  NEXT_PUBLIC_SUPABASE_ANON_KEY=${NEXT_PUBLIC_SUPABASE_ANON_KEY:-build} npm run build
```

The build prerenders pages that import the Supabase client, so it fails with
"supabaseUrl is required" when no env is set. The placeholders above are
enough (nothing is fetched at build time); CI sets the real public values.

Then, only if `E2E_PASSWORD` is available (it isn't in a fresh cloud
container):

```bash
npx playwright test --trace off
```

## What passing looks like

- `tsc`, `lint`: no output besides the npm banner; treat warnings as failures.
- Unit tests: `# fail 0`. A new test only runs if it's `tests/*.unit.mjs`; it
  loads TypeScript from `src/lib` by transpiling it (copy the `load()` helper
  from an existing test), so keep tested modules free of React/Supabase.
- `npm run build` lists every route.
- SQL behaviour tests (`tests/*.sql`) need a database with the migrations
  applied — run them on a throwaway local Postgres, never the live project
  (see `backlog-db-change`).

## What this can't check

Without `.env.local` the app shows the sign-in screen, so a green build says
nothing about signed-in screens. Use `previewing-ui` to look at components
with sample data, and say plainly what wasn't clicked through.

## Report

A short table: check → ✅/❌/skipped (with why), plus the first error lines of
any failure.
