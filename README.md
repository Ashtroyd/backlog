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
  Find it on Up Next or in Account. Months use UTC completion dates, not
  inferred playtime; editing the library may change a recap.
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
devices. `.env.local` needs the project's URL and anon key:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ…
```

### Database

The schema lives in [`supabase/migrations/`](supabase/migrations/) (21 files,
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

### Email: year in review (optional)

Email is off until these Vercel environment variables exist. The
[`20261219120000_email_prefs.sql`](supabase/migrations/20261219120000_email_prefs.sql)
migration adds per-user preferences and a send log.

1. Use a domain whose DNS you control (a subdomain like `mail.example.com` is
   best). Add it in [Resend](https://resend.com) and create the DNS records it
   lists (SPF, DKIM, and a DMARC record such as `v=DMARC1; p=none`).
2. Set in Vercel (Production):

```bash
RESEND_API_KEY=…                      # server only
MAIL_FROM="Backlog <hello@mail.example.com>"
SITE_URL=https://backlog-liart.vercel.app   # optional; this is the default
EMAIL_SIGNING_SECRET=…                # optional; signs unsubscribe links (falls back to CRON_SECRET)
SUPABASE_SERVICE_ROLE_KEY=…           # server only; reads users' emails and years
CRON_SECRET=…                         # any long random string; Vercel Cron sends it
```

3. Redeploy, then use **Account → Year in review email → Email me a preview**.
4. Recommended: in Supabase → Authentication → SMTP Settings, use Resend's
   SMTP (`smtp.resend.com`, port 465, user `resend`, the API key as password)
   so sign-in emails stop hitting Supabase's 2-an-hour limit.

`/api/cron/email` runs daily at 09:00 UTC. From 1 to 7 January it sends each
user with at least 10 things logged a recap of the year before, once
(guarded by `email_sends`), at most 80 a day to stay inside Resend's free
100/day. Every email has a one-click unsubscribe link and header.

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
- **Import preview** can skip playtests, known utilities and possible same-title duplicates. Steam imports default to Backlog and preserve playtime; choose Playing explicitly when appropriate.
- **Editing** preserves drafts after failed saves, warns before discarding changes, and groups secondary actions under More actions. Recent reviews have room for an excerpt.

This needs `supabase/migrations/20260910084835_add_on_hold_status.sql`, which only adds the new enum value and does not modify existing library entries.

### Isolated verification

`node --experimental-strip-types --test tests/import-cleanup.unit.mjs` checks import classification and duplicate title matching (Node 22+).

For browser checks without touching live accounts, follow the commands in `tests/support/review-server.mjs`. The fixture backend supports a one-shot simulated save failure at `POST /__review/fail-next` and recorded writes at `GET /__review/state` on port 3101. This is a local test server, not an alternative production backend.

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
Library JSON backups currently cover library items, **not dated watch logs**;
replacing the library from a backup also removes its associated watch logs.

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
