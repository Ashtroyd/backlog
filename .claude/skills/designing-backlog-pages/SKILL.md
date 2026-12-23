---
name: designing-backlog-pages
description: Design direction for Backlog - the native Apple look, hierarchy, colour from posters, phone-first layout, states and motion - and how to write a design spec or judge a finished screen. Use when laying out a new screen, redesigning one, or reviewing screenshots.
---

# Designing Backlog's screens

`reviewing-ui-design` holds the pass/fail rules and `applying-apple-guidelines` how Apple's controls
work. This is about what makes a screen *good*.

## The idea

It should feel like an app Apple could have shipped beside TV and Music, for someone deciding what to
play or watch tonight. The interface is quiet and familiar so the posters are loud. If a screen would
look the same with the posters removed, it isn't using what makes it this site.

The owner chose this on 23 December 2026, to match their other site, the Album Archive
(https://github.com/Ashtroyd/bazcario-album-archive). When the two should match, read the newest
`main` there first, `designing-archive-pages` in particular. Copy its shapes and spacing, never its
facts: albums, track scores and track bars don't exist here. The owner's rules:

- **Neutral system backgrounds**, light and dark. **No single colour tinting a page**, including a
  title's own page: its colour comes from its poster, not from a wash behind the words.
- **Orange is the one accent, used sparingly**: the prominent button, the current tab's icon, links.
  Never decoration, never a row of orange buttons.
- **No pill-shaped text fields.** No tinted cards everywhere. Nothing that feels like Material.
- **Phone**: a floating tab bar, sheets that slide up, large titles. **Desktop**: a Mac-style sidebar.
- Apple's own font on Apple devices, and on Windows the same choice as the Album Archive.
- **A redesign changes no features and no data.**

## What Backlog is made of

- **Posters are 2:3**, for all four types. Games come from Steam and IMDb and can be missing, so the
  no-art state (the title's first letter) is common, not rare.
- **Four sections** (Games, Movies, Series, Anime) share one library screen, `Library.tsx`.
- **A title opens as a sheet**, `DetailModal.tsx`, over whatever was there: status, dates, progress or
  hours, stars, review, private notes. It is the busiest screen; protect its order.
- **Up Next** (`Home.tsx`) is shelves the person can reorder and hide. Any of them may be missing.
- **Stars** run from half to five. **Statuses** are Backlog, Playing or Watching, On hold, Completed,
  Dropped, and Live Service for games that never end.

## Deciding a layout

1. **One job.** Write the question the screen answers. Up Next: "What now?" Library: "Where is it?"
   Title: "Where am I with this?" Your Year: "What did I get through?" The answer is the biggest thing
   on the first phone screen.
2. **Rank everything else.** Primary, supporting, on tap, gone. In a redesign "gone" isn't allowed, but
   "in the ⋯ menu" is.
3. **Phone first, 390 px.** Then ask what 1280 px *adds*. A stretched phone page isn't a desktop design.
4. **Use real shapes.** No art, a 70-character title, 0 titles and 600, a series with 1,100 episodes,
   an unrated film, a game with no end, a friend with nothing shared.
5. **Give the screen one moment**, usually a poster or a number, and keep the rest plain.

## States and motion

Design empty, loading, offline, error and private states with the screen, not after. An empty state
says what will be here and gives the one action that fills it.

A poster travels from its shelf into the sheet (Motion `layoutId`); keep that, it is the site's best
moment. Otherwise motion is short, `transform` and `opacity` only, and still under reduced motion.

## A design spec

```
Screen and its one job:
First phone screen, top to bottom:
Rest of the screen, in order:
At 1280 px, what changes:
Where every existing control went: old place → new place
Type and colour: tokens and classes for each part
Interactions: tap, swipe, hover, keyboard, what animates
States: empty / loading / offline / error / private
Reuse: existing components. New: only what's missing, and why.
```

Name real classes and components, so the developer doesn't have to guess.

## Judging a finished screen

Open every picture: 390 and 1280, light and dark. Then:

1. **Squint.** What do you see first? Is it the screen's one job?
2. **Cover the posters.** Does the rest hold together in grey?
3. **Count the orange.** More than one filled button, or orange on something you can't tap, is a fault.
4. **Look for the worst case**, not the nicest poster.
5. **Compare with the neighbours** for spacing, heading size and tone.
6. Walk the `reviewing-ui-design` rules, and check no control was lost.

Report findings as **must fix** (breaks the job, unreadable, inaccessible, against the owner's words),
**should fix** (weak hierarchy, inconsistent) or **could** (taste). Give the screen, the file if you
know it, what's wrong and the exact change. End with "ship" or "not yet". Say plainly when something
is good, so it isn't "improved" away.
