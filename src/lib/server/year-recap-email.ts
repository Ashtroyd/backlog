import type { YearStory } from "../year-story";

// Self-contained (type imports only) so unit tests can load it directly.

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const TYPE_WORDS: Record<string, [string, string]> = {
  game: ["game", "games"], movie: ["film", "films"], series: ["series", "series"], anime: ["anime", "anime"],
};

/** The headline numbers, in the order they're shown. Zeroes are left out. */
export function recapStats(story: YearStory): string[] {
  const hours = story.hoursLogged ?? (story.hoursOnFinishedGames > 0 ? story.hoursOnFinishedGames : null);
  return [
    story.finished.length ? `${plural(story.finished.length, "thing")} finished` : null,
    hours ? `${plural(Math.round(hours), "hour")} played` : null,
    story.episodesWatched ? plural(story.episodesWatched, "episode") : null,
    story.activeDays ? `${plural(story.activeDays, "active day")}` : null,
  ].filter((s): s is string => !!s);
}

export function recapTypes(story: YearStory): string {
  return Object.entries(story.byType)
    .filter(([, n]) => n > 0)
    .map(([type, n]) => `${n.toLocaleString("en-GB")} ${TYPE_WORDS[type]?.[n === 1 ? 0 : 1] ?? type}`)
    .join(" · ");
}

export function yearRecapEmail(input: { story: YearStory; name: string | null; yearUrl: string; unsubscribeUrl: string; preview?: boolean }) {
  const { story, yearUrl, unsubscribeUrl } = input;
  const subject = `${input.preview ? "[Preview] " : ""}Your ${story.year} in Backlog`;
  const hello = input.name ? `Hi ${input.name.split(/\s+/)[0]},` : "Hi,";
  const stats = recapStats(story);
  const types = recapTypes(story);
  const top = story.topRated.slice(0, 3);
  const genres = story.topGenres.map((g) => g.genre);

  // Blocks separated by one blank line; empty blocks dropped.
  const text = [
    `${hello} here's your ${story.year} in Backlog.`,
    stats.map((s) => `• ${s}`).join("\n"),
    types,
    top.length ? `Highest rated:\n${top.map((i) => `• ${i.title} — ${i.rating}/5`).join("\n")}` : "",
    genres.length ? `Top genres: ${genres.join(", ")}` : "",
    `See the whole year: ${yearUrl}`,
    `—\nYou're getting this once a year because you have a Backlog account. Stop year-in-review emails: ${unsubscribeUrl}`,
  ].filter(Boolean).join("\n\n");

  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const statCells = stats.map((s) => {
    const [num, ...rest] = s.split(" ");
    return `<td style="padding:12px 8px;text-align:center;vertical-align:top"><div style="font-size:26px;font-weight:700;color:#1d1d1f">${esc(num)}</div><div style="font-size:13px;color:#6e6e73">${esc(rest.join(" "))}</div></td>`;
  }).join("");
  const topRows = top.map((i) => `<tr><td style="padding:6px 0;font-size:15px;color:#1d1d1f">${esc(i.title)}</td><td style="padding:6px 0;font-size:15px;color:#6e6e73;text-align:right;white-space:nowrap">${i.rating}/5</td></tr>`).join("");

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f2f2f7;font-family:${font}">
<div style="display:none;max-height:0;overflow:hidden">${esc(stats.join(" · "))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px">
<tr><td style="padding:32px 28px 8px">
<p style="margin:0 0 4px;font-size:13px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#c94a17">Year in Backlog</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.2;color:#1d1d1f">Your ${story.year}</h1>
<p style="margin:0;font-size:16px;line-height:1.5;color:#3a3a3c">${esc(hello)} here's what your year looked like.</p>
</td></tr>
${statCells ? `<tr><td style="padding:12px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f7;border-radius:12px"><tr>${statCells}</tr></table></td></tr>` : ""}
${types ? `<tr><td style="padding:4px 28px 0;font-size:15px;color:#3a3a3c">${esc(types)}</td></tr>` : ""}
${topRows ? `<tr><td style="padding:20px 28px 0"><p style="margin:0 0 4px;font-size:13px;font-weight:600;color:#6e6e73">Highest rated</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${topRows}</table></td></tr>` : ""}
${genres.length ? `<tr><td style="padding:16px 28px 0;font-size:15px;color:#3a3a3c"><span style="color:#6e6e73">Top genres:</span> ${esc(genres.join(", "))}</td></tr>` : ""}
<tr><td style="padding:28px 28px 32px"><a href="${esc(yearUrl)}" style="display:inline-block;background:#c94a17;color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 24px;border-radius:999px">See your whole year</a></td></tr>
</table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#6e6e73">You're getting this once a year because you have a Backlog account. <a href="${esc(unsubscribeUrl)}" style="color:#6e6e73">Stop year-in-review emails</a>.</p>
</td></tr></table></body></html>`;

  return { subject, html, text };
}
