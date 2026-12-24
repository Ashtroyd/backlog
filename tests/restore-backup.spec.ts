import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, PASSWORD, SKIP_REASON, hasAccounts, logIn, resetAccount } from "./support/accounts";

/**
 * Restoring a backup against a real (temporary, local) database: it either
 * finishes or changes nothing. tests/restore-backup.sql covers who may do it.
 */
test.skip(!hasAccounts, SKIP_REASON);

const RPC = "**/rest/v1/rpc/restore_backup*";
const KEPT = "aaaaaaaa-0000-4000-8000-000000000001";
const LEAVING = "aaaaaaaa-0000-4000-8000-000000000002";

async function seed() {
  const id = await resetAccount(ACCOUNTS.a);
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ok = ({ error }: { error: { message: string } | null }) => expect(error).toBeNull();
  ok(await sb.auth.signInWithPassword({ email: ACCOUNTS.a.email, password: PASSWORD }));
  ok(await sb.from("items").insert([
    { id: KEPT, user_id: id, media_type: "series", external_id: "restore:1", title: "Old name", progress: 1, status: "in_progress" },
    { id: LEAVING, user_id: id, media_type: "game", external_id: "restore:2", title: "Leaving", progress: null, status: "backlog" },
  ]));
  ok(await sb.from("item_notes").insert([
    { item_id: KEPT, user_id: id, notes: "Mine." },
    { item_id: LEAVING, user_id: id, notes: "Goes too." },
  ]));
  /** Everything a restore could have touched, in a comparable form. */
  const library = async () => {
    const [items, notes, sessions, diary] = await Promise.all([
      sb.from("items").select("title,external_id,is_favorite").eq("user_id", id).order("title"),
      sb.from("item_notes").select("notes").eq("user_id", id).order("notes"),
      sb.from("episode_watch_sessions").select("watched_on").eq("user_id", id),
      sb.from("diary_entries").select("logged_on").eq("user_id", id),
    ]);
    [items, notes, sessions, diary].forEach(ok);
    return { items: items.data, notes: notes.data, sessions: sessions.data, diary: diary.data };
  };
  return { library };
}

const file = JSON.stringify({
  format: "backlog-backup",
  version: 2,
  exported_at: "2026-12-01T00:00:00Z",
  items: [
    { id: KEPT, media_type: "series", external_id: "restore:1", title: "New name", progress: 1, status: "in_progress", notes: "From the file." },
    { id: "bbbbbbbb-0000-4000-8000-000000000001", media_type: "movie", external_id: "restore:3", title: "Added", status: "completed", is_favorite: true },
  ],
  watch_sessions: [{
    id: "cccccccc-0000-4000-8000-000000000001", item_id: KEPT, watched_on: "2026-11-01",
    episodes: [{ ordinal: 1, season: 1, number: 1, title: null }], is_rewatch: false,
    progress_before: 0, progress_after: 1, status_before: "backlog", started_at_before: null, created_at: "2026-11-01T10:00:00Z",
  }],
  diary_entries: [{
    id: "dddddddd-0000-4000-8000-000000000001", item_id: "bbbbbbbb-0000-4000-8000-000000000001",
    logged_on: "2026-11-02", finished: true, created_at: "2026-11-02T10:00:00Z",
  }],
});

const AFTER = {
  items: [
    { title: "Added", external_id: "restore:3", is_favorite: true },
    { title: "New name", external_id: "restore:1", is_favorite: false },
  ],
  notes: [{ notes: "Mine.\n\nFrom the file." }],
  sessions: [{ watched_on: "2026-11-01" }],
  diary: [{ logged_on: "2026-11-02" }],
};

async function startRestore(page: Page) {
  const input = page.locator("input[type=file][accept*=json]");
  if (!(await input.count())) await page.getByRole("button", { name: /account/i }).first().click();
  await input.setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(file) });
  await page.getByRole("button", { name: "Import", exact: true }).click();
}

test("a restore finishes completely, and a refused one changes nothing", async ({ page }) => {
  const { library } = await seed();
  const before = await library();
  await logIn(page, ACCOUNTS.a);

  // A blank note is refused by the database near the end, after titles, history and diary are written.
  await page.route(RPC, (route) => {
    const body = route.request().postDataJSON();
    body.p_plan.notes.push({ item_id: KEPT, notes: " " });
    return route.continue({ postData: JSON.stringify(body) });
  });
  await startRestore(page);
  await expect(page.getByText("Restore failed and nothing was changed.")).toBeVisible();
  expect(await library()).toEqual(before);
  await page.unroute(RPC);

  const reloaded = page.waitForEvent("load");
  await startRestore(page);
  await reloaded;
  expect(await library()).toEqual(AFTER);
});

test("a lost answer is reported honestly, and restoring again is safe", async ({ page }) => {
  const { library } = await seed();
  const before = await library();
  await logIn(page, ACCOUNTS.a);
  const unsure = page.getByText("It either finished completely or changed nothing.");

  // The request never arrives.
  await page.route(RPC, (route) => route.abort());
  await startRestore(page);
  await expect(unsure).toBeVisible();
  expect(await library()).toEqual(before);
  await page.unroute(RPC);
  await page.reload();

  // It arrives and is saved, but the answer is lost.
  await page.route(RPC, async (route) => {
    expect((await route.fetch()).ok()).toBe(true);
    await route.abort();
  });
  await startRestore(page);
  await expect(unsure).toBeVisible();
  expect(await library()).toEqual(AFTER);
  await page.unroute(RPC);

  const reloaded = page.waitForEvent("load");
  await startRestore(page);
  await reloaded;
  expect(await library(), "nothing is doubled").toEqual(AFTER);
});

test("closing the tab part way leaves the old library or the new one, never a mix", async ({ page }) => {
  const { library } = await seed();
  const before = await library();
  await logIn(page, ACCOUNTS.a);
  const sent = page.waitForRequest(RPC);
  await startRestore(page);
  await sent;
  await page.close();
  // Give a request that did get through time to finish.
  await new Promise((done) => setTimeout(done, 2_000));
  expect([before, AFTER]).toContainEqual(await library());
});
