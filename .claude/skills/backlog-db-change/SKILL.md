---
name: backlog-db-change
description: How to change Backlog's database (tables, columns, RLS policies, functions, triggers): writing the migration file, testing it on a throwaway local Postgres, applying it to the live Supabase project and keeping repo and database in sync. Use for any DDL or RLS change in Backlog.
---

# Changing Backlog's database

Live project ref: `ttapmtrzzodzojunivcc`. Use the Supabase MCP tools
(`mcp__Supabase__*`; load them with ToolSearch). The database holds the
owner's and friends' real libraries.

## Steps

1. **Inspect the live catalog first** (`list_tables`, or `execute_sql` on
   `information_schema.columns`, `pg_policies`, `pg_indexes`). Trust it over
   old migration files.
2. **Write** `supabase/migrations/<YYYYMMDDHHMMSS>_<snake_name>.sql` (UTC
   timestamp). Additive and idempotent where practical (`if not exists`,
   `drop policy if exists`). Never edit a migration that's already applied.
3. **Every new table**: `enable row level security`, explicit policies using
   `(select auth.uid())` (not bare `auth.uid()`), an index on `user_id` and on
   every foreign key, and `check` constraints for enums/limits.
4. **Test locally** with a rollback-only script like `tests/goals.sql`
   (synthetic users, `set local role authenticated`, `request.jwt.claim.sub`,
   `raise exception` on any leak). Run it on a throwaway Postgres 16:
   binaries in `/usr/lib/postgresql/16/bin`; `initdb` into a temp dir owned
   by `postgres`, `pg_ctl -o '-p 5499 -k /tmp' start`, stub the `anon` and
   `authenticated` roles, `auth.users` and `auth.uid()` (reading
   `request.jwt.claim.sub`), apply the migration, run the test, then stop the
   server and delete the directory.
5. **Apply** after the owner approves: `mcp__Supabase__apply_migration`
   (name without the timestamp). The live version gets a new timestamp; set
   it back to the file's with
   `update supabase_migrations.schema_migrations set version='<file ts>' where name='<name>'`,
   then check `list_migrations`.
   (The GitHub "Database migrations" workflow would do this on merge, but it
   needs `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and
   `SUPABASE_PROJECT_ID` secrets, which aren't set yet.)
6. **Check advisors** (`get_advisors` performance + security). Mention new
   findings; security warnings aren't a blocker for this friends-only app.
7. Update `src/lib/types.ts` and the README's migration count/notes.

## Don'ts

- No `drop`, `delete`, `truncate` or data rewrites on live without the
  owner's explicit go-ahead.
- Don't apply to live before the owner says to ship.
- Never print or commit keys; the service-role key lives only in Vercel env.
