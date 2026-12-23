---
name: planning-features
description: Turns an idea for Backlog into a one-page brief with scope, privacy rules and testable acceptance checks. Use when planning a feature, choosing between approaches, cutting scope or ordering a list of ideas.
---

# Planning features for Backlog

## Who it's for

The owner and a small group of friends, tracking games, films, series and anime. No strangers to convert
and no revenue. A feature earns its place by doing at least one of these:

1. Answers "what now?" faster: picking up where you left off, or choosing something from the pile.
2. Makes keeping the record nearly effortless: one tap, Steam sync, an import.
3. Makes what you finished worth looking back on, or worth talking about with a friend.

If it does none, say so and recommend not building it. Name the moment ("Sam has 40 minutes before bed and
wants the next episode"), not "users might want".

## Look before planning

- README "Features" and "Library improvements". Many ideas extend something: Up Next shelves, Help me
  choose, Calendar, Diary, recaps, goals, Steam sync, Shared, Top Picks.
- `src/app/(app)/` for the screen it would live on, `src/lib/types.ts` and `supabase/migrations/` for data.
- `git log --oneline -30` for what was tried recently.

Prefer adding to a screen people already open. A new tab needs a very strong case.

## Standing decisions

The owner made these. Don't reopen them, and don't plan around them:

- The native Apple look in `designing-backlog-pages`: neutral greys, one orange accent, colour from posters.
- Private notes, diary, watch history, episode ratings, goals and Steam hours are only ever the owner's.
- Hidden titles (`is_private`) win over every feature, recap and share picture.
- Progress from before history existed stays undated. No invented dates, runtimes or episode counts.
- Offline is read-only: nothing queues.
- Sources stay free, and keyless where possible.

## Questions every brief answers

- **Privacy**: who sees this? What about a hidden title, a pending friend, an ex-friend?
- **All four types**: does it make sense for a game with no end, a film with no episodes, an ongoing anime?
- **Empty and huge**: 0 titles, and 600 imported this afternoon.
- **Sources**: what shows when Steam or TVMaze doesn't answer?
- **Offline**, and **undo**: how do you take it back?
- **Database**: does it need a live change? The owner approves each one, so prefer a version that doesn't.

## The brief

One page.

```
# <Feature>
Problem: the moment this helps with, and what people do today.
Smallest version worth shipping: 3–6 bullets.
Not now: what was cut, and why.
How it goes: the steps, screen by screen.
Who sees what: a line per kind of viewer.
Edge cases: the awkward ones, each with a decision.
Acceptance checks: numbered, each one something a tester can watch happen.
Needs: new data, live database change (yes/no), roles required.
Open questions: only ones that change the goal, each with your recommendation.
```

- Bad check: "Logging works well."
- Good: "Tapping +1 on a series at episode 5 of 8 shows 6 at once, adds today to its watch history, and Undo
  restores both."
- Good: "A friend viewing your library doesn't see a hidden title, its count or its poster."

Include at least one check each for privacy, an empty state and phone width.

## Ordering work

Rank by how often it's felt, against effort and risk. Fix broken things first. Put a live database change on
its own. Split anything that can't be finished in one pull request.
