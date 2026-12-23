---
name: building-backlog-ui
description: Front-end engineering for Backlog - client stores, optimistic saving, sheets, swipe and keyboard behaviour, offline, posters and speed in Next.js 16, React 19 and Motion. Use when building or changing screens and components in src/app or src/components.
---

# Building Backlog's interface

Start from `backlog-feature` (where files go, tokens, checklist). This covers how to build them well.

## It's a client app

- `AppShell` gates on the session, then renders `Sidebar` (from 1024 px), `Nav` (below it),
  `BottomNav` (below 640 px) and the page. All three navs share `activeTab` in `last-section.ts` and the
  unread count in `nav-context.ts`; change them together.
- First paint matters: `boot-script.ts` marks a saved session and `AppSkeleton` draws before React. If
  the shell's layout changes, change the skeleton with it, or the page jumps.
- Screens draw last visit's copy at once (`boot-cache.ts`, IndexedDB through `offline-store.ts`), then
  refresh. Never blank a screen while fetching.
- Derive during render. Effects are for the outside world only.

## Saving

- Follow `saveItem` in `Home.tsx` and `update` in `Library.tsx`: show the new value, save behind it, put
  the old one back with a toast if it fails.
- Quick edits offer Undo (`saveWithUndo`, `removeWithUndo` in `undo.ts`). Undo restores exactly what was
  there, including `completed_at`.
- `DetailModal` keeps a draft. A failed save keeps the draft, and closing with changes asks first.
- Dated actions (+1 episode, Log Watch, a session) go through the database functions that write history
  as well as progress. Never just raise `progress`.

## Sheets, menus and gestures

- Build on `Modal` (`sheet` for phones): it handles focus, Escape, scroll lock and swipe down. A header
  that should drag the sheet goes in `SheetDragArea`.
- Menus use `PopoverMenu`. Library rows use `SwipeRow`, always with the same action in a menu too.
- `layoutId` for a poster must be unique on the page: the same title can sit on several shelves. See
  `shelfCoverId`.
- `BottomNav` follows a finger between tabs; keep plain taps, keyboard and new-tab clicks working.
- Shortcuts live in `KeyboardShortcuts.tsx` and `CommandPalette.tsx`; ⌘K opens search everywhere.
- Fields are at least 16 px on phones, or iOS zooms in.

## Posters

- `CoverImage` with `sizes`, inside a fixed 2:3 box. It falls back to the title's first letter.
- New image hosts go in `next.config.ts`. Lists over about 50 posters load lazily.

## Tests find things by their words

Playwright specs look up buttons and headings by accessible name ("Watched tonight", "+1 episode watched
for …"). In a design change keep names as they are. If one must change, update `tests/` in the same change.

## Before handing over

1. `npx tsc --noEmit && npm run lint && node --experimental-strip-types --test tests/*.unit.mjs`.
2. Preview with `previewing-full-pages` at 390 and 1280, light and dark, and open the pictures; then 320.
3. The isolated browser tests, if behaviour could have changed:
   `npx playwright test -c tests/support/watch-history.config.ts --trace off` (stop any preview first).
4. Use it by keyboard only, once.
5. Hand over: files changed, what you previewed, states you couldn't produce, and where you left the spec.
