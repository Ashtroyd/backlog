# Backlog

**Live at [backlog-liart.vercel.app](https://backlog-liart.vercel.app)** —
pushes to `main` deploy automatically.

A clean, Claude-styled tracker for everything you want to play and watch —
**Games, Movies, Series and Anime**, each with its own section. Search a title
and it lands in your backlog with cover art, year, genres and details filled in
automatically. Move it through *Backlog → Playing/Watching → On hold / Completed* (or
*Dropped*), and once it's done, rate it out of five stars and write a review.

Built with **Next.js 16, Tailwind CSS 4, Motion**, and **Supabase** (Postgres,
Auth) for cross-device sync. Deploys to Vercel.

## Features

- **Four sections** — Games, Movies, Series, Anime — each with its own
  library, search, and status pipeline (Backlog → Playing/Watching →
  On hold/Completed/Dropped).
- **Search & autofill** — free, keyless sources (below) fill in cover art,
  year, genre, platform, and score automatically.
- **Reviews** — a five-star rating plus a written review once something's
  Completed, shareable as a card.
- **Friends** — add friends and see what they're playing/watching/completed.
- **Shared Backlog** — a jointly-tracked list for titles you and a friend are
  working through together.
- **Messages** — direct messages between friends.
- **Notifications** — a bell for friend requests and shared-backlog activity.
- **Top Picks** — a monthly, manually-curated highlight reel per section.
- **Monthly recap** — recorded completions, current favourites and scores,
  with a downloadable PNG card that excludes private titles and notes.
  Find it on Up Next or in Account. Months use UTC completion dates; editing
  the library may change a recap.
- **Time played in recaps** — the monthly recap and Year in Backlog list your
  most played games from diary sessions, including those synced from Steam.
  Steam shares only all-time hours and a last-played date, so play from before
  it was linked is listed separately with all-time hours and never added to a
  month's total.
- **Trending** — what's currently popular per section, from the same free
  sources used for search.
- **Command palette** — `Cmd`/`Ctrl`+`K` to jump anywhere or add a title fast.
- **Import/export** — back up your whole library to JSON, or restore one.
- **Help me choose** — get explained picks from your own backlog on Up Next, filtered by media type, mood and session length. Pinned titles and genres you have enjoyed come first; paused titles are optional. Time guidance is not a verified runtime.
- **Installable PWA** — add it to your home screen on desktop or mobile.

## Setup

```bash
npm install
npm run dev
```

Your library lives in Supabase (email/password account) and syncs across
devices. `.env.local` needs the project's URL and publishable key:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_…
```

### Database

The schema lives in [`supabase/migrations/`](supabase/migrations/) (29 files,
applied in filename order). On a fresh Supabase project, apply all of them with
the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started):

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

(Without the CLI, run every file in order in the SQL Editor.)

After that, migrations deploy automatically: the **Database migrations**
workflow (`.github/workflows/migrations.yml`) dry-runs new migrations on pull
requests and applies them on every push to `main`. It needs three repo secrets:
`SUPABASE_ACCESS_TOKEN` (a personal access token), `SUPABASE_DB_PASSWORD` and
`SUPABASE_PROJECT_ID` (the project ref). Add new migrations with
`npx supabase migration new <name>` and never edit an applied one; make schema
changes through migration files, not the dashboard, or `db push` will fall out
of sync.

Private notes live in their own owner-only table, `item_notes`. The old
`items.notes` column stays, always empty, because installed copies of the app
still send it; a trigger moves whatever arrives. `tests/item-notes.sql` checks
this against an isolated database.

Search needs no keys at all — it's powered by free, keyless sources, proxied
through the app's own `/api/search`:

- **Games** — Steam store search combined with IMDb's video-game catalogue, so
  PC indies *and* console exclusives (Ghost of Yōtei, Zelda) both turn up.
  Titles sold on Steam keep their Steam appid and gain genres, platforms and a
  Metacritic score when added.
- **Movies** — IMDb's search suggestions (posters, year, top cast)
- **Series** — [TVMaze](https://www.tvmaze.com)
- **Anime** — MyAnimeList via [Jikan](https://jikan.moe)

The archive menu in the top-right can still **export a JSON backup** of your
library or **import** one. Anything saved during the app's earlier
localStorage era is uploaded to your account automatically on first login.

### Background episode alerts (optional)

The tables come from the push-subscription migration and
[`20261207120000_episode_push_alerts.sql`](supabase/migrations/20261207120000_episode_push_alerts.sql),
which are applied with the other migrations. Then set these Vercel environment variables (`npx web-push generate-vapid-keys`
makes the key pair):

```bash
NEXT_PUBLIC_VAPID_PUBLIC_KEY=…   # public half, shipped to browsers
VAPID_PRIVATE_KEY=…              # server only
VAPID_SUBJECT=mailto:you@example.com
SUPABASE_SERVICE_ROLE_KEY=…      # server only; the job reads every subscriber's Watching list
CRON_SECRET=…                    # any long random string; Vercel Cron sends it
```

`vercel.json` runs `/api/cron/episode-alerts` daily at 17:00 UTC (Hobby plans
allow one run a day). Without these variables the toggle keeps checking only
while the app is open.

## Deploying to Vercel

Push the repo to GitHub and import it in Vercel, setting
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as environment
variables. Log in on any device and your library is there.

## Scripts

```bash
npm run dev     # dev server on :3000
npm run build   # production build
npm run lint    # eslint
```

## Library improvements

- **On hold** pauses a game or show without clearing progress; paused titles leave Continue. MyAnimeList imports preserve this status.
- **Continue** shows episodes or hours played, with a quick +1 episode button. The editor also accepts typed episode counts.
- **Library organisation** includes grid/list views, bulk status changes, live-service and cleanup filters. Search, filters, sort and view are stored in the URL.
- **Games you play on Steam move to the top.** With Steam linked, the Games library sorts by "Recently played or added" using Steam's last-played dates; "Recently added" is still in the view menu. Continue on Up Next reorders as soon as a sync finishes.
- **Import preview** can skip playtests, known utilities and possible same-title duplicates. Steam imports default to Backlog and preserve playtime; choose Playing explicitly when appropriate.
- **Editing** preserves drafts after failed saves, warns before discarding changes, and groups secondary actions under More actions. Recent reviews have room for an excerpt.

This needs `supabase/migrations/20260910084835_add_on_hold_status.sql`, which only adds the new enum value and does not modify existing library entries.

### Isolated verification

`node --experimental-strip-types --test tests/import-cleanup.unit.mjs` checks import classification and duplicate title matching (Node 22+).

For browser checks without touching live accounts, follow the commands in `tests/support/review-server.mjs`. The fixture backend supports a one-shot simulated save failure at `POST /__review/fail-next` and recorded writes at `GET /__review/state` on port 3101. This is a local test server, not an alternative production backend.

### Release calendar

**Calendar** (`/calendar`) lists what's coming from your library, day by day or
as a month: new episodes, season premieres and finales, and films and games
still on your backlog that aren't out yet. Titles with only a rough date ("Q3
2027") sit in their own list. Episode times are shown in your time zone, and
the last copy works offline.

Dates come from TVMaze (series), AniList with a Kitsu fallback (anime), Steam
(PC games) and Wikidata (films and console games), through `/api/releases`. It
needs no API keys and no database changes.

### Episode tracking and Watched tonight

Up Next now has **Watched tonight**: choose a series or anime, enter how many
new episodes you watched, and choose the watch date. Series show TVMaze season
and episode numbers (regular episodes, excluding specials). Anime and titles
without season metadata keep their overall episode numbering. Batches can cross
season boundaries. Rewatches get their own dated logs without advancing your
place, and Undo removes the most recent log while restoring its previous count.

The title editor includes the same logger and a private watch history. Existing
progress remains undated; editing **Total watched** corrects your place without
inventing or deleting watch dates. Continue's **+1** also records a dated watch.
Logging new episodes starts or resumes watching without automatically marking
an ongoing show completed. History remains private even for a shared title.
JSON backups include private notes, dated watch logs, diary entries, episode
ratings and top picks. Restoring one updates the titles you already have in
place, so they keep everything tied to them: watch history, diary entries,
episode and season ratings, top picks, friends' comments, notifications and
episode alerts. Anything in the file that your account lacks is added (on an
empty account the file rebuilds all of it), and where both have a rating or a
top-picks slot, yours wins. Notes never lose text: yours stays, and a
different note from the file is added after it. A title that's hidden stays
hidden, and a column an older file lacks keeps its current value. Titles that aren't in the file are deleted, with
their notes, history, diary entries, ratings, top picks and comments. The
database makes all of these changes in one step
(`20261224210000_restore_backup.sql`, which must be applied before the app that
uses it), so a restore either finishes or changes nothing, even if the tab closes
or the connection drops part way. Older backups (a plain list of
items, or a file without diary, ratings or picks) still import and leave those
untouched.

This needs `supabase/migrations/20261021090539_episode_watches.sql`, which adds an owner-only
history table and two invoker functions for atomic logging and undo; it does not
rewrite existing progress. No additional API keys are needed.

Verification:

```bash
node --test tests/watch-history.unit.mjs tests/episode-data.unit.mjs tests/episode-sources.unit.mjs
npx playwright test -c tests/support/watch-history.config.ts
```

The dedicated browser configuration starts isolated fixture servers with synthetic
accounts; it does not connect to live accounts. The SQL checks in
`tests/episode-watches.sql` verify atomic writes, retry handling, stale progress,
rewatches, undo, and owner isolation. To run them without a live database, install
`@electric-sql/pglite` in a temporary directory, set `PGLITE_TEST_MODULE` to its
`dist/index.js`, and run `node tests/support/check-watch-db.mjs`.
