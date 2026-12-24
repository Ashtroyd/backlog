---
name: securing-and-hosting
description: Privacy review, secret handling, deployment checks and live troubleshooting for Backlog on Vercel and Supabase. Use when a change touches sign-in, policies, API routes, Steam linking, push alerts, the service worker, environment variables or CI, after a deploy, or when the live site is slow or failing.
---

# Security and hosting

`backlog-live-check` is the read-only health check and `backlog-db-change` the migration steps. This covers
what to look for and how to respond.

## What matters here

A private tracker for friends: no payments, no admin panel. Rank findings by real harm:

1. Someone reads another person's private notes, diary, messages or hidden titles.
2. Someone changes or deletes another person's library.
3. A key leaks. The service-role key opens everything.
4. A real library is lost.
5. The site is down, or a source blocks it.

Generic hardening with no path to one of these is a note, not a finding.

**The repository is public.** Report a hole that is live now only to the lead, never in a commit, pull
request, comment or test name, until it's fixed.

## Reviewing a change

Ask of each new way in (table, function, API route, storage path):

- **Who can call it?** Anyone with an account has the public key and can call any table directly.
- **Whose data can it name?** Swap in another person's id. Where exactly is that refused?
- **What comes back?** Look at the raw reply for extra fields, not only at the screen.
- **What if the title is hidden or the friendship ends later?** Comments, notifications, Top Picks, shared
  titles and messages that carry a copy of the title.

| Area | Look for |
| --- | --- |
| Tables | RLS on, a policy per action, `with check` on updates, narrow grants |
| Functions | `security invoker` unless there's a reason; definer ones with an empty `search_path` and a caller check |
| `src/app/api/*` | Fixed upstream hosts, validated ids, timeouts, no upstream errors or keys in replies |
| Steam routes | The caller's own token is used; one person can't link or sync for another |
| `/api/cron/*` | `CRON_SECRET` checked before the service-role client is made |
| `public/sw.js` | Doesn't cache signed-in replies; sign-out clears the device copy |
| Storage | Uploads only to your own folder, type and size limits |
| Share pictures | Nothing hidden, no private notes |

Prove a serious finding on a throwaway local Postgres by acting as another person. Never on the live site.

## Secrets

- Only `NEXT_PUBLIC_*` values may reach the browser. After a build,
  `grep -rlE "service_role|sb_secret_|VAPID_PRIVATE" .next/static` must find nothing. The publishable key (`sb_publishable_…`)
  is meant to be public; don't bring back the legacy anon key.
- Keys live in Vercel, GitHub Actions secrets and `.env.local`. Changing one means changing every copy, then
  redeploying.
- Never print a key, even part of one. If one is exposed, replace it first and tidy up second.

## Hosting

- Pushing to `main` deploys. CI runs against a temporary Supabase that it starts itself, never the live
  project. Keep live URLs and keys out of `ci.yml`.
- `migrations.yml` applies new migrations to the live database on merge once its secrets are set. Treat any
  file in `supabase/migrations/` as a live change.
- Database change order: add the new thing, deploy code that uses it, remove the old thing later.
- The daily job is `/api/cron/episode-alerts` at 17:00 UTC.

**After a deploy**: is it ready and the expected commit; does the sign-in page open; does `/api/health` say
ok; any new runtime errors. **If it's broken**: recommend rolling back first and finding the cause second.
Rolling back code doesn't undo a migration, and installed apps may hold the old service worker for a while.

You recommend; the lead acts. Don't change live settings, keys, policies or deployments.

## Report

Per finding: severity (**high**, **medium**, **low**), who could do what to whom, `file:line`, proof, and the
smallest fix. Then what you checked and found sound, and "ship" or "fix first". The owner has asked not to
hear about leaked-password protection.
