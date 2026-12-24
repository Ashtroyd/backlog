import { RELEASE_BATCH, validReleaseId } from "@/lib/releases";
import { fetchReleases } from "@/lib/server/release-sources";
import type { MediaType } from "@/lib/types";

/**
 * GET /api/releases?type=series&ids=1,2,3
 *
 * Upcoming (and this month's) release dates for a batch of titles. Public
 * catalogue data only, so responses are shared between users by the CDN.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const type = params.get("type") ?? "";
  const ids = [...new Set((params.get("ids") ?? "").split(",").filter(Boolean))];
  if (!Object.hasOwn(RELEASE_BATCH, type)) return Response.json({ error: "bad_request" }, { status: 400 });
  const media = type as MediaType;
  if (!ids.length || ids.length > RELEASE_BATCH[media] || !ids.every((id) => validReleaseId(media, id))) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const result = await fetchReleases(media, ids);
  return Response.json(result, {
    headers: { "Cache-Control": result.failed.length ? "no-store" : "public, s-maxage=3600, stale-while-revalidate=21600" },
  });
}
