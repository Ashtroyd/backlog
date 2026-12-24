---
name: building-backlog-backend
description: Back-end engineering for Backlog - Postgres schema, row level security, history functions, API routes, Steam sync, imports, release dates and episode alerts. Use when adding stored data, changing who can read it, writing an API route, or tracking down a database or source bug.
---

# Building Backlog's back end

`backlog-db-change` has the migration steps and `backlog-feature` the file layout. This covers design
decisions and the traps here.

## You never touch the live project

Write the migration and prove it on a throwaway local Postgres. The lead applies it, after the owner
agrees. If you need a fact from the live database, give the lead the exact read-only query.

## Security lives in the database

The browser talks to Supabase directly with the public key, so **a check only in TypeScript isn't
security**. Row level security is the whole wall.

- Private to the owner: private notes (`item_notes`; `items.notes` is always null), diary, episode sessions and ratings, goals, Steam links and playtime, push
  subscriptions. Policies use `(select auth.uid()) = user_id`.
- Friends may see: `items` that aren't `is_private`, through `private.are_friends`. Policies work on
  rows, not columns, so **new owner-only facts about a title go in their own table**, not in a new column
  on `items`.
- Both people: `messages`, `shared_items`, `friendships`. Comments follow `can_see_item`.
- One policy per action, `to authenticated`; updates need both `using` and `with check`.
- `security definer` functions: `set search_path = ''`, full names, check `auth.uid()` inside, and revoke
  execute from `public` and `anon`. Prefer `security invoker`, as the logging functions do.
- The service-role key is only for `/api/cron/*`, after `CRON_SECRET` is checked.

## History must agree with progress

- `log_episode_watch`, `undo_episode_watch` and `log_diary_entry` write the history row and the title
  together, and take a request id so a retry can't count twice. Add new logging the same way.
- `p_expected_progress` refuses a write made from a stale screen. Keep that check.
- Existing progress has no dates. Never invent them.
- `completed_at` drives goals, recaps and Your Year, all in UTC. Setting or clearing it is not cosmetic.

## Queries

- The API returns at most 1,000 rows: page with a stable order, as `loadGoalYear` does.
- A policy that blocks an update gives no error and zero rows; use `.select()` when it matters.
- Index every foreign key and the columns a policy filters on.

## Sources

| For | From |
| --- | --- |
| Games | Steam store and IMDb search; Steam Web API for owned games and hours |
| Films | IMDb suggestions; TMDB only to pick trending titles |
| Series | TVMaze |
| Anime | Jikan (MyAnimeList), AniList and Kitsu as fallbacks |
| Release dates | TVMaze, AniList, Kitsu, Steam, Wikidata |

- Most need no key, so be polite: Jikan's budget is small and `use-episodes.ts` queues on purpose.
- `external_id` means a different thing per source (`tt…`, a Steam appid, `kitsu:…`). Match by id and type;
  fall back to a normalised title (`game-title.ts`) only for games.
- Every call has a timeout, and the screen works without the answer. Unknown is `null`, never a guess.
- Steam shares only all-time hours and a last-played date. Never present those as "this month".

## Testing

- Pure rules go in `src/lib/<thing>.ts` with `tests/<thing>.unit.mjs`.
- Policies and functions get a rollback-only `tests/<thing>.sql`. Try the owner, a friend, a pending
  friend, a stranger and signed out, reading **and** writing. The "must be refused" cases matter most.
- For a bug: reproduce it first, then fix it, then show the same steps passing.

## Before handing over

Files changed; the migration in plain words (what changes, whether it can be undone, whether the old code
still works while it's applied); test output; and types the front end needs.
