# How an analysis is worked out

The code is `web/lib/analyze.ts` and `web/lib/scoring.ts`. This file says why it works the way it does
and keeps the history of changes, so later improvements can be judged against earlier behaviour.
Bump `METHOD_VERSION` in `analyze.ts` and add a line under "History" whenever the method changes.

## Steps

1. **Extract.** The documents are split into work statements (one concrete piece of work each), the
   roles with their dates, job titles, and occupation names proposed from the meaning of the work.
2. **Find skills.** Each statement is looked up in the unified ESCO + O*NET map (`db/search.sql`).
   The model picks, among the candidates only, the skills the statement is real evidence for.
3. **Weigh by time.** A statement counts for the years it lasted. The statements of one role share the
   role's length, in proportion to their own length when they have their own dates. A statement with
   no dates counts as 0.25 years. Document kinds are weighted (a job description counts 0.6).
4. **Choose occupations.** Candidates come from shared skills, the job titles, and the proposed
   occupation names. The model chooses up to eight and assigns every statement to one of them by its
   verb and output, not by a tool or industry word that appears in it. A statement may name a
   secondary occupation, which takes 20% of its time. An occupation's share is the time assigned to it.
   Every occupation at 5% or more is shown in the ring (at most eight); those under 5% are listed under "Other occupations".
5. **Rate skills.** The seven skills with the most time behind them are rated 1 to 5 on the
   NIH Proficiency Scale from their evidence. Years of use alone do not raise a level above 3.

## References

- ESCO v1.2.1 (European Commission): occupations, skills and their links.
- O*NET 31.1 (U.S. Department of Labor): occupations, skills, knowledge, tools; joined through the
  official ESCO–O*NET crosswalk.
- ISCO-08 (ILO): the occupational group shown for each occupation (sub-major group, two digits).
- NIH Proficiency Scale: the five skill levels.
  https://hr.nih.gov/about/faq/working-nih/competencies/what-nih-proficiency-scale

## The record of each run

Every analysis from the web page writes one row to `analysis_log`: method version, outcome, duration,
token counts, and a trace (`Trace` in `analyze.ts`) with, per statement, its time weight, search terms,
number of candidates, chosen skills with confidence, and assigned occupations; the occupation
candidates and where each came from; and the final shares and levels.

By default it holds no statement text, titles or reasons. When the person ticks "I agree to this
analysis being used to improve the service" on the form, the trace also keeps the wording (`text`:
job titles, roles with dates, the statements, the reasons), `has_text` is true, and the browser gets
a token so that "Delete my data" removes the row. The uploaded files are never part of the record.

Useful questions the log can answer: how often statements find no skill; which occupations are chosen
from which kind of candidate; how results move between method versions; cost and duration per run.

## Follow-up survey (survey version 2026-12-22.1)

After a report the person can answer a survey made for it (`web/lib/survey.ts`, `/api/survey`).
One model call writes the questions from the report; applying the answers is arithmetic in the browser.
Since 2026-12-22.1 that call runs at low effort (same instruction and checks): it took half the
tokens and time with questions of the same kind (see `docs/skills.md`).

- Skills: one question per rated skill with five answer sentences, one per NIH level, written for
  that skill, plus "I do not really use this skill". The answer becomes the level, except that a
  self-rating raises a level by one step at most above what the documents show (a lower answer is
  taken as given; "not used" removes the skill). Reason for the limit: self-ratings run high, and
  levels 4 and 5 need evidence.
- Occupations: for each occupation of 5% or more, "how much of your work was it
  really?" with five answers that multiply its share by 0, 0.5, 1, 1.5 or 2. Up to three either/or
  questions tell close occupations apart; choosing one side moves 30% of the other sides' share to
  it. Shares are then brought back to 100%, and every occupation of 5% or more is shown again.
- The report keeps what the documents alone gave (`survey.document`) next to every corrected value.
- Table `survey_response` keeps, per filled-in survey, the document level, answer and final level of
  each skill and the share of each occupation before and after. Ids and numbers only; it is not
  linked to a person or to an analysis. Use it to tune the one-step limit and the factors.

## Job fit, skill growth and similar pins (insights version 2026-12-18.1)

Shown under the report (`web/lib/insights.ts`, `web/lib/insightsStore.ts`). Plain arithmetic on the
map's data; no model is asked, so it costs nothing and gives the same answer every time.

- **What it reads.** The report's occupations (share and years) and `skill_profile`: every skill the
  documents showed with its weight (at most 60), not only the top seven. Levels come from the top
  skills (after the survey, the corrected ones); a skill without a level counts as level 3. Reports
  made before `skill_profile` existed fall back on their top skills.
- **Job fit** of an occupation, 0 to 100: half experience, half skills.
  - Experience: years in the occupation, plus years in related occupations at 70% of how related
    they are; 3 years count as full. Related means a "related" connection of the map, or the same
    ISCO-08 unit group (0.5) or minor group (0.25). It never exceeds the best carry-over, so only
    work in the occupation itself reaches 100%. Without dates, the share of the career stands in.
  - Skills: each skill of the person counts by its weight and level (level 1 to 5: 0.4, 0.6, 0.8,
    0.9, 1) when the occupation lists it, and at 60% of the closeness when the occupation lists a
    related skill instead. The sum is read against the occupation that uses the person's skills
    most (that one scores 100%), because documents never show more than a part of the 20 to 150
    skills an occupation lists. If even the best occupation uses under 30% of the profile, 30% is
    the yardstick, so a thin profile is not scored as a full match.
  - Shown for the report's occupations and for the six best fitting others; any occupation can be
    looked up by name. 70 and above is called high, 40 and above medium.
- **Skill growth** for the chosen occupation: its skills the person does not show, essential ones
  first, then by weight, then those next to a skill the person has, then those that the person's
  other occupations also ask for. Skills held below level 3 are listed to raise.
- **Similar pins.** Likeness of two mixes, 0 to 1: 65% occupations (shares compared, related
  occupations counting in part), 35% skills (shared skills over all skills of both, less when the
  levels differ). Pins under 20% are not shown. Pins keep occupation and skill ids since
  2026-12-18; older ones are compared by name. The map card of a pin lists its three most similar pins.
- Limits: a skill the person has but did not write down counts as missing; occupation and skill
  names are English only; the weights above are first choices, not yet tuned on real reports.

## AI impact (AI impact version 2026-12-24.1)

`web/lib/aiImpact.ts`, shown by `web/components/AiImpactCard.tsx` in every report, on the front
page and on the map. No model call and no database read: it is worked out from the report itself.

The frame is OpenAI's AI Jobs Transition Framework (April 2026,
https://openai.com/index/modeling-ai-jobs-transition/). It asks three questions of an occupation
and sorts it into four types. OpenAI reports the share of U.S. jobs in each:

| Type | Rule | U.S. jobs |
| --- | --- | --- |
| High automation risk | high exposure, a person not clearly needed, demand does not make up for it | about 18% |
| The job stays, the work changes (reorganize) | high exposure, a person stays central | about 24% |
| Grows with AI | high exposure, demand grows enough when the work gets cheaper | about 12% |
| Less immediate change | exposure is not high | about 46% |

OpenAI published the framework, the shares and a few example occupations, but no list of
occupations and no thresholds. So the scores are MYJOB's own estimates:

- Each ISCO-08 group has five scores from 0 to 1: exposure, and accountability, relational and
  physical need for a person, and demand response. They are set per sub-major group (2 digits) and
  overridden for minor and unit groups (3 and 4 digits) where these differ; the longest code wins.
  OpenAI's examples are the anchors and are checked in `aiImpact.test.ts`.
- Since 2026-12-24.1, exposure also uses real AI use: the Anthropic Economic Index
  (labor_market_impacts 2026_12, `job_exposure.csv`, MIT licence,
  https://huggingface.co/datasets/Anthropic/EconomicIndex) gives for each U.S. occupation (SOC) the
  share of its tasks seen in real Claude conversations. It is carried to ISCO-08 unit groups through
  the official ESCO–O*NET crosswalk and ESCO's ISCO codes, as the mean over the matching SOC codes
  (`web/lib/aiObserved.json`, 413 unit groups; shorter codes take the mean of their unit
  groups). Half of the tasks seen in use counts as full exposure, and the result can only raise the
  estimate: `exposure = max(estimate, min(1, observed / 0.5))`. Use already seen is a lower bound
  (the median occupation shows none), so a low value says nothing against the estimate. This raised
  23 of the 413 unit groups (software developers 0.85 → 0.99, data entry clerks 0.9 → 1, shop
  supervisors 0.4 → 0.49) and changed the type of one: transport conductors (5112) from less immediate change to
  reorganize. Each occupation in a report shows the share seen in real use next to its exposure.
- "Could do" against "already does" (`web/lib/aiGap.ts`, `AiGapChart` on `/radar`): for 15 ISCO-08
  sub-major groups, the mean exposure estimate (before the lift from real use) next to the mean
  observed share, both over the unit groups that have an observed value. Reports show the observed
  share as a second bar under each occupation's exposure bar.
- Rule: exposure under 0.5 is "less immediate change"; otherwise demand of 0.6 or more is "grows
  with AI"; otherwise a need for a person of 0.6 or more (the strongest of the three) is
  "reorganize"; otherwise "high automation risk".
- A report's indicator weights its occupations (those under 5% included) by their share: the mix
  of the four types, the largest type as the headline, and three scores out of 100 (AI exposure,
  need for a person, room for demand to grow). Occupations without an ISCO code are left out.
  Reports made before the code was stored are read from the name of their ISCO sub-major group.
- Skills are read from their names with word lists, in this order: stays with people,
  hands-on, AI can do much of it, otherwise stronger with AI. Since version 2026-12-22.1, work
  done on screens (software, data, models, databases, online) is never read as hands-on, and
  words like "customer", "patient" or "regulations" count as people work only when the skill is
  not itself digital work: "build predictive models" and "customer segmentation" are now
  "stronger with AI", not hands-on or people work. Of the 3,000 most listed skills, 235 come out
  hands-on, 361 people, 167 AI-heavy and 2,237 stronger with AI.
- Since version 2026-12-24 (after the multi-AI site review): knowledge of rules
  ("bookkeeping regulations", "customs law", standards, policies) reads as stronger with AI, not
  people work, since AI looks rules up well and a person answers for applying them; "translate"
  counts as AI work only for language ("translate requirements into visual design" does not), and
  "type" no longer matches ("adapt to type of media"); only "typing" does.

Limits: the scores are judgement, not measurement, and were not checked against OpenAI's own
classification (not public). Of the 436 ISCO unit groups 9% come out as high risk, 25% as
reorganize, 2% as growing and 64% as less change; these are counts of groups, not of jobs, so they
do not have to match OpenAI's shares. The skill reading by name is coarse.

## AI career paths, my week with AI, AI change radar (version 2026-12-22.1)

Three views built on the AI impact above. None of them sends anything to a model; they are
arithmetic on the report, the map and the collected job postings.

**AI career paths** (`web/lib/aiPaths.ts`, shown with the job fit cards). Every occupation outside
the report gets its job fit (as above) and its AI scores. Its *outlook* is
0.4 x room for demand + 0.35 x need for a person + 0.25 x (1 - AI exposure), 0..1. A path must fit
at least 40% and improve on the person's own outlook (from their AI indicator) by at least 0.04.
Paths are ranked by fit + 0.5 x gain, one per ISCO unit group, three at most. For each, the first
three skills to add come from the same skill growth list as above, and the number of job postings
collected for it is shown when there are any. Reasons for the weights: fit comes first so that
paths stay realistic (with a larger gain weight, low-fit jobs such as nanny came up for a
purchasing manager); demand counts most in the outlook because it decides whether a job grows.
Since 2026-12-24 three paths are left out however they score: one with higher AI exposure than
the person's own career, one two or more ISCO skill levels below the person's main occupation
(nurse to nurse assistant, graphic designer to set builder), and a top executive role ("chief ...")
for someone whose main occupation is not a manager (data analyst to CMO).

**My week with AI** (`web/lib/aiWeek.ts`, a card after the AI indicator). A 40-hour week is
divided between the person's skills by their share of the evidence (all matched skills when the
report has them; the eight largest one by one, the rest as "other work", in half hours). Each skill
is read with the skill kinds above. AI is assumed to take 70% of "AI can do much of it", 25% of
"stronger with AI" and none of people or hands-on work. Half of the freed hours go back into the
work that stays with the person, people work and "with AI" work together, in proportion to the
hours each keeps (since 2026-12-24; before, all went to people work, so one ethics or regulations
skill could jump from 1.5 to 7 hours), the other half becomes new work: setting tasks for AI and checking its output. The year has 46 working weeks.
The hours are a reading of the documents, not a timesheet. An occupation page has no documents,
so its skills weigh the same; the card then says the hours per skill are an even split.

**AI change radar** (`web/lib/radar.ts`, page `/radar`). From the monthly posting counts
(`posting_batch`, `posting_occupation`, `posting_skill`) the two newest months are compared. The
newest month is still being collected, so months are compared by shares, never counts:
an occupation's share of the postings with an occupation (shown as relative change), a skill's
share of the postings with skills (shown in percentage points). Occupations need 15 postings and
skills 20 in each month. AI skills are read from their names (artificial intelligence, machine
learning, generative, prompt, ...) and counted per 1,000 postings. Postings and pins are also
divided by the AI type of their (top) occupation. The summary lines are filled in from the
largest movers. Today the only source is USAJOBS, so the radar reflects U.S. federal hiring.

## Title vs actual work, the 10-second check (version 2026-12-22.1)

**Title vs actual work** (`web/lib/titleMatch.ts`, shown in the report's summary). The job titles the documents give are compared with the report's occupations, without a model call:

- Rank, seniority, team and company words are dropped from a title ("Senior", "Team", "과장", "at ●●●").
- A title names an occupation when every remaining title word is in the occupation's name, or when both end in the same word (analyst, manager…) and at least half of the title's words are in the name. Words count as the same when one is the other or they share a start of 6 letters (market / marketing).
- A title also names an occupation through the Korean title list (`web/lib/koOccupations.ts`): the listed occupation itself, or any report occupation in the same ISCO-08 unit group.
- The share of the career in the named occupations gives the verdict: 50% or more "matches", 20–50% "partly matches", under 20% "differs". The largest occupation outside the titles is named (always for partly/differs; for matches when it is 20% or more).

**10-second check** (`/jobs`, `web/lib/jobStore.ts`). One occupation is read as a whole career: share 100%, five years, and its 30 skills from the map (essential first, then by weight; optional skills count 0.6). Its top 7 skills stand for it. The AI type, scores, week with AI and career paths then come from the same code as a report (`aiImpact.ts`, `aiWeek.ts`, `insightsFor`). Korean titles are found through a hand-made list of about 100 common occupations (ids and ISCO-08 codes checked against map release v4); English titles through the map's names and aliases. Pages are cached for a day.

## Contribution to the data

After a successful analysis the report shows how much it added to what MYJOB has learned from real
careers (`web/lib/contribution.ts`, tables `data_total`, `data_occupation`, `data_skill`, `data_link`).

- What is counted, from the run's trace: every statement that showed a skill or was assigned to an
  occupation, with its career time; per occupation the time assigned to it (a secondary occupation
  gets 20% of a statement, as in the shares); per skill the statements that showed it; and an
  occupation-to-skill link for each skill a statement plainly showed (confidence 0.6 or more) in
  its main occupation.
- The headline percentage is this analysis's career years divided by the career years of all
  analyses counted so far, this one included. Per occupation it is the same division within that
  occupation. Career time is used, not the number of statements, for the same reason the
  occupation shares use it.
- "First shown" means no earlier analysis had that skill or occupation. A "new link" is one that
  the reference map (`occupation_skill`, from ESCO and O*NET) does not have and no earlier
  analysis showed. New links are recorded as candidates; they do not change the map yet.
- The counts hold ids and numbers only and are not tied to a person or a run, so they cannot be
  taken back by "Delete my data", and analysing the same documents twice counts twice.
- The figures in a report are a snapshot from right after it was counted. If counting fails, the
  report is shown without this part.

## History

- 2026-12-17.1: first version. Shares from skill overlap with a recency decay; skills shown as shares.
- 2026-12-17.2: career time decides occupation shares (statement assigned to one occupation);
  skills rated on five levels; smaller occupations listed by name. Feedback: equal-looking shares
  that ignored how long each line of work lasted.
- 2026-12-17.3: occupations judged by verb and output, not by a mentioned tool or industry
  (feedback: "PLC" pulled verification and validation work towards electromechanics); secondary
  occupation at 20%; occupation candidates also from names proposed by meaning; ISCO group shown;
  run record added.
- 2026-12-18.1: KPI, work output and work log files and a spoken interview are read as well as the
  resume and job description. The reading step is told what each kind is evidence of (a KPI shows
  the work behind the target, a log's repeated lines are one activity) and to attach them to the
  resume's roles. Their weights were already set: KPI, output and work log 1.0, interview 0.8.
- 2026-12-18.2: the reading step keeps the person's own part in the work ("supported", "managed"
  never become "led"); a manager occupation needs evidence of being in charge, team members go to
  the practitioner, technician or clerk occupation; twelve skills are rated together and two names
  for one ability are merged before the top seven are cut; names of companies, customers and people
  are listed by the reading step and covered on shared pages. Feedback: a team member's work came
  out as "manufacturing manager", and "project management" appeared twice in the top skills.
- 2026-12-18.3: every occupation at 5% or more is shown in the ring and the list, not only the top
  three; only those under 5% are grouped as other. Feedback: a 6% or 12% line of work was hidden in "Other".
- 2026-12-22.1: the analysis runs as named skills with their own settings (`web/lib/skills.ts`,
  `docs/skills.md`) to cut time and tokens: the catalogue search first narrows the map to labels that
  share a word stem with the statement (same scores, about 15 times faster, 98.9% the same candidates);
  occupation titles are looked up during the skill search; fixed instructions are cached; the
  follow-up survey is written at low effort. The rules for judging are unchanged. Asked by HeeJae.

## Known limits

- Occupation names vary somewhat between runs on the same documents.
- Reasons and evidence are written in English whatever the page language.
- Levels are an estimate from documents, corrected by the survey when it is filled in; not an assessment.
- Text search for candidates is slow (2 to 4 s per query) and noisy.

## Korean names (2026-12-22)

Korean pages show Korean names for occupations, occupation groups and skills where MYJOB has one,
and the English name otherwise. The analysis itself always runs on the English map; names are
added only for display (`web/lib/koNames.ts`, a `ko` field next to each English name).

- Hand-written, always used first: about 100 commonly searched job titles (`web/lib/koOccupations.ts`)
  and the ISCO-08 major and sub-major groups (`web/i18n/ko/groups.json`).
- Machine-written for the rest of the map: `web/i18n/ko/occupations.json` and `skills.json`, made by
  `web/scripts/translate-ko.ts` (workflow `Load taxonomy`, task `translate-ko`). It sends only names
  that are still missing, in batches of 150, and pushes the result to the branch `ko-names` for review.
  The Korean search on /jobs also searches these names.
