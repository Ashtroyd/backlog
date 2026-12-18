import { NextResponse, type NextRequest } from "next/server";
import {
  ANILIST_QUERY,
  mapAniListEntry,
  type AniListEntry,
} from "@/lib/anilist";

/**
 * GET /api/import/anilist?username=<AniList username>
 *
 * AniList's GraphQL API is public and keyless for public lists; one query
 * returns the whole anime list grouped by status.
 */

const API = process.env.ANILIST_API ?? "https://graphql.anilist.co";
const MAX_ENTRIES = 5000;

export async function GET(request: NextRequest) {
  const username = request.nextUrl.searchParams.get("username")?.trim() ?? "";
  if (!username || username.length > 40)
    return NextResponse.json({ error: "missing_username" }, { status: 400 });

  try {
    const res = await fetch(API, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: ANILIST_QUERY, variables: { name: username } }),
    });
    if (res.status === 429)
      return NextResponse.json(
        { error: "rate_limited", message: "AniList is busy right now — try again in a minute." },
        { status: 429 },
      );
    const body = (await res.json().catch(() => null)) as {
      data?: { MediaListCollection?: { lists?: { entries?: AniListEntry[] }[] } | null };
    } | null;
    const lists = body?.data?.MediaListCollection?.lists;
    if (!res.ok || !lists)
      return NextResponse.json(
        {
          error: "not_found",
          message: "Couldn't find that AniList user, or their list isn't public.",
        },
        { status: 404 },
      );

    const seen = new Set<number>();
    const results = lists
      .flatMap((l) => l.entries ?? [])
      .filter((e) => e?.media?.id != null && !seen.has(e.media.id) && seen.add(e.media.id))
      .slice(0, MAX_ENTRIES)
      .map(mapAniListEntry);
    return NextResponse.json({ results });
  } catch (err) {
    console.error("anilist import failed", err);
    return NextResponse.json({ error: "import_failed" }, { status: 502 });
  }
}
