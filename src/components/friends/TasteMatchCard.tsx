"use client";

import type { TasteMatch } from "@/lib/social";

export function TasteMatchCard({
  match,
  friendName,
}: {
  match: TasteMatch;
  friendName: string;
}) {
  if (match.sharedCount === 0) {
    return (
      <p className="type-secondary max-w-xl">
        Nothing in common with {friendName} yet — once you both have some of the
        same titles, your taste match shows up here.
      </p>
    );
  }

  return (
    <div className="list-group p-4 lg:flex lg:items-start lg:gap-8">
      <div className="flex items-center gap-4 lg:w-72 lg:shrink-0">
        <div className="shrink-0">
          <p className="type-stat text-ink">{match.score != null ? `${match.score}%` : "—"}</p>
          <p className="type-footnote">taste match</p>
        </div>
        <div className="type-secondary min-w-0">
          <p>
            <span className="font-semibold text-ink">{match.sharedCount}</span>{" "}
            {match.sharedCount === 1 ? "title" : "titles"} in common
            {match.coRated > 0 && (
              <>
                , <span className="font-semibold text-ink">{match.coRated}</span>{" "}
                rated by you both
              </>
            )}
            .
          </p>
          {match.score == null && (
            <p className="mt-1">
              Rate some shared titles to see how aligned your taste is.
            </p>
          )}
        </div>
      </div>

      {(match.agreements.length > 0 || match.clashes.length > 0) && (
        <div className="mt-4 grid gap-4 sm:auto-cols-fr sm:grid-flow-col sm:gap-8 lg:mt-0 lg:flex-1">
          {match.agreements.length > 0 && (
            <Scores
              heading="You agree on"
              rows={match.agreements.slice(0, 4).map((a) => ({
                title: a.title,
                scores: `${a.mine}★ / ${a.theirs}★`,
              }))}
            />
          )}
          {match.clashes.length > 0 && (
            <Scores
              heading="You clash on"
              rows={match.clashes.slice(0, 4).map((c) => ({
                title: c.title,
                scores: `you ${c.mine}★, ${friendName.split(" ")[0]} ${c.theirs}★`,
              }))}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Scores({ heading, rows }: { heading: string; rows: { title: string; scores: string }[] }) {
  return (
    <div className="min-w-0">
      <p className="type-footnote font-semibold">{heading}</p>
      <ul className="mt-1">
        {rows.map((r) => (
          <li
            key={r.title}
            className="flex items-baseline justify-between gap-3 border-line py-2 text-subhead [&+&]:border-t-[0.5px]"
          >
            <span className="min-w-0 flex-1 truncate text-ink">{r.title}</span>
            <span className="max-w-[60%] shrink-0 truncate text-footnote tabular-nums text-muted">{r.scores}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
