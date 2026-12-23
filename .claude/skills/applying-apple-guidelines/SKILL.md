---
name: applying-apple-guidelines
description: Apple's Human Interface Guidelines translated for Backlog as a web app on iPhone, iPad, Mac and Windows - touch, type sizes, navigation, sheets, materials, motion and accessibility. Use when designing, building or testing how the site looks and feels, or making it feel more native.
---

# Applying Apple's guidelines

The guidelines are written for native apps. This is what carries over to a website opened in a
browser or installed as an app. Checked against Apple's pages on 23 December 2026.

**Order of authority**: the owner's words (`designing-backlog-pages`), then accessibility, then Apple.

## Read the live page first

This file is a summary and goes out of date. Before you specify, build or test a control, read its
page. Apple's pages need JavaScript, but each has a plain version: add `.md` to the address.

```bash
curl -sS https://developer.apple.com/design/human-interface-guidelines/tab-bars.md
```

Topics that matter here: `layout`, `typography`, `color`, `dark-mode`, `materials`, `motion`,
`accessibility`, `gestures`, `buttons`, `menus`, `tab-bars`, `sidebars`, `toolbars`, `sheets`,
`search-fields`, `text-fields`, `lists-and-tables`, `segmented-controls`, `charts`,
`designing-for-ios`, `designing-for-macos`. Each ends in a change log, so you can see what is new.
If a page and this file disagree, the page wins; tell the lead so this file is corrected.

## Not Material

The owner's first attempt at this look on another site "felt like a Google Pixel". What makes the
difference:

| Material habit | Here instead |
| --- | --- |
| One colour washed over the whole page | Neutral system greys; colour only from posters and one accent |
| Pill-shaped text fields | Rounded rectangles; round ends are for buttons and tabs |
| Every block on a tinted card | White groups on a grey page, or no container at all |
| A big coloured "add" button floating alone | A plain toolbar button, or a control beside the tab bar |
| Coloured pill behind the current tab or sidebar row | Neutral grey behind it, accent on the icon |
| Rows of filled, tinted buttons | One prominent button per screen, the rest grey or plain words |

## Touch and pointer

- Tap area **44 × 44 pt** on touch screens; 28 × 28 is Apple's floor. In CSS a point is a pixel. Grow
  the padding, not the icon. With a mouse, controls may be shorter (28–36 px).
- Every custom button needs a visible pressed state.
- Never make a gesture the only way. Swipe on a library row and drag to reorder are shortcuts beside
  a button or menu.
- Leave the screen's left edge alone: a swipe there means Back.

## Type

| Style | iPhone size / line | Mac size / line |
| --- | --- | --- |
| Large title | 34 / 41 | 26 / 32 |
| Title 2 | 22 / 28 | 17 / 22 |
| Headline, Body | 17 / 22 | 13 / 16 |
| Subheadline | 15 / 20 | 11 / 14 |
| Footnote | 13 / 18 | 10 / 13 |
| Caption 2 | 11 / 13 | 10 / 13 |

- The Mac column is for native apps seen up close; on the web keep body text at 14–15 px and nothing
  under **11 px**. Avoid thin weights.
- Text grows to 200% without cutting words or hiding controls. Use `rem`. Never block zoom.
- `-apple-system` gives San Francisco on Apple devices. Don't embed or upload Apple's fonts, and don't
  copy SF Symbols: their licence is for apps on Apple's platforms. Draw our own in `icons.tsx`.

## Navigation

- **Tab bar**: for places, never actions. One-word labels, five at most, filled icons for the current
  one, visible everywhere except under a sheet. Search may sit apart at the trailing end. A badge is
  red and only for something that needs attention.
- **Sidebar**: two levels at most, short group names, icons in the accent colour, and nothing critical
  at the very bottom.
- Every deeper page has a way back in the top left, and Back keeps the scroll position and filters.
  An installed app has no browser Back button.
- A large title that shrinks into the top bar on scroll keeps people oriented. Don't title a page with
  the app's name.

## Controls

- **Buttons**: capsules or circles by default. One prominent (accent-filled) button per view. Mark the
  preferred choice by style, not size. A destructive action is never the prominent one. Title-style
  capitals.
- **Text fields**: sized to what goes in them, a clear button at the end, the right keyboard
  (`inputMode`). A search field filters as you type and sits above the list it searches.
- **Segmented control**: up to five equal segments on a phone, nouns, words or icons but not both.
- **Lists**: grouped, hairlines between rows, a chevron only when the row opens something.

## Sheets

For one short task tied to the page, one at a time. Cancel top left, Done top right, and never Done
alone; or a single Close. A bar at the top shows it can be dragged. Swipe down and tap outside also
close it, and unsaved changes ask first. On a computer the sheet is centred, not slid from the bottom.

## Layout, colour and materials

- Respect the notch and home bar with `env(safe-area-inset-*)`; `viewportFit: "cover"` is already set.
- Lay out by available width, never by device name. Check between 600 and 900 px too.
- One colour, one meaning. If `accent` means "tap this", don't use it on plain text.
- Contrast: 4.5:1 for anything read, 3:1 for large bold text and icons. Offer more under
  `prefers-contrast: more`.
- **Glass belongs to controls floating above content**: the tab bar, round toolbar buttons, menus.
  Never on cards, lists or posters, and never glass on glass. On the web it is `backdrop-filter` with
  a mostly solid background; go solid under `prefers-reduced-transparency: reduce` and where blur isn't
  supported. Text on it must read with a white and a black poster underneath.

## Motion

- Motion explains or responds. Keep it brief, and don't animate what people do constantly, such as +1
  episode.
- What slides up closes by sliding down. Under reduced motion use a fade.
- Don't rely on a timer to show something important; an Undo message must stay long enough to reach.

## Can't be done on the web

Say so instead of faking it: real Liquid Glass bending light, vibration in Safari, system context
menus, widgets and Live Activities. Sharing uses `navigator.share`, with a download as the fallback.

## Checking on Apple devices and Windows

1. Every control on a phone: 44 px tap area, with space around it.
2. No text under 11 px. Text at 200%: nothing cut off or overlapping.
3. Reduced motion, more contrast and dark mode each on.
4. The tab bar and top bar over the lightest and darkest posters.
5. Widths 320, 390, 430, 700, 834 and 1280, and a short landscape phone.
6. Back, scroll position, filters and typed text survive leaving and returning.
7. **Windows**: `-apple-system` doesn't exist there, so the next font in `--font-sans` is what people
   see. Check it with that font forced, look for wrapping and clipped descenders, and check that
   always-visible scrollbars don't shift or cover anything.
8. Screen reader order and names, by reading the markup if no device is to hand.

Playwright on Linux has neither San Francisco nor Segoe UI, and can't show Safari's bars, the keyboard
or the notch. Say so, and list "needs a real iPhone" and "needs a real Windows PC" with exact steps.
