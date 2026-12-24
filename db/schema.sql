-- MYJOB database schema (PostgreSQL 15+, pgvector).
-- Taxonomy tables are filled by the pipeline; user tables by the web app.

CREATE EXTENSION IF NOT EXISTS vector;

-- Raw rows exactly as each source published them, so every unified item can be traced back.
CREATE TABLE IF NOT EXISTS source_record (
    id          BIGSERIAL PRIMARY KEY,
    source      TEXT NOT NULL,            -- 'esco', 'onet', 'isco', 'ksco', 'ncs', ...
    version     TEXT NOT NULL,
    kind        TEXT NOT NULL,            -- 'occupation', 'skill', 'relation'
    source_code TEXT NOT NULL,            -- the source's own id (URI or code)
    raw         JSONB NOT NULL,
    loaded_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (source, version, kind, source_code)
);

CREATE TABLE IF NOT EXISTS occupation (
    id          TEXT PRIMARY KEY,         -- 'occ_000123'
    name_en     TEXT NOT NULL,
    description TEXT,
    isco_code   TEXT,
    parent_id   TEXT REFERENCES occupation (id),
    map_x       DOUBLE PRECISION,
    map_y       DOUBLE PRECISION,
    embedding   vector(1024)
);

CREATE TABLE IF NOT EXISTS skill (
    id          TEXT PRIMARY KEY,         -- 'skl_004567'
    name_en     TEXT NOT NULL,
    description TEXT,
    kind        TEXT NOT NULL CHECK (kind IN ('knowledge', 'skill', 'tool', 'attitude')),
    embedding   vector(1024)
);

-- Every label an occupation or skill is known by, per language and per source.
CREATE TABLE IF NOT EXISTS alias (
    id          BIGSERIAL PRIMARY KEY,
    target_type TEXT NOT NULL CHECK (target_type IN ('occupation', 'skill')),
    target_id   TEXT NOT NULL,
    lang        TEXT NOT NULL,
    label       TEXT NOT NULL,
    source      TEXT NOT NULL,
    source_code TEXT,
    UNIQUE (target_type, target_id, lang, label, source)
);
CREATE INDEX IF NOT EXISTS alias_label_idx ON alias (lower(label));

CREATE TABLE IF NOT EXISTS occupation_skill (
    occupation_id TEXT NOT NULL REFERENCES occupation (id),
    skill_id      TEXT NOT NULL REFERENCES skill (id),
    weight        REAL NOT NULL CHECK (weight >= 0 AND weight <= 1),
    relation      TEXT NOT NULL CHECK (relation IN ('essential', 'optional')),
    source        TEXT NOT NULL,
    PRIMARY KEY (occupation_id, skill_id, source)
);

CREATE TABLE IF NOT EXISTS app_user (
    id         UUID PRIMARY KEY,
    email      TEXT UNIQUE NOT NULL,
    nickname   TEXT NOT NULL,
    locale     TEXT NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_document (
    id            UUID PRIMARY KEY,
    user_id       UUID NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    kind          TEXT NOT NULL CHECK (kind IN ('resume', 'kpi', 'output', 'work_description',
                                               'interview', 'job_description', 'work_log')),
    lang          TEXT,
    text_redacted TEXT NOT NULL,
    file_key      TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS statement (
    id          UUID PRIMARY KEY,
    document_id UUID NOT NULL REFERENCES user_document (id) ON DELETE CASCADE,
    action      TEXT NOT NULL,
    object      TEXT,
    tools       TEXT[],
    period      TEXT,
    outcome     TEXT
);

CREATE TABLE IF NOT EXISTS evidence (
    id           UUID PRIMARY KEY,
    statement_id UUID NOT NULL REFERENCES statement (id) ON DELETE CASCADE,
    skill_id     TEXT NOT NULL REFERENCES skill (id),
    confidence   REAL NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    weight       REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS profile (
    user_id        UUID PRIMARY KEY REFERENCES app_user (id) ON DELETE CASCADE,
    occupations    JSONB NOT NULL,        -- [{"id": "occ_...", "share": 0.45}, ...]
    skills         JSONB NOT NULL,
    career_years   REAL,
    caricature_key TEXT,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pin (
    user_id    UUID PRIMARY KEY REFERENCES app_user (id) ON DELETE CASCADE,
    x          DOUBLE PRECISION NOT NULL,
    y          DOUBLE PRECISION NOT NULL,
    color      TEXT NOT NULL,
    is_public  BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contribution (
    id         BIGSERIAL PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('alias_added', 'link_strengthened', 'new_candidate')),
    target_id  TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Reports people chose to share by link, and the files they agreed to keep with them.
CREATE TABLE IF NOT EXISTS shared_report (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report     JSONB NOT NULL,
    lang       TEXT NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shared_file (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id  UUID NOT NULL REFERENCES shared_report (id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,
    filename   TEXT NOT NULL,
    content    BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Supabase serves the public schema over its REST API. Row level security with
-- no policies keeps personal tables reachable only through the database connection.
ALTER TABLE app_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_document ENABLE ROW LEVEL SECURITY;
ALTER TABLE statement ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE pin ENABLE ROW LEVEL SECURITY;
ALTER TABLE contribution ENABLE ROW LEVEL SECURITY;
ALTER TABLE shared_report ENABLE ROW LEVEL SECURITY;
ALTER TABLE shared_file ENABLE ROW LEVEL SECURITY;

-- Lets the browser that created a shared report delete it later ("delete my data").
ALTER TABLE shared_report ADD COLUMN IF NOT EXISTS delete_token TEXT;

-- Daily use per visitor (a hash of the network address, never the address
-- itself). Limits the paid analysis while the site is open without a code.
CREATE TABLE IF NOT EXISTS usage_count (
    day     DATE NOT NULL DEFAULT current_date,
    kind    TEXT NOT NULL,
    visitor TEXT NOT NULL,
    uses    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, kind, visitor)
);
ALTER TABLE usage_count ENABLE ROW LEVEL SECURITY;

-- The mind map built on top of the unified tables (pipeline: mapbuild.py).
-- These tables always hold the current version; older versions are kept as
-- snapshot files (GitHub releases named map-vN) and can be published again.

-- One row per published version of the map.
CREATE TABLE IF NOT EXISTS map_version (
    version      INTEGER PRIMARY KEY,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    built_at     TIMESTAMPTZ,
    content_hash TEXT NOT NULL,           -- sha256 of the snapshot's tables
    git_sha      TEXT,                    -- the code that built it
    sources      JSONB NOT NULL,          -- {"esco": "1.2.1", "onet": "31.1"}
    params       JSONB NOT NULL,          -- thresholds and the vector model used
    counts       JSONB NOT NULL,          -- rows per table
    changes      JSONB NOT NULL,          -- what changed against the version before
    note         TEXT,
    is_current   BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX IF NOT EXISTS map_version_current_idx ON map_version (is_current) WHERE is_current;

-- Upper levels of the skill side of the map: ESCO's skill groups, and O*NET's
-- software categories under them.
CREATE TABLE IF NOT EXISTS skill_group (
    id          TEXT PRIMARY KEY,         -- 'sgrp_S1.2', 'sgrp_onet_spreadsheet_software'
    name_en     TEXT NOT NULL,
    description TEXT,
    code        TEXT,                     -- the ESCO group code, if any
    parent_id   TEXT,
    source      TEXT NOT NULL
);
ALTER TABLE skill ADD COLUMN IF NOT EXISTS group_id TEXT;  -- the skill's main group

-- Connections of the map. kind 'broader' points from a skill to a parent (a skill
-- group or a broader skill). 'skill_related' and 'occupation_related' have no
-- direction and are stored once, with from_id < to_id.
CREATE TABLE IF NOT EXISTS map_edge (
    kind    TEXT NOT NULL CHECK (kind IN ('broader', 'skill_related', 'occupation_related')),
    from_id TEXT NOT NULL,
    to_id   TEXT NOT NULL,
    weight  REAL NOT NULL CHECK (weight >= 0 AND weight <= 1),
    sources TEXT NOT NULL,                -- what the edge rests on, joined by '+': 'esco+together'
    PRIMARY KEY (kind, from_id, to_id)
);
CREATE INDEX IF NOT EXISTS map_edge_to_idx ON map_edge (kind, to_id);

-- Which source skills were merged into another skill as duplicates, and why.
CREATE TABLE IF NOT EXISTS skill_merge (
    source      TEXT NOT NULL,
    source_code TEXT NOT NULL,
    name        TEXT NOT NULL,
    skill_id    TEXT NOT NULL,
    method      TEXT NOT NULL,            -- 'name' | 'label' | 'meaning'
    score       REAL NOT NULL,
    PRIMARY KEY (source, source_code)
);

-- Text vectors already computed, so a rebuild only computes the new ones.
CREATE TABLE IF NOT EXISTS text_vector (
    model     TEXT NOT NULL,
    text_hash TEXT NOT NULL,
    vector    BYTEA NOT NULL,             -- float16 values
    PRIMARY KEY (model, text_hash)
);

ALTER TABLE map_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE text_vector ENABLE ROW LEVEL SECURITY;

-- One row per analysis run: how the method behaved (ids, counts, weights, timings),
-- kept to improve it. It holds the person's wording (statements, titles, reasons) only when
-- they agreed to that (has_text); delete_token then lets their browser delete the row.
-- See Trace in web/lib/analyze.ts.
CREATE TABLE IF NOT EXISTS analysis_log (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    method_version TEXT NOT NULL,
    outcome        TEXT NOT NULL,           -- 'ok' or the failure reason shown to the visitor
    duration_ms    INTEGER NOT NULL,
    input_tokens   INTEGER NOT NULL,
    output_tokens  INTEGER NOT NULL,
    trace          JSONB NOT NULL
);
ALTER TABLE analysis_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_log ADD COLUMN IF NOT EXISTS has_text BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE analysis_log ADD COLUMN IF NOT EXISTS delete_token TEXT;

-- One row per filled-in follow-up survey: for each skill the level the documents
-- suggested, the level the person chose and the level shown afterwards; for each
-- occupation the share before and after. Ids and numbers only, no wording, and
-- nothing that links it to a person or to an analysis. See summary() in web/lib/survey.ts.
CREATE TABLE IF NOT EXISTS survey_response (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    survey_version TEXT NOT NULL,
    lang           TEXT NOT NULL,
    answers        JSONB NOT NULL
);
ALTER TABLE survey_response ENABLE ROW LEVEL SECURITY;

-- The full map: where each skill sits (occupations already have map_x and map_y).
-- Filled by the pipeline (layout.py), from 0 to 1000 on both axes.
ALTER TABLE skill ADD COLUMN IF NOT EXISTS map_x DOUBLE PRECISION;
ALTER TABLE skill ADD COLUMN IF NOT EXISTS map_y DOUBLE PRECISION;

-- Pins people put on the full map. There are no accounts: a pin stands on its own.
-- Everyone can see x, y, color and card. birth_date and gender are hidden, given
-- only if the person chose to, and used only to help them find their own pin again.
-- code_hash is the hash of the short code shown once to the person who made the pin;
-- with the code they can find or delete it. The code is never part of a link.
CREATE TABLE IF NOT EXISTS map_pin (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    x           DOUBLE PRECISION NOT NULL,
    y           DOUBLE PRECISION NOT NULL,
    color       TEXT NOT NULL CHECK (color ~ '^#[0-9a-f]{6}$'),
    lang        TEXT NOT NULL DEFAULT 'en',
    card        JSONB NOT NULL,           -- see PinCard in web/lib/pins.ts
    map_version INTEGER,                  -- the map version the place was computed on
    code_hash   TEXT NOT NULL,
    birth_date  TEXT CHECK (birth_date ~ '^[0-9]{8}$'),
    gender      TEXT NOT NULL DEFAULT 'NO_INFO' CHECK (gender IN ('MALE', 'FEMALE', 'NO_INFO'))
);
CREATE INDEX IF NOT EXISTS map_pin_code_idx ON map_pin (code_hash);
CREATE INDEX IF NOT EXISTS map_pin_birth_idx ON map_pin (birth_date, gender) WHERE birth_date IS NOT NULL;
ALTER TABLE map_pin ENABLE ROW LEVEL SECURITY;

-- Job postings (pipeline: postings.py). The database holds counts per source and
-- month only; the postings themselves are kept as monthly files (release assets).
-- Ids point at occupation and skill without a foreign key, so that publishing a new
-- map version is not held up by them.

-- One row per collected month of a source.
CREATE TABLE IF NOT EXISTS posting_batch (
    source          TEXT NOT NULL,            -- 'usajobs', ...
    month           DATE NOT NULL,            -- first day of the month the postings opened in
    postings        INTEGER NOT NULL,
    with_occupation INTEGER NOT NULL,         -- postings whose title named an occupation
    with_skills     INTEGER NOT NULL,         -- postings whose text mentioned a skill
    archive         TEXT NOT NULL,            -- the monthly file the counts were made from
    content_hash    TEXT NOT NULL,            -- sha256 of that file
    method          TEXT NOT NULL,            -- version of the matching rules
    counted_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (source, month)
);

-- Every job title seen, and the occupation it was matched to (if any): the titles
-- employers really use, as candidates for new labels of an occupation.
CREATE TABLE IF NOT EXISTS posting_title (
    source        TEXT NOT NULL,
    month         DATE NOT NULL,
    title_key     TEXT NOT NULL,              -- the title in lower case without punctuation
    title         TEXT NOT NULL,              -- as most often written
    postings      INTEGER NOT NULL,
    occupation_id TEXT,
    match         TEXT,                       -- 'label' (a known label) | 'series' (the posting's occupational series) | 'meaning' (closest name)
    score         REAL,
    PRIMARY KEY (source, month, title_key)
);
CREATE INDEX IF NOT EXISTS posting_title_occupation_idx ON posting_title (occupation_id);

CREATE TABLE IF NOT EXISTS posting_occupation (
    source        TEXT NOT NULL,
    month         DATE NOT NULL,
    occupation_id TEXT NOT NULL,
    postings      INTEGER NOT NULL,
    PRIMARY KEY (source, month, occupation_id)
);

-- How many postings of an occupation mentioned a skill. occupation_id is '' for
-- postings whose title matched no occupation.
CREATE TABLE IF NOT EXISTS posting_skill (
    source        TEXT NOT NULL,
    month         DATE NOT NULL,
    occupation_id TEXT NOT NULL,
    skill_id      TEXT NOT NULL,
    postings      INTEGER NOT NULL,
    PRIMARY KEY (source, month, occupation_id, skill_id)
);
CREATE INDEX IF NOT EXISTS posting_skill_skill_idx ON posting_skill (skill_id);

ALTER TABLE posting_batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE posting_title ENABLE ROW LEVEL SECURITY;
ALTER TABLE posting_occupation ENABLE ROW LEVEL SECURITY;
ALTER TABLE posting_skill ENABLE ROW LEVEL SECURITY;

-- Over all collected months: the share of an occupation's postings that mention a skill.
CREATE OR REPLACE VIEW occupation_skill_demand WITH (security_invoker = true) AS
SELECT s.occupation_id, s.skill_id, sum(s.postings)::int AS postings, o.postings AS occupation_postings,
       round(sum(s.postings)::numeric / o.postings, 4) AS share
FROM posting_skill s
JOIN (SELECT occupation_id, sum(postings)::int AS postings FROM posting_occupation GROUP BY 1) o USING (occupation_id)
GROUP BY s.occupation_id, s.skill_id, o.postings;

-- What MYJOB has learned from real careers, on top of the reference map: how often
-- each occupation, skill and occupation-to-skill link was shown by an analysis, and
-- how much career time stands behind it. Ids and numbers only: no wording, nothing
-- that links a count to a person or to one analysis, so a count cannot be taken back.
-- Each successful analysis adds to these in one transaction and the report shows the
-- person's part ("my contribution to the data"). See web/lib/contribution.ts.
-- No foreign keys: the map tables are rebuilt weekly and these must survive that.
CREATE TABLE IF NOT EXISTS data_total (
    id         BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),   -- a single row
    analyses   INTEGER NOT NULL DEFAULT 0,
    statements INTEGER NOT NULL DEFAULT 0,
    years      DOUBLE PRECISION NOT NULL DEFAULT 0
);
ALTER TABLE data_total ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS data_occupation (
    occupation_id TEXT PRIMARY KEY,
    analyses      INTEGER NOT NULL DEFAULT 0,
    years         DOUBLE PRECISION NOT NULL DEFAULT 0
);
ALTER TABLE data_occupation ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS data_skill (
    skill_id   TEXT PRIMARY KEY,
    analyses   INTEGER NOT NULL DEFAULT 0,
    statements INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE data_skill ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS data_link (
    occupation_id TEXT NOT NULL,
    skill_id      TEXT NOT NULL,
    analyses      INTEGER NOT NULL DEFAULT 0,
    statements    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (occupation_id, skill_id)
);
ALTER TABLE data_link ENABLE ROW LEVEL SECURITY;

-- The waiting line for analyses once the site's daily limit is used up (web/lib/queue.ts).
-- No accounts: the person holds a private ticket (id + secret); only a hash of the
-- secret is kept. Documents wait encrypted with a key that is not in the database and
-- are deleted as soon as the analysis has run; results are deleted after 30 days.
CREATE TABLE IF NOT EXISTS analysis_queue (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seq         BIGSERIAL UNIQUE,                 -- order in line
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    token_hash  TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'waiting',  -- waiting, running, done, failed
    lang        TEXT NOT NULL DEFAULT 'en',
    improve     BOOLEAN NOT NULL DEFAULT false,
    documents   BYTEA,                            -- encrypted; NULL once run
    bytes       INTEGER NOT NULL DEFAULT 0,
    attempts    INTEGER NOT NULL DEFAULT 0,
    started_at  TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    result      JSONB                             -- {report, log} or {error, log}
);
-- Paid "skip the line" tickets go first (web/lib/pay.ts).
ALTER TABLE analysis_queue ADD COLUMN IF NOT EXISTS priority BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS analysis_queue_line ON analysis_queue (status, seq);
ALTER TABLE analysis_queue ENABLE ROW LEVEL SECURITY;

-- One row per day (UTC) about the line, for deciding whether to raise the daily limit:
-- how many joined, the longest it got, how many were run, failed or turned away
-- because it was full, and the total minutes people waited (divide by processed).
CREATE TABLE IF NOT EXISTS queue_day (
    day          DATE PRIMARY KEY,
    joined       INTEGER NOT NULL DEFAULT 0,
    peak_waiting INTEGER NOT NULL DEFAULT 0,
    processed    INTEGER NOT NULL DEFAULT 0,
    failed       INTEGER NOT NULL DEFAULT 0,
    turned_away  INTEGER NOT NULL DEFAULT 0,
    wait_minutes BIGINT NOT NULL DEFAULT 0
);
ALTER TABLE queue_day ENABLE ROW LEVEL SECURITY;

-- Paid checkouts (Polar) that moved a queued analysis to the front. A checkout is
-- used once; the row stays after the queue ticket is gone, for the owner's records.
-- No personal data: Polar keeps the buyer's details as the seller of record.
CREATE TABLE IF NOT EXISTS paid_order (
    checkout_id TEXT PRIMARY KEY,
    queue_id    UUID NOT NULL,
    amount      INTEGER,                          -- in cents, as Polar reports it
    currency    TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE paid_order ENABLE ROW LEVEL SECURITY;

-- Asked to be emailed when the result is ready: the address and the ticket's secret,
-- encrypted like the documents and deleted as soon as the email is sent.
ALTER TABLE analysis_queue ADD COLUMN IF NOT EXISTS notify BYTEA;
