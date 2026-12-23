---
name: previewing-full-pages
description: Runs the whole signed-in Backlog against a stand-in server with an invented library, friends and posters, then screenshots every screen. Use to see how real screens look with data, to compare before and after a redesign, or to check a screen at phone width.
---

# Previewing full pages

`previewing-ui` renders single components on a scratch page. This runs the real app, signed in, with a full
library. Nothing here touches the live project, and every title and person is invented.

## 1. Start it

```bash
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3101 NEXT_PUBLIC_SUPABASE_ANON_KEY=review-only
npm run -s build
REVIEW_SAMPLE=1 node tests/support/review-server.mjs   # in the background
npx next start -p 3100                                 # in the background
```

The exports matter most on a computer with a `.env.local`: that file holds the live keys, and anything not set
here is read from it, during the build too. While editing, `npx next dev -p 3100` works in place of the build, but
then open it as `localhost`: Next blocks its dev connection from `127.0.0.1` and the page never comes alive.

Open http://localhost:3102 (not 3100: 3102 also answers for posters, episodes, trending and release dates).
Sign in as `reviewer@example.test` / `review-only`.

## 2. Look

```bash
node .claude/skills/previewing-full-pages/scripts/pages.mjs --dark --routes /,/games,/year
```

Screenshots land in `.ui-preview/` (ignored by git). It lists screens with content cut off at the right edge or
console errors. Leave out `--routes` for every screen. Then **open the pictures**: most design faults are not
something a script reports.

- `item:games:the-ninth-lantern` opens a title: finished and reviewed. `saltmarsh` is in progress,
  `a-very-long-goodbye` has a very long name, `no-art-yet` has no poster, `item:series:the-weather-room` has
  episodes waiting.
- `--fold` captures only the first screen; `--scale 2` for pictures someone will see; `--widths 320,700`.
- "Before" pictures: check out the old commit in a `git worktree`, build it there and use `--out`.

## 3. Change the data

The library is in `scripts/sample.mjs`, posters in `scripts/posters.mjs`. Saves really change it until the
review server restarts. `http://127.0.0.1:3101/__review/state` shows what was saved, and
`POST /__review/fail-next` makes the next save fail.

It's a stand-in, not a database: no row level security, no realtime, and filters it doesn't know are ignored.
Without `REVIEW_SAMPLE` it serves the small library the browser tests rely on; don't change that one.

## 4. Stop

Stop the two processes you started, by their own process ids.
