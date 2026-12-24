---
name: building-backlog-ui
description: Front-end engineering for Backlog - client stores, optimistic saving, sheets, swipe and keyboard behaviour, offline, posters and speed in Next.js 16, React 19 and Motion. Use when building or changing screens and components in src/app or src/components.
---

# Building Backlog's interface

Start from `backlog-feature` (where files go, tokens, checklist). This covers how to build them well.

## It's a client app

- `AppShell` gates on the session, then renders `Sidebar` (from 1024 px), or `Nav` (the bar with page
  buttons, bell and avatar) and `BottomNav` (the tab bar) below it. They share the unread count in
  `nav-context.ts`; the tab bar's current tab is `activeTab` in `last-section.ts`.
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

## Shared parts

Use these before writing your own. CSS classes are in `globals.css`; utilities on the same element win.

| Need | Use |
| --- | --- |
| Page title | `<PageHeader title eyebrow subtitle back={{label, href}} actions toolbar>` from `ui/PageHeader`: first child of the page's outermost element, no top padding above it. Phone: `actions` join the bell and avatar. `toolbar` is desktop only and makes the header stick. A page without it still gets the bell and avatar on a row above |
| Phone or desktop in JS | `useIsDesktop()` from `ui/PageHeader` (1024 px) |
| Button | `btn` (grey) + `btn-prominent` (one per screen), `btn-destructive`, `btn-large`; disabled prominent turns grey by itself, so no `disabled:opacity-*`; `btn-plain` for orange words; `btn-round` with an icon and `aria-label` |
| Section title | `<SectionHeading trailing>` from `ui/List` |
| Grouped rows | `<ListGroup heading trailing footnote>` with `<ListRow icon poster title detail trailing opens href onClick htmlFor>`; by hand, `list-group` and `list-row` (`--inset` is where its hairline starts) |
| End of a row | `value-field` on a date or number input, `<PullDown>` for a select, `switch` on a checkbox or `role="switch"` button (green when on) |
| Form row | In a `list-group`: `form-row` on a `<label>` or `<div>`, holding `form-label` then the control, pushed right. Never a small label above a filled box |
| Words in a form | `form-row` with `data-text`, and `form-value` on the bare `<input>`; the values line up |
| Choice, date or number in a form | `<PullDown>` for a select (up/down chevrons); `value-field` on a date or number input |
| Long text | `<div className="form-text"><textarea className="form-area" /></div>` in a `list-group` |
| Action row | `form-action` on a button, link or file `<label>`; add `btn-destructive` for red |
| Note under a group | `form-foot`, or `footnote` on `<ListGroup>` |
| Fields | `field` on an input, select or textarea; `<SearchField value onValueChange>`. Focus is a thin grey inner ring and an orange caret, never an orange glow |
| Choices | `<Segmented label options value onChange>`; `<SegmentedNav>` for links; `<WordFilter>` for words with counts |
| Posters in a row | `shelf` with `[--shelf-w:8rem]` |
| Feedback | `<ProgressBar value max mark done>`, `<EmptyState title action>`, `<Notice kind="error" action>` from `ui/Feedback` |
| Sheet's top | `<SheetBar title onClose closeLabel trailing>` first inside `<Modal>`; `floating` over a poster (wrap the poster in `SheetDragArea`). `<Modal size="large">` is the title's 880 px panel |
| Text | `type-large`, `type-hero`, `type-title`, `type-heading`, `type-stat`, `type-body`, `type-secondary`, `type-footnote`, `type-caption`; they step down on desktop |
| Glass | `glass`, only on controls floating over content |

## Sheets, menus and gestures

- Build on `Modal` (`sheet` for phones): it handles focus, Escape, scroll lock and swipe down, and the panel
  scrolls inside itself. Inside it `bg-group` and `bg-surface` become the sheet's own group colour. A header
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
