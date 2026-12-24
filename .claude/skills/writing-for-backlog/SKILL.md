---
name: writing-for-backlog
description: Voice and wording for Backlog - labels, empty states, errors, notifications, welcome sheet, share text, README and release notes. Use when adding or reviewing any text people read in the site, or when explaining a new feature.
---

# Writing for Backlog

## The voice

Calm and useful, like a friend who remembers what you were in the middle of. Short, specific, never
guilt-tripping: a backlog is things to look forward to, not chores. British spelling ("favourite").

Lines already on the site that get it right:

- "Something for the time and mood you're in."
- "What you watched, played and finished, day by day."
- "The stories you finished. The ones that stayed with you."
- "Your diary couldn't load. Check your connection and try again."

Avoid: exclamation marks, "Oops", "Awesome", "Unlock", "Crush your backlog", emoji, and anything that
sounds like marketing.

## The site's words

**Backlog** (the site, and the status), **Library**, **Up Next**, **Diary**, **Calendar**, **Your Year**,
**Monthly recap**, **Shared**, **Top Picks**, **title** (any item), **Playing** for games and **Watching**
for the rest, **On hold**, **Completed**, **Dropped**, **Live Service**, **rating** (stars), **review**.
The section is **Movies**; sentences may say "films". Don't introduce a second name for the same thing.

## Rules

- Buttons, menu items and section titles in Title Case; sentences in sentence case. Existing labels that
  differ change only with their tests. `…` not `...`. Contractions are good.
- Say what the person gets or does, not what the system did. One idea per sentence.
- "You", and a friend's name where there's room. "They", never a guessed gender.
- Numbers as figures. Handle 0, 1 and many ("1 episode", "2 episodes").

| Type | Pattern | Example |
| --- | --- | --- |
| Button | Verb and thing | "Mark Completed", not "Submit" |
| Empty state | What will be here, then how to start | "No games yet. Search for a game and it lands in your backlog." |
| Error | What didn't happen, then what to do | "Couldn't remove this title. Check your connection and try again." |
| Undo toast | What happened | "Saltmarsh · Completed" |
| Notification | Who, what, which title | "Priya commented on The Ninth Lantern" |
| Privacy | Exactly who sees it | "Only you can see this." |
| Screen reader label | What it does, without "button" | "+1 episode watched for Signal Bloom" |

Never say something saved before it has. Never give away a plot or an episode title someone hasn't reached.

## Fit

Labels must survive 320 px: tabs one word, buttons one to three. Check text built in code with a
70-character title and with 0, 1 and 2. The same fact twice on a screen is a bug.

## Explaining features

- **Welcome sheet** (`WelcomeSheet.tsx`): only what people can't find alone. Remove a line when you add one.
- **README** "Features": one bullet, bold name, what it does, who can see it, where to find it.
- **Release note** for friends: two or three sentences on what they can do now and where.
- **Help reply**: answer first, then steps with the exact labels on screen.

The repository is public: use only the invented people and titles in
`previewing-full-pages/scripts/sample.mjs` as examples.

## Handing over

A table: where it appears (`file:line`), now, new, and why if it isn't obvious. One version, not three.
Say which tests you updated and which strings are built from data.
