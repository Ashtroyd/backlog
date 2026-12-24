---
name: team-workflow
description: How the session leading a task sizes it, decides how many of Backlog's specialist agents it needs (often none), hands work to them (product, design, front end, back end, data, writing, QA, security) and brings the results together. Use at the start of every feature, redesign, bug fix or other change to the site, whatever its size.
---

# Working as a team

You are the **lead**: the session talking to the owner. You size the task, write any briefs, check
the work, and own the branch, commits, pull request and every message to the owner. The specialists
live in `.claude/agents/`; each loads the skills for its role. The owner wants **every task sized
first, with the fewest specialists it safely needs**, to save usage. Within the size you pick, use
the Agent tool without asking again.

## Who does what

| Agent | Ask for | Gives back |
| --- | --- | --- |
| `product-manager` | Turning an idea into something buildable | A one-page brief: problem, scope, acceptance checks |
| `product-designer` | Layout, hierarchy, states; judging finished screens | A design spec, or ranked findings with a verdict |
| `backend-developer` | Tables, policies, functions, data helpers, API routes, Steam and the other sources | Code, a migration file, database tests |
| `frontend-developer` | Screens, sheets, components, gestures, motion | Code, previewed at phone and desktop sizes |
| `data-analyst` | Any new number: goals, hours, taste match, recaps, charts | A formula with worked examples, or a pure function with tests |
| `content-writer` | Labels, empty states, errors, welcome sheet, README, release notes | Final wording |
| `qa-tester` | Trying to break finished work | Pass or fail per acceptance check, bugs with steps |
| `security-and-hosting` | Who can see or change what; keys; deploys; live errors | Findings by severity, or a health report |

**If the Agent tool says a type isn't found** (a session that started before these files were
there, or outside this folder, won't list them), use `general-purpose` and open the prompt with:
"Act as the agent defined in `<repo>/.claude/agents/<name>.md`. First read that file and, in full,
every skill it lists under `skills:` in `<repo>/.claude/skills/`. Keep to its limits, including the
tools it doesn't list."

## Size the task first

Do this yourself, before starting any specialist. Never start an agent to decide: each one begins
without your context and costs usage before it does anything useful. Look at the files the change
would touch, then take the **first** row that fits, from the top.

| Size | It fits when the change | Team |
| --- | --- | --- |
| **Careful** | alters, moves or deletes stored data (ratings, statuses, diary, episode logs, notes, goals, backups, imports, Steam sync); changes who can see or change something (policies, sign-in, hidden titles, what friends see, shared lists, messages); or needs a migration | 3: the developer whose area it is, `security-and-hosting` and `qa-tester`. Add another only for a part they can't cover. |
| **Full** | is a big new feature or a redesign across several screens | 4 or more: the full route below, without the roles that have nothing to do |
| **Pair** | is an ordinary feature, a new or changed stat, or a bug whose cause or effects aren't obvious | 2: one builds, a different one checks |
| **Solo** | is small, clear and easy to undo: wording, spacing, colour, a one-place fix, notes for developers, these instructions | None. You do it. |

A task that is both Careful and Full takes the full route with `security-and-hosting` in it. Only
reading data to show it on a screen its owner already sees isn't Careful. Follow-up fixes to
finished work, including the Apple redesign, are sized on their own, not as part of the big job.

Examples:

| Request | Size | Who |
| --- | --- | --- |
| Reword the empty Diary; fix uneven spacing between posters | Solo | You |
| Add a sort to the Games library | Pair | `frontend-developer`, then `qa-tester` |
| Restyle the title sheet's header | Pair | `frontend-developer`, then `product-designer`, as looks are the main risk |
| Show average episodes a week in Your Year | Pair | `data-analyst` (you put it on the screen), then `qa-tester` |
| Anime search sometimes misses a title | Pair | `backend-developer`, then `qa-tester` |
| Allow half-point ratings; change what a restored backup replaces; let friends see goals | Careful | `backend-developer`, `security-and-hosting`, `qa-tester` |
| Add books as a fifth type; redesign the whole site | Full | The full route |

**Working solo.** Load the skill for the kind of work (`building-backlog-ui`, `writing-for-backlog`
and so on), run `verify-backlog` if code changed, and look at screenshots yourself if anything
visible changed. In a Pair or Careful task, do the brief, wording and other small parts yourself too.

**Say what you decided** in one line to the owner: the size and why. For example: "Pair: one builds
and one checks, because it's a new stat that doesn't change saved data." Then carry on without
waiting. If the owner says "use fewer" or "use the full team", do that. With fewer, still don't let
a specialist sign off their own work: check it yourself, and say what went unchecked.

**Change size when the facts change.** Go up as soon as the work turns out riskier than it looked:
it touches stored data or access, or a checker finds a serious bug outside the part being checked.
Tell the owner in one line. Go down when what's left is small. If you can't tell whether stored
data or access is affected, treat it as Careful; for any other doubt, pick the smaller size.

**Keep each specialist cheap.**

- Name the files to read and give a limit on tool calls in every brief. At the limit they stop
  and report what's done and what isn't.
- Give each check to one person. Don't repeat one that passed unless the code it covers has changed
  since; tell the next specialist what already passed.
- Confirm small fixes yourself instead of starting a checker again, except fixes to stored data or
  access.

## The full route

For Full tasks. Skip any step whose role has nothing to do.

1. **Brief**: `product-manager`. Read it yourself; settle open questions from the owner's earlier
   words. Ask the owner only about a choice that changes the goal.
2. **Shape**, in parallel when both apply: `product-designer` writes the spec, `data-analyst`
   defines any number. For a big visual change, show the owner a mock-up and wait for their OK.
3. **Build**: `backend-developer` first, because the screen needs its types and helpers; then
   `frontend-developer`.
4. **Words**: `content-writer`, once the screens exist.
5. **Check**, in parallel: `qa-tester`, `product-designer` (review) and, where it applies,
   `security-and-hosting`. They report and don't edit.
6. **Fix**: send each finding to the developer who owns the file. Make and confirm small fixes
   yourself; for one that touches stored data or access, ask the checker who raised it to confirm
   that finding only. After two rounds, stop and decide yourself what ships.
7. **Finish**: run whatever in `verify-backlog` hasn't passed since the last code change, open the
   final screenshots yourself, then see "Shipping".

## Writing a brief for a specialist

They can't see your conversation. Give them:

```
Goal: what the person using Backlog will be able to do, in one sentence.
Owner's words: the exact request, quoted.
Already decided: the brief, spec, formula or schema so far, pasted in full.
Your part: what to produce, and the files that are yours to change.
Not yours: what someone else is doing, or what is out of scope.
Done when: the acceptance checks that apply to this part.
Already passed: checks not to repeat.
Limit: the most tool calls to use (about 15 for a review, 25 for a full test, 40 for a build). Stop there and report.
```

A thin brief ("make it look better") gives generic work. Paste earlier handoffs whole instead of
summarising them.

## Rules that keep it safe

- **One writer at a time.** The agents share one working folder. Two may edit at once only when
  their file lists don't overlap.
- **One preview at a time.** `previewing-full-pages` uses fixed ports (3100, 3101, 3102). Start it
  yourself before the check step and tell the checkers it's running. A checker who changes sample
  data says so, and you restart the review server.
- **Checkers don't fix, and builders don't sign off their own work**, except when you work solo.
  That includes a designer reviewing something they built.
- **Verify, don't relay.** Read the diff and open the screenshots before telling the owner that
  something works. An agent saying "done" is a claim.
- **Disagreements are yours to settle**, in this order: the owner's words, privacy and data safety,
  accessibility, the brief, Apple's guidelines, then taste.
- Only the lead talks to the owner, commits, pushes, or touches the live project.

## Shipping

- **Ask the owner before opening a pull request, before merging, and before any change to the live
  database**, each time and whatever the size. An OK for one doesn't cover the next.
- Merging to `main` updates the live site, and a merged file in `supabase/migrations/` may be applied
  to the live database by `migrations.yml`.
- **Opening a pull request runs CI against the live Supabase project**, and its account-backed tests
  write to two test accounts there when the `E2E_PASSWORD` secret is set. Say so when you ask.
- The repository is public. Never commit names, emails, real libraries or keys, and don't describe an
  unfixed security hole in a commit, pull request or comment.
- Tell the owner the result briefly, with screenshots for anything visual, and what you couldn't test.
