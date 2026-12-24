---
name: testing-backlog
description: How to test a finished change to Backlog like a dedicated QA tester - acceptance checks, exploratory testing by risk, sample people and titles, device and theme coverage, and bug reports. Use before merging a feature, fix or redesign, or when asked to find bugs.
---

# Testing Backlog

`verify-backlog` proves the code builds; you prove it does what the brief says. Assume there's a bug.

## Set up

Use `previewing-full-pages`: the real site, signed in, with an invented library. If the lead says it's
running, use it. Never test against the live project. `tests/*.spec.ts` that use `tests/support/accounts.ts`
sign in to live test accounts, so don't run those; the isolated set is
`npx playwright test -c tests/support/watch-history.config.ts --trace off` (it needs ports 3100–3102 free).

Drive the site with Playwright from a script in `/tmp/qa/`. Check what got **saved** by reloading and by
reading `http://127.0.0.1:3101/__review/state`, as well as what the screen shows. The review server isn't a
real database: it has no row level security, so privacy needs the SQL tests on a local Postgres.

## Three passes

**1. Acceptance.** Every check in the brief: pass, fail or couldn't test, with evidence.

**2. Explore by risk.**

| Risk | Try |
| --- | --- |
| Lost progress | Three fast +1 taps, leave mid-save, `POST /__review/fail-next`, two tabs, Undo twice |
| Lost edits | Type a review, then swipe down, press Escape, click outside, press Back |
| Wrong status | Undo after Completed must bring back the old date; last episode; a live-service game |
| Wrong numbers | Work out a goal and a month by hand; 31 December in a non-UTC browser |
| Broken layout | 320 px, 70-character title, no poster, 0 titles, 600 titles, five-digit hours |
| Dead ends | A bad `?item=`, a deleted title, no friends, offline, signed out |
| Input | Empty, -1, 1441 minutes, 5.5 stars, emoji, `<b>`, spaces only |

**3. Neighbours.** Run the screens that share the changed code and check they still act the same.

## A redesign must lose nothing

Before judging looks, list every control on the old screen (from the old code or a "before" picture) and find
each one on the new screen: buttons, ⋯ menu items, swipe actions, long-press menus, keyboard shortcuts, links,
empty states, screen reader names. A missing one is a **major** bug, or a blocker if nothing else does its job.

## Coverage

Phone 390 and desktop 1280, light and dark, for anything visual, plus 320 for overflow and 700 for the width
between. Once by keyboard alone, once with reduced motion. Run `previewing-ui`'s audit for accessibility, then
"Checking on Apple devices and Windows" in `applying-apple-guidelines`. Playwright isn't a real iPhone or a
real Windows PC: say so whenever fonts, date fields, the on-screen keyboard, safe areas or sharing matter.

## A bug report

```
[blocker | major | minor] What goes wrong, in one line
Where: screen, width, theme
Steps: numbered, from sign-in
Expected / Actual:
Evidence: screenshot path, console line or saved state
Likely cause: file:line, only if you looked
```

- **Blocker**: loses or leaks data, wrong progress, or the main job can't be done.
- **Major**: a real person will hit it, and it's confusing or broken.
- **Minor**: cosmetic or rare.

Reproduce it twice. Mark anything you suspect but couldn't reproduce.

## Verdict

The acceptance table; bugs, worst first; missing automated tests by name; what you didn't test and why; then
**ship** or **don't ship yet**. "No bugs found" is fine if you say what you tried.
