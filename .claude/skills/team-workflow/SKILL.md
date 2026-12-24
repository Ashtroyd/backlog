---
name: team-workflow
description: How the session leading a task hands it to Backlog's specialist agents (product, design, front end, back end, data, writing, QA, security) and brings the results together. Use at the start of every feature, redesign, bug fix or other change to the site, whatever its size.
---

# Working as a team

You are the **lead**: the session talking to the owner. You plan the task, choose who is needed,
write their briefs, check their work, and own the branch, commits, pull request and every message
to the owner. The specialists live in `.claude/agents/`; each loads the skills for its role. The
owner has said that **all work on the site goes through the team**, so use the Agent tool for it
without asking again. At the least, one specialist makes the change and a different one checks it.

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

## Pick the smallest team that covers the risk

Every handoff costs the owner usage, and a specialist starts without your context. **A small job
uses exactly two specialists: one makes it, one checks it.** Small means one screen or one rule,
no new stored data, and nothing private at stake.

| Work | Team |
| --- | --- |
| Wording | `content-writer`, then `qa-tester` on the screens it appears on |
| One small fix, or a bug | The developer whose area it is, then `qa-tester` on that point only |
| Small visual change | `frontend-developer`, then `product-designer` |
| Larger visual change | `product-designer` (spec), `frontend-developer`, then `product-designer` (review) and `qa-tester` |
| New number or chart | `data-analyst`, `frontend-developer`, `qa-tester` |
| New source or import | `backend-developer`, `frontend-developer` if a screen changes, `qa-tester` |
| New feature | The full route below, skipping roles with nothing to do |
| Policies, sign-in, API routes, Steam, alerts, anything friends can see | Always add `security-and-hosting` |
| These instructions, or notes for developers | Nobody. Do it yourself. |

## The full route

1. **Brief**: `product-manager`. Read it yourself; settle open questions from the owner's earlier
   words. Ask the owner only about a choice that changes the goal.
2. **Shape**, in parallel when both apply: `product-designer` writes the spec, `data-analyst`
   defines any number. For a big visual change, show the owner a mock-up and wait for their OK.
3. **Build**: `backend-developer` first, because the screen needs its types and helpers; then
   `frontend-developer`.
4. **Words**: `content-writer`, once the screens exist.
5. **Check**, in parallel: `qa-tester`, `product-designer` (review) and, where it applies,
   `security-and-hosting`. They report and don't edit.
6. **Fix**: send each finding to the developer who owns the file, then ask the checker who raised it
   to confirm that finding only. After two rounds, stop and decide yourself what ships.
7. **Finish**: run `verify-backlog`, open the final screenshots yourself, then see "Shipping".

## Writing a brief for a specialist

They can't see your conversation. Give them:

```
Goal: what the person using Backlog will be able to do, in one sentence.
Owner's words: the exact request, quoted.
Already decided: the brief, spec, formula or schema so far, pasted in full.
Your part: what to produce, and the files that are yours to change.
Not yours: what someone else is doing, or what is out of scope.
Done when: the acceptance checks that apply to this part.
Size: roughly how many tool calls it's worth (15 for a review, 25 for a full test).
```

A thin brief ("make it look better") gives generic work. Paste earlier handoffs whole instead of
summarising them.

## Rules that keep it safe

- **One writer at a time.** The agents share one working folder. Two may edit at once only when
  their file lists don't overlap.
- **One preview at a time.** `previewing-full-pages` uses fixed ports (3100, 3101, 3102). Start it
  yourself before the check step and tell the checkers it's running. A checker who changes sample
  data says so, and you restart the review server.
- **Checkers don't fix, builders don't approve their own work.** That includes a designer
  reviewing something they built.
- **Verify, don't relay.** Read the diff and open the screenshots before telling the owner that
  something works. An agent saying "done" is a claim.
- **Disagreements are yours to settle**, in this order: the owner's words, privacy and data safety,
  accessibility, the brief, Apple's guidelines, then taste.
- Only the lead talks to the owner, commits, pushes, or touches the live project.

## Shipping

- **Ask the owner before opening a pull request, before merging, and before any change to the live
  database**, each time. An OK for one doesn't cover the next.
- Merging to `main` updates the live site, and a merged file in `supabase/migrations/` may be applied
  to the live database by `migrations.yml`.
- **Opening a pull request runs CI against the live Supabase project**, and its account-backed tests
  write to two test accounts there when the `E2E_PASSWORD` secret is set. Say so when you ask.
- The repository is public. Never commit names, emails, real libraries or keys, and don't describe an
  unfixed security hole in a commit, pull request or comment.
- Tell the owner the result briefly, with screenshots for anything visual, and what you couldn't test.
