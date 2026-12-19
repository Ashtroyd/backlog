---
name: reviewing-ui-design
description: Checklist for reviewing Backlog UI changes against its Apple-style tokens and type scale, layout, accessibility, state and motion rules, reporting file:line findings. Use when writing or reviewing components, pages or styles, when asked to "review the design", "polish", "check the UI" or "make it look better", and before finishing any UI change.
paths:
  - "src/components/**"
  - "src/app/**/*.tsx"
  - "src/app/globals.css"
---

# Reviewing Backlog UI

Tokens, type scale, fonts and radii are listed in `backlog-feature` → "UI
vocabulary". Don't restate them; check against them.

## How to review

1. List the changed UI files (`git diff --name-only main -- src`).
2. Read each one and walk the rules below. Note every miss.
3. Preview it (`previewing-ui` skill) and check the screenshots against the
   same rules — some only show visually (overflow, hierarchy, truncation).
4. Report findings as `path:line — rule — fix`, most serious first, then fix
   them. "No findings" is fine when true; say which rules you checked.

## Rules

**Tokens**
- Colours only from tokens (`text-muted`, `bg-surface`, `border-line`, …). No raw
  hex, `text-[#…]`, `bg-gray-*`, `text-black` (white only on `bg-accent-fill`,
  `bg-danger` or over cover art).
- Filled buttons with white text use `bg-accent-fill hover:bg-accent-fill-hover`
  — plain `bg-accent` + white text fails contrast in dark mode (3.5:1).
- `star` is for star icons only, never text. `sage`/`accent` text should be
  `font-medium` or larger.
- Small text uses `text-caption2`/`text-footnote`/`text-subhead`, not
  `text-xs` or `text-[13px]`, in new code. `text-body` is a colour, not a size.
- Spacing on the 4 px Tailwind scale; no arbitrary `p-[13px]` values.
- Radii nest: a child's radius ≤ its parent's (sheet `rounded-2xl` →
  card `rounded-xl` → input `rounded-lg`).

**Layout**
- Works at 320, 390 and 1280 px: no sideways scroll, nothing clipped.
- Sits clear of the bottom nav and home indicator (`pb-[env(safe-area-inset-bottom)]`
  patterns already used in sheets and `BottomNav`).
- Flex/grid children holding titles get `min-w-0` plus `truncate` or
  `line-clamp-*`. Test with a 120-character game title.
- Counts, hours, episode numbers and ratings use `tabular-nums`.
- Covers go through `<CoverImage>` with fixed aspect — no layout shift.
- Sticky headers never hide the focused element (`scroll-padding`/`scroll-mt-*`).

**Interaction and accessibility**
- Tap targets ≥ 24 px everywhere, ≥ 44 px (`min-h-11`) for phone actions.
  Grow the hit area with padding, not the icon.
- Icon-only buttons have `aria-label`; decorative icons `aria-hidden`.
- Links navigate (`<Link>`), buttons act. No `onClick` on `div`/`span`.
- Visible focus: never `outline-none` without a `focus-visible:` replacement.
- Status is never colour alone: status chips carry the word, ratings the number.
- Swipe actions (`SwipeRow`) and drag-reorder also have a visible button or
  menu path (WCAG 2.5.7).
- Sheets/modals: focus moves in on open and back on close; Escape closes;
  body scroll locked (`Modal` handles this — use it).
- Toasts go through `toast-bus` so they're announced.

**States**
- Every list has empty, loading (`AppSkeleton`-style, same size as content)
  and error/offline states. Empty states point to the next action — no dead ends.
- Destructive actions use `removeWithUndo` or `ConfirmDialog`.
- Works offline-first: reads from the IndexedDB copy render before the network.

**Motion**
- Animate `transform`/`opacity` only; never `transition-all`.
- Framer Motion inherits `reducedMotion="user"`; CSS animations need
  `motion-reduce:` variants.

**Copy**
- Sentence case. `…` not `...`. Dates/numbers through `Intl`.
- Button labels say what happens ("Mark as finished", not "Submit").

**Performance**
- Lists that can exceed ~50 rows paginate or virtualise.
- Heavy, rarely-opened UI (croppers, importers, charts) loads with
  `next/dynamic`.
- Above-the-fold hero image: `preload` (not `priority`). Everything else lazy.
