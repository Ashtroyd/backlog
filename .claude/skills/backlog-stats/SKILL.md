---
name: backlog-stats
description: How to define, calculate and present numbers in Backlog - goals and pace, hours played, episodes, averages, taste match, recaps, Your Year and charts - so they are honest with small samples and easy to understand. Use when adding or changing any total, percentage, ranking, statistic or chart.
---

# Numbers in Backlog

## The data

- `items.rating`: 0.5 to 5 in halves, one per person per title, often missing. Unrated isn't zero.
- `items.completed_at`: when it was finished. Imports can set hundreds on one day, or none.
- `items.hours_played`: all-time hours for a game, typed or synced. Not this year's.
- `items.progress`: episodes watched. Titles added before history existed have progress and no dates.
- `diary_entries` (minutes per day), `episode_watch_sessions` (episodes per day), `episode_ratings`.
- `steam_playtime`: all-time minutes and last played, nothing in between.
- `goals`: a target per year for all titles or one type.

Reuse before writing: `goals.ts`, `year-story.ts`, `monthly-recap.ts`, `playtime.ts`, `diary.ts`,
`up-next.ts`, `start-picker.ts`, `computeTasteMatch` in `social.ts`.

## Rules

1. **Say where hours came from.** Diary sessions and a finished game's total are different facts.
   `buildYearStory` returns `hoursFrom` for this. Never add Steam's all-time hours to a month.
2. **Months and years are UTC** in goals, recaps and Your Year, so all three agree. The calendar uses the
   viewer's own time zone, because it's about tonight.
3. **Small samples lie.** Set a minimum and show what's missing (Your Year unlocks at 10 things logged).
   Two shared ratings can't make a 97% taste match.
4. **Don't mix types silently.** One film and one 80-hour game are both "1 title". Split by type nearby.
5. **Unknown is a dash or nothing, never 0.** An ongoing show has no "percent watched".
6. **Private titles** count in your own numbers and never in anything shared (`shareSafe`).
7. **Ties** need a stated order. **Round once, at the end.**
8. An import isn't an achievement: check a formula against a library imported in one afternoon.

## Defining a new number

```
Question it answers, in the person's own words:
Formula, in plain words and then exactly:
Included / excluded: unrated, undated, private, live service, dropped
Minimum, and what shows below it:
Worked examples: full library, empty, one title, all imported on one day, only Steam
How it can mislead, and the caption that prevents it:
```

If you change a formula people already see, show old against new, and say who will notice.

## Building and showing it

- A pure function in `src/lib/<thing>.ts`: plain rows in, plain object out, `null` for "can't say". A
  `tests/<thing>.unit.mjs` with the worked examples plus empty, one, ties and the edge of the minimum.
- Give the number a sentence: "March was your busiest month, with 2 finishes" beats a second chart.
- Bars start at zero. One series needs no legend. Every chart has a table or text with the same facts.
- One accent for the highlighted bar, grey for the rest. Colour is never the only signal.
