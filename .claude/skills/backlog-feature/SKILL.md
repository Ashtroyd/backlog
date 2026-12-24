---
name: backlog-feature
description: Conventions for adding or changing screens, components, data stores, API routes and styles in Backlog (games/movies/series/anime tracker; Next.js 16 App Router, React 19, Supabase from the browser, Tailwind 4). Use before writing any feature code in src/.
---

# Building features in Backlog

This is **Next.js 16** — read the matching guide in `node_modules/next/dist/docs/`
before using an API you haven't seen in this repo. `params` and
`searchParams` are Promises (`const { section } = await params`).

## How the app is shaped

Backlog is mostly a **client app**. `src/app/(app)/layout.tsx` renders
`AppShell` (client), which gates on the Supabase session, shows
`AuthScreen` / `Onboarding`, then the app with `Nav`, `Sidebar`,
`BottomNav`, `CommandPalette`, `Toaster` and friends. Pages are thin server
files that hand off to a client component (`[section]/page.tsx` →
`<Library>`).

- **Data**: the browser talks to Supabase directly with the anon client in
  `src/lib/supabase.ts`; RLS protects rows. Library state lives in
  `src/lib/backlog-store.ts` (session hook, optimistic writes, offline copy in
  IndexedDB via `offline-store.ts`, boot cache via `boot-cache.ts`). Feature
  data helpers sit beside it (`diary-data.ts`, `goals-data.ts`,
  `monthly-recap-data.ts`, `year-data.ts`).
- **Server code** is only for third-party fetches and jobs:
  `src/app/api/<name>/route.ts` (search, detail, trending, episodes, import,
  steam, cron, health, errors) and helpers in `src/lib/server/`. Routes that
  act for a user forward the user's access token and build a per-request
  client (see `src/lib/server/steam.ts`); only cron jobs use the service-role
  key.
- **Pure logic** goes in `src/lib/<thing>.ts` with no Supabase or React
  imports so `tests/<thing>.unit.mjs` can load it (see `goals.ts`,
  `year-story.ts`, `start-picker.ts`).

## Where things go

| Kind | Location |
| --- | --- |
| New screen | `src/app/(app)/<route>/page.tsx` (thin, sets `metadata`) + a client component in `src/components/` |
| Sheet / dialog | build on `Modal.tsx`; bottom sheet on phones, centred on desktop |
| Mutation | a function in the relevant `src/lib/*-data.ts` or `backlog-store.ts` using `supabase`; optimistic update first, roll back + `toast("error", …)` on failure |
| Delete | `removeWithUndo` from `src/lib/undo.ts` (no confirm dialog); `ConfirmDialog` only for truly irreversible bulk actions |
| Feedback | `toast(kind, message, { action })` from `src/lib/toast-bus.ts` |
| Keyboard / palette | register in `KeyboardShortcuts.tsx` / `CommandPalette.tsx` via the bus files |
| External API | `src/app/api/<name>/route.ts`, with timeouts, no secrets in responses |
| Migration | see the `backlog-db-change` skill |

## UI vocabulary

Tokens are in `src/app/globals.css` (Apple roles, light and dark). Backgrounds:
`page`, `group` (rows on the page), `sheet`, `fill` (fields, grey buttons),
`fill-strong`, `raised` (chosen segment). Text: `ink`, `body`, `muted`, and
`accent` for orange words you can tap. Also `accent-icon`, `accent-fill`
(behind white text), `line`, `bar` and `bar-strong` (charts, progress), `star`,
`star-empty`, `done`, `danger`, `badge`, `--switch-on`. Use them as Tailwind colours
(`bg-group`, `text-muted`), never raw hex. `paper`, `surface`, `ivory`, `sage`,
`accent-soft` and `sage-soft` are earlier names for the same neutral roles;
don't use them in new code.

Text styles are the `type-*` classes; small one-off sizes are `text-caption2`
(11px), `text-footnote` (13px) and `text-subhead` (15px). `text-body` is a
**colour**. The font is `--font` in `globals.css`: San Francisco
on Apple devices (`<html data-apple>`, set in `layout.tsx`), Inter from `src/app/fonts` elsewhere. Radii:
`rounded-group`, `rounded-field`, `rounded-seg`, `rounded-poster`,
`rounded-poster-lg`, `rounded-thumb`; `rounded-full` for buttons and avatars.
Shared buttons, rows, fields and headers are listed in `building-backlog-ui`.

Covers go through `<CoverImage>`; new image hosts need adding to
`next.config.ts` `images.remotePatterns`. Ratings use `<StarRating>`.

## Before you finish

1. Empty, loading (skeleton matching the final layout) and error states.
2. Works at 390px wide and on desktop; tap targets ≥ 44px on phones.
3. Offline: reads should fall back to the device copy; writes show a clear
   "you're offline" message rather than failing silently.
4. Visible changes: preview them with `previewing-ui` and review them with
   `reviewing-ui-design`.
5. New dependency or big client component: run `checking-performance-budget`.
6. Finish with `verify-backlog`.
