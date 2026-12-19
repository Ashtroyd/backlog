---
name: checking-performance-budget
description: Measures Backlog's client JavaScript and CSS after a production build and compares it with the stored baseline, failing on growth over 5% or a chunk over 50 kB gzip. Run before shipping a phase, after adding a dependency, or when asked about bundle size or speed.
disable-model-invocation: true
---

# Performance budget

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_ANON_KEY=build npm run build
node .claude/skills/checking-performance-budget/scripts/bundle-size.mjs
```

It prints total client JS/CSS (gzip), the 10 largest chunks and the change
against `.claude/skills/checking-performance-budget/baseline.json`. Exit 1
means over budget:

- total client JS grew more than **5%**, or
- a single chunk is over **50 kB gzip** and more than 10% bigger than the previous largest.

## When it fails

1. Find what grew: compare the top-chunks list with the baseline run. For a
   module-level view run `npx next experimental-analyze` (interactive; it serves
   a report rather than printing one).
2. Usual fixes: move work into a server component; `next/dynamic` for heavy
   client-only widgets (charts, croppers, emoji pickers); import single
   functions instead of whole libraries; drop a dependency the platform covers.
3. If the growth is intended (a real new feature), re-record the baseline and
   say so in the commit message:

```bash
node .claude/skills/checking-performance-budget/scripts/bundle-size.mjs --update
```

## Field numbers

Lab sizes are a proxy. Real-user targets (Core Web Vitals, 75th percentile):
LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. Vercel Speed Insights reports them if
enabled on the project; check there before claiming a speed improvement.
