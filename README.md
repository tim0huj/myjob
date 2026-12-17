# MYJOB

A service that reads a person's resume, KPIs, outputs, job description, work logs and
voice interview, and shows which combination of occupations and skills their job is.
English-first, with Korean and other languages.

## Layout

- `db/schema.sql`: PostgreSQL schema (taxonomy tables and user tables). Needs pgvector.
- `db/search.sql`: `search_skills(text)` and `search_occupations(text)`, which find labels inside free text (pg_trgm).
- `pipeline/`: Python package that builds the occupation and skill taxonomy.
  - `myjob_pipeline/esco.py`: parser for the ESCO CSV download.
  - `myjob_pipeline/onet.py`: parser for the O*NET text download.
  - `myjob_pipeline/load.py`: loads parsed records into `source_record`.
  - `myjob_pipeline/unify.py`: builds `occupation`, `skill`, `alias` and `occupation_skill` (ESCO base, ISCO-08 tree, O*NET merged in through the official crosswalk).
  - `samples/`: fictional documents for trying the analysis.
- `web/`: Next.js web app: file upload, the analysis itself (`web/lib/analyze.ts`, `web/lib/scoring.ts`) and the report screen.

## Loading the taxonomy sources

Download the sources by hand (both are free):

- ESCO: https://esco.ec.europa.eu/en/use-esco/download (classification, CSV, one folder per language)
- O*NET: https://www.onetcenter.org/database.html (text files)

```sh
cd pipeline
python -m venv .venv && .venv/bin/pip install -e ".[dev]"
psql "$DATABASE_URL" -f ../db/schema.sql
.venv/bin/python -m myjob_pipeline.load esco --dir ../data/esco --version 1.2.1 --lang en
.venv/bin/python -m myjob_pipeline.load onet --dir ../data/onet --version 31.1
```

Add `--dry-run` to parse and print counts without a database.

## Analysing documents

```
cd web && npm install
export DATABASE_URL=...  ANTHROPIC_API_KEY=...
npx tsx scripts/analyze.ts resume=cv.txt job_description=jd.txt
```

Document kinds: `resume`, `job_description`, `work_description`, `work_log`, `kpi`, `output`, `interview`.

1. Claude splits the documents into work statements and lists the roles with their dates.
2. The database proposes candidate skills for each statement and Claude picks among them.
3. Each statement counts for the time it lasted: the statements of one role share that role's length.
4. Claude chooses the occupations and assigns every statement to one of them; an occupation's share is
   the career time assigned to it.
5. Claude rates the top skills from 1 to 5 on the NIH Proficiency Scale
   (https://hr.nih.gov/about/faq/working-nih/competencies/what-nih-proficiency-scale) from their evidence.

The reasons behind each step and the history of changes are in `docs/analysis-method.md`.
In GitHub Actions, run `Load taxonomy` with task `analyze` to try it on the sample documents.

## Tests

```sh
cd pipeline && .venv/bin/python -m pytest
cd web && npm test
```

## Status

Done: schema, ESCO and O*NET parsers, loader into `source_record`, analysis and web app (`web/`).
Next: ISCO-08 and Korean (KSCO, NCS) parsers, unification into `occupation` / `skill`,
map coordinates, then the analysis MVP and web app.

Both parsers have been run against the real downloads: O*NET 31.1 (1,016 occupations,
8,821 skills and tools, 93,701 links) and ESCO 1.2.1 (3,039 occupations, 13,939 skills,
126,051 links), and the `Load taxonomy` workflow has loaded both into `source_record`.
