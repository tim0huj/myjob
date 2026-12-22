-- Text search over the unified map: finds the skills or occupations whose labels
-- appear, exactly or nearly, inside a piece of free text such as one work statement.
-- Uses trigram word similarity, so it needs no embedding model and tolerates typos.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS alias_label_trgm_idx ON alias USING gin (label gin_trgm_ops);

-- score: 1.0 when a label appears word for word in the text; labels below 0.5 are not returned.
CREATE OR REPLACE FUNCTION search_labels(kind_of_target text, q text, n int DEFAULT 20)
RETURNS TABLE (target_id text, matched_label text, source text, score real)
LANGUAGE sql STABLE AS $$
    SELECT m.target_id, m.label, m.source, m.score
    FROM (
        SELECT DISTINCT ON (a.target_id)
               a.target_id, a.label, a.source, strict_word_similarity(a.label, q) AS score
        FROM alias a
        WHERE a.target_type = kind_of_target AND a.label <<% q
        ORDER BY a.target_id, strict_word_similarity(a.label, q) DESC, length(a.label) DESC
    ) m
    ORDER BY m.score DESC, length(m.label) DESC, m.target_id
    LIMIT n
$$;

CREATE OR REPLACE FUNCTION search_skills(q text, n int DEFAULT 20)
RETURNS TABLE (skill_id text, name_en text, kind text, matched_label text, score real)
LANGUAGE sql STABLE AS $$
    SELECT s.id, s.name_en, s.kind, m.matched_label, m.score
    FROM search_labels('skill', q, n) m JOIN skill s ON s.id = m.target_id
    ORDER BY m.score DESC, length(m.matched_label) DESC, s.id
$$;

CREATE OR REPLACE FUNCTION search_occupations(q text, n int DEFAULT 20)
RETURNS TABLE (occupation_id text, name_en text, isco_code text, matched_label text, score real)
LANGUAGE sql STABLE AS $$
    SELECT o.id, o.name_en, o.isco_code, m.matched_label, m.score
    FROM search_labels('occupation', q, n) m JOIN occupation o ON o.id = m.target_id
    ORDER BY m.score DESC, length(m.matched_label) DESC, o.id
$$;

-- Version 2 of the same search, about 15 times faster (2026-12-22, see docs/skills.md).
-- Version 1 compares every alias of the kind with the whole text (a full scan: about 3 s
-- of database time per work statement, and the database runs only about two at once).
-- Version 2 first keeps the aliases that share at least one word stem with the text,
-- through a full-text index, and only scores those, with the same score and order.
-- On 40 test statements it returned 98.9% of the same skills (occupation titles: 100%);
-- what it misses are labels that only share letters, not a word ("reportage" for "report").
CREATE INDEX IF NOT EXISTS alias_label_fts_idx ON alias USING gin (to_tsvector('english', label));

CREATE OR REPLACE FUNCTION search_labels_v2(kind_of_target text, q text, n int DEFAULT 20)
RETURNS TABLE (target_id text, matched_label text, source text, score real)
LANGUAGE sql STABLE AS $$
    WITH words AS (
        -- Every word stem of the text, joined with OR; NULL when the text has none.
        SELECT nullif(replace(strip(to_tsvector('english', q))::text, ' ', ' | '), '')::tsquery AS query
    )
    SELECT m.target_id, m.label, m.source, m.score
    FROM (
        SELECT DISTINCT ON (a.target_id)
               a.target_id, a.label, a.source, strict_word_similarity(a.label, q) AS score
        FROM alias a, words w
        WHERE a.target_type = kind_of_target
          AND to_tsvector('english', a.label) @@ w.query
          AND a.label <<% q
        ORDER BY a.target_id, strict_word_similarity(a.label, q) DESC, length(a.label) DESC
    ) m
    ORDER BY m.score DESC, length(m.label) DESC, m.target_id
    LIMIT n
$$;

CREATE OR REPLACE FUNCTION search_skills_v2(q text, n int DEFAULT 20)
RETURNS TABLE (skill_id text, name_en text, kind text, matched_label text, score real)
LANGUAGE sql STABLE AS $$
    SELECT s.id, s.name_en, s.kind, m.matched_label, m.score
    FROM search_labels_v2('skill', q, n) m JOIN skill s ON s.id = m.target_id
    ORDER BY m.score DESC, length(m.matched_label) DESC, s.id
$$;

CREATE OR REPLACE FUNCTION search_occupations_v2(q text, n int DEFAULT 20)
RETURNS TABLE (occupation_id text, name_en text, isco_code text, matched_label text, score real)
LANGUAGE sql STABLE AS $$
    SELECT o.id, o.name_en, o.isco_code, m.matched_label, m.score
    FROM search_labels_v2('occupation', q, n) m JOIN occupation o ON o.id = m.target_id
    ORDER BY m.score DESC, length(m.matched_label) DESC, o.id
$$;
