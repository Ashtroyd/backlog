<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## The team

Specialist agents for this project are in `.claude/agents/`, each with its own skill: product manager, product designer, front-end developer, back-end developer, data analyst, content writer, QA tester, and security and hosting. **The owner's standing instruction is to size every task first and use the fewest of them that keep it safe**, to save usage. Before starting any change, load the `team-workflow` skill (`.claude/skills/team-workflow/SKILL.md`) and follow it as the lead. Pick the size yourself, without starting an agent to decide:

- **Solo**, no specialists: wording, spacing and small clear fixes.
- **Pair**, 2: ordinary features, stats and trickier bugs. One builds, one checks.
- **Careful**, 3 including security: anything touching saved ratings or other stored data, privacy or sign-in.
- **Full**, 4 or more: only big new features or redesigns.

Tell the owner the size and why in one line, then carry on without waiting. Move up a size if the work turns out riskier than it looked. If the owner says "use fewer" or "use the full team", do that. When specialists are used, whoever builds something never signs it off. If you are one of those specialists, do your own part and don't start the team again.

## Standing rules

- Ask the owner before opening a pull request, merging, or changing the live database, whatever the task's size. Merging to `main` updates the live site.
- The live database holds real libraries, ratings and diaries: never drop, delete, truncate or rewrite data there.
- Never use live Supabase keys for local testing. `previewing-full-pages` runs the site on made-up data.
- This repository is public. Never commit or post private keys, emails, real libraries or details of an unfixed security hole.
- Keep explanations to the owner brief and in plain language, with screenshots for anything visual.
