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
  - `myjob_pipeline/load.py`: parses a source and counts its records (and can load them into `source_record`; the weekly run no longer does, to save database space).
  - `myjob_pipeline/unify.py`: builds `occupation`, `skill`, `alias` and `occupation_skill` (ESCO base, ISCO-08 tree, O*NET merged in through the official crosswalk).
  - `myjob_pipeline/dedupe.py`: finds the O*NET skills that ESCO already has, so they are merged instead of listed twice.
  - `myjob_pipeline/connect.py`: the mind map: skill groups, parents, related skills and related occupations.
  - `myjob_pipeline/layout.py`: the full map's coordinates (`map_x`, `map_y`, 0 to 1000). Alike occupations sit together; a rebuild keeps every occupation where it is, so pins do not move.
  - `myjob_pipeline/mapbuild.py`, `snapshot.py`: builds the whole map as a snapshot and publishes it as a numbered version.
  - `samples/`: fictional documents for trying the analysis.
- `web/`: Next.js web app: file upload, the analysis itself (`web/lib/analyze.ts`, `web/lib/scoring.ts`) the report screen, and the full map with its pins (`/map`).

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

## The map and its versions

The map is everything the analysis and the future world map rest on: occupations under
the ISCO-08 tree, skills under ESCO's skill groups (O*NET's software under O*NET's
software categories), the occupation-skill links, and the connections between skills
and between occupations (`map_edge`).

```sh
cd pipeline && .venv/bin/pip install -e ".[dev,model]"
.venv/bin/python -m myjob_pipeline.mapbuild build --esco-dir ../data/esco --onet-dir ../data/onet \
    --onet-version 31.1 --crosswalk ../data/onet_esco_crosswalk.csv --out ../data/map
.venv/bin/python -m myjob_pipeline.mapbuild publish --dir ../data/map   # needs DATABASE_URL
.venv/bin/python -m myjob_pipeline.mapbuild versions
```

- `build` writes a snapshot folder: one gzipped CSV per table and a `manifest.json` with a
  content hash. Add `--vectors hash` to build without downloading the embedding model
  (spelling only, for trying things out).
- `publish` loads a snapshot into the database as the next version and records it in
  `map_version`. The same content is never published twice, and a snapshot that would
  shrink the map by more than 10% is refused unless `--force` is given.
- The `Load taxonomy` workflow does both every Monday 03:00 (Korea) and when run by hand.
  It reads the current O*NET version from onetcenter.org. Each new version is kept as a
  GitHub release `map-vN` with the snapshot attached.
- To go back, run the workflow with task `restore` and the version number: that snapshot
  is published again as a new version.

The database holds the current version only; `map_version` lists all of them.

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

Done: schema, ESCO and O*NET parsers, loader into `source_record`, the unified map with
merged duplicates, skill groups and connections, map versions, analysis and web app (`web/`).
Next: Korean sources (KSCO, NCS), map coordinates, and using the connections in the web app.

Both parsers have been run against the real downloads: O*NET 31.1 (1,016 occupations,
8,821 skills and tools, 93,701 links) and ESCO 1.2.1 (3,039 occupations, 13,939 skills,
126,051 links).
