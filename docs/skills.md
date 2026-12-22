# Analysis skills: what each step costs and how it is tuned

An analysis is a fixed chain of **skills**: small jobs, each with one fixed instruction, one answer
shape and its own settings, registered in `web/lib/skills.ts`. Model skills call Claude; code skills
are plain code over the database and cost no tokens. Every model call names its skill
(`llm.ask(system, user, schema, "skill_name")`), so tokens and time are counted per skill, saved in
each run's `analysis_log.trace` (`ms`, `usage`) and summarised by the workflow task `usage`.

| Skill | Kind | What it does | Effort | Instruction cached |
|---|---|---|---|---|
| `extract` | model | documents → work statements, roles, dates, search terms | medium | yes (about 2,100 tokens) |
| `search_skills` | code | statement → up to 25 candidate skills (`search_skills_v2`) | – | – |
| `find_occupations` | code | titles, proposed names, shared skills → candidate occupations | – | – |
| `match_skills` | model | statements + candidates → skills with confidence | medium | no (shorter than the 512-token minimum) |
| `choose_occupations` | model | statements + candidates → occupations, time assignment | medium | yes (about 1,300 tokens) |
| `rate_levels` | model | top 12 skills + evidence → NIH level, same-ability merges | medium | yes (about 1,000 tokens) |
| `survey` | model | finished report → follow-up questions | low | yes (about 1,200 tokens) |

`rate_levels` runs at the same time as `find_occupations` + `choose_occupations`; the title lookups of
`find_occupations` run at the same time as `search_skills`.

To add a model step (for example a new AI-impact text), add it to `SKILLS` with its own effort and
cache setting and pass its name to `llm.ask`; it is then counted like the others.

## Measurements (2026-12-22)

Four sample documents (`pipeline/samples`), same code, run in GitHub Actions against the real
database. "Before" is `settings=baseline` with the original search (run 50953930265); "after" is the
tuned skills (run 50956989770). Model: claude-opus-5-5 at list price ($4 / $20 per million tokens,
cache reads $0.20, cache writes $5).

| Average of 4 analyses | Before | After | Change |
|---|---:|---:|---:|
| Whole analysis | 69.1 s | 45.1 s | **−35%** |
| `search_skills` | 27.1 s | 5.7 s | **−79%** |
| `find_occupations` on the critical path | 5.8 s | ≈1–2 s (rest overlaps the search) | about −4 s |
| Cost per analysis (all 4) | $0.161 | $0.154 | −4% |
| First analysis in 5 minutes (cache written) | $0.195 | $0.196 | +1% |
| Later analyses (cache read, same 3 documents) | $0.150 | $0.140 | **−7%** |
| Follow-up survey (2 runs) | 35.1 s, $0.095 | 19.6 s, $0.053 | **−44% time, −45% cost** |

Catalogue search alone (8 statements, `scripts/bench-search.ts`, task `usage`, real database):
version 1 13.2 s → version 2 1.6 s with four at once (3.2 s → 0.5 s each); version 2 returns 98% of
version 1's candidates (local check on 40 statements: 98.9% of skills, 100% of occupation titles).
What it drops are labels that share letters but no word ("reportage" for "report",
"Worship Leader" for "leadership").

Measured and not kept: `low` effort for `match_skills` (output 970 → 1,025 tokens, no faster) and
`rate_levels` (−5% output). Their output is the answer itself, not reasoning, so effort barely moves it.

The site's own record before this change (7 analyses, 2026-12-17/18): 99 s on average (median 64 s,
slowest 182 s), about 23,800 input and 7,300 output tokens, about $0.24 per analysis; output tokens
were 61% of the cost. A third of analyses started within 5 minutes of the previous one, which is when
the cached instructions are read at a twentieth of the price.

## Where the time and tokens go now (average after tuning)

| Skill | Time | Input | Output | Share of cost |
|---|---:|---:|---:|---:|
| `extract` | 18.7 s | 2,670 | 2,340 | 33% |
| `match_skills` | 7.5 s | 7,470 | 1,030 | 34% |
| `choose_occupations` | 10.5 s | 2,690 | 1,200 | 20% |
| `rate_levels` (in parallel) | 5.9 s | 2,200 | 690 | 13% |
| `search_skills` + `find_occupations` | 6.5 s | – | – | – |

## Further options, not applied

| Option | Expected effect | Catch |
|---|---|---|
| `match_skills` on a smaller model (Claude Haiku 5.5 or Sonnet 5.6) | about −30% (Haiku) or −15% (Sonnet) of the analysis cost, a few seconds faster | the choice of skills may get worse: compare on the samples first |
| Fewer candidates per statement in `match_skills` (25 → 15) and short codes instead of ids | about −7% cost | may miss a fitting skill ranked 16th–25th |
| Fast mode for `extract` and `choose_occupations` | about −15 to −20 s | doubles the price of those calls (about +$0.09 per analysis) |
| Start searching statements while `extract` is still writing (streaming) | about −5 s | more complex code; partial answers must be parsed |
