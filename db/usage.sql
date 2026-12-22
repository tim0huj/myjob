-- How the site's analyses perform: time and tokens per method version, and per skill
-- where the run recorded it (trace.ms, trace.usage; see web/lib/skills.ts).
-- Run by the workflow task "usage". Reads ids and numbers only.

\echo 'Runs per method version (successful runs only for time and tokens)'
SELECT method_version,
       count(*)                                                        AS runs,
       count(*) FILTER (WHERE outcome = 'ok')                          AS ok,
       min(created_at)::date                                           AS first,
       max(created_at)::date                                           AS last,
       round(avg(duration_ms) FILTER (WHERE outcome = 'ok') / 1000.0, 1) AS avg_s,
       round((percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE outcome = 'ok') / 1000.0)::numeric, 1) AS p50_s,
       round((percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE outcome = 'ok') / 1000.0)::numeric, 1) AS p90_s,
       round(avg(input_tokens) FILTER (WHERE outcome = 'ok'))          AS avg_in,
       round(avg(output_tokens) FILTER (WHERE outcome = 'ok'))         AS avg_out,
       round(avg((input_tokens * 4 + output_tokens * 20) / 1e6) FILTER (WHERE outcome = 'ok')::numeric, 4) AS avg_usd_list
FROM analysis_log
GROUP BY method_version
ORDER BY min(created_at);

\echo 'Outcomes'
SELECT outcome, count(*) FROM analysis_log GROUP BY 1 ORDER BY 2 DESC;

\echo 'Analyses per day (last 30 days): decides whether the 5-minute instruction cache gets hits'
SELECT created_at::date AS day, count(*) AS runs,
       round(avg(extract(epoch FROM gap)) / 60.0, 1) AS avg_minutes_since_previous
FROM (
    SELECT created_at, created_at - lag(created_at) OVER (ORDER BY created_at) AS gap
    FROM analysis_log
) t
WHERE created_at > now() - interval '30 days'
GROUP BY 1 ORDER BY 1;

\echo 'Share of analyses that started within 5 minutes of the previous one'
SELECT round(100.0 * avg((gap < interval '5 minutes')::int), 1) AS pct_within_5_min, count(*) AS runs
FROM (SELECT created_at - lag(created_at) OVER (ORDER BY created_at) AS gap FROM analysis_log) t
WHERE gap IS NOT NULL;

\echo 'Per step, where recorded: average milliseconds'
SELECT method_version, key AS step, count(*) AS runs, round(avg(value::numeric)) AS avg_ms
FROM analysis_log, jsonb_each_text(trace -> 'ms')
WHERE outcome = 'ok'
GROUP BY 1, 2 ORDER BY 1, 4 DESC;

\echo 'Per model skill, where recorded: average tokens'
SELECT method_version, key AS skill, count(*) AS runs,
       round(avg((value ->> 'input')::numeric))      AS avg_in,
       round(avg((value ->> 'cacheRead')::numeric))  AS avg_cache_read,
       round(avg((value ->> 'cacheWrite')::numeric)) AS avg_cache_write,
       round(avg((value ->> 'output')::numeric))     AS avg_out,
       round(avg((value ->> 'ms')::numeric))         AS avg_ms
FROM analysis_log, jsonb_each(trace -> 'usage')
WHERE outcome = 'ok'
GROUP BY 1, 2 ORDER BY 1, 2;

\echo 'Waiting line per day (UTC): joined, longest line, run, failed, turned away, average wait'
SELECT day, joined, peak_waiting, processed, failed, turned_away,
       round(wait_minutes::numeric / nullif(processed, 0) / 60, 1) AS avg_wait_hours
FROM queue_day
ORDER BY day DESC
LIMIT 60;

\echo 'Waiting line now'
SELECT count(*) FILTER (WHERE status = 'waiting') AS waiting,
       count(*) FILTER (WHERE status = 'running') AS running,
       min(created_at) FILTER (WHERE status = 'waiting') AS oldest_waiting_since
FROM analysis_queue;
