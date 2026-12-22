// The 10-second check (/jobs): what the map says about one occupation, read as if it were
// a whole career, so that the AI cards of the report can show it. Nothing is sent to a model.
import { cacheLife } from "next/cache";
import postgres from "postgres";
import type { Report } from "@/app/report";
import { findOccupations, insightsFor, type AiPaths } from "./insightsStore";
import { findKo } from "./koOccupations";
import { koGroup, koOccupation, searchKo, withKo } from "./koNames";

// How many of the occupation's skills stand for it on the page, and how many feed job fit.
export const JOB_TOP_SKILLS = 7;
export const JOB_PROFILE_SKILLS = 30;
// Years of career the page assumes, so that experience counts as full.
const ASSUMED_YEARS = 5;

export type Job = {
  id: string;
  name: string; // English name from the map
  ko?: string; // Korean name, where lib/koNames.ts has one
  group_ko?: string;
  description: string;
  isco?: string;
  group?: string;
  report: Report;
};

const connect = () => postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });

export async function job(id: string): Promise<Job | null> {
  "use cache";
  cacheLife("days");
  if (!process.env.DATABASE_URL || !/^occ_\d+$/.test(id)) return null;
  const sql = connect();
  try {
    const [row] = await sql`
      SELECT o.id, o.name_en, o.description, o.isco_code, g.name_en AS group_name
      FROM occupation o LEFT JOIN occupation g ON g.id = 'isco_' || left(o.isco_code, 2)
      WHERE o.id = ${id}`;
    if (!row) return null;
    const skills = await sql`
      SELECT s.id, s.name_en, max(os.weight) AS weight, bool_or(os.relation = 'essential') AS essential
      FROM occupation_skill os JOIN skill s ON s.id = os.skill_id
      WHERE os.occupation_id = ${id}
      GROUP BY s.id, s.name_en
      ORDER BY bool_or(os.relation = 'essential') DESC, max(os.weight) DESC, s.id
      LIMIT ${JOB_PROFILE_SKILLS}`;
    const weight = (skill: (typeof skills)[number]) => Number(skill.weight) * (skill.essential ? 1 : 0.6);
    const total = skills.reduce((sum, skill) => sum + weight(skill), 0) || 1;
    const shares = skills.map((skill) => ({ id: skill.id as string, name: skill.name_en as string, share: weight(skill) / total }));
    const top = shares.slice(0, JOB_TOP_SKILLS);
    const topTotal = top.reduce((sum, skill) => sum + skill.share, 0) || 1;
    const isco = (row.isco_code as string | null) ?? undefined;
    const report: Report = withKo({
      job_titles: [row.name_en],
      statements: 0,
      matched_statements: 0,
      occupations: [
        {
          id: row.id,
          name: row.name_en,
          share: 1,
          evidence: [],
          years: ASSUMED_YEARS,
          ...(isco ? { isco } : {}),
          ...(row.group_name ? { group: row.group_name } : {}),
        },
      ],
      other_occupations: 0,
      skills: top.map((skill) => ({ ...skill, share: skill.share / topTotal, evidence: [] })),
      skill_profile: shares,
    });
    return {
      id: row.id,
      name: row.name_en,
      ...(koOccupation(row.id) ? { ko: koOccupation(row.id) } : {}),
      ...(koGroup(isco) ? { group_ko: koGroup(isco) } : {}),
      description: row.description ?? "",
      ...(isco ? { isco } : {}),
      ...(row.group_name ? { group: row.group_name } : {}),
      report,
    };
  } catch (error) {
    console.error("job page failed", error);
    return null;
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

// Where people in this occupation could go, toward work AI weighs on less (lib/aiPaths.ts).
export async function jobPaths(id: string): Promise<AiPaths | null> {
  "use cache";
  cacheLife("days");
  const found = await job(id);
  if (!found) return null;
  try {
    return (await insightsFor(found.report, null, [])).ai;
  } catch (error) {
    console.error("job paths failed", error);
    return null;
  }
}

export type JobHit = { id: string; name: string; ko?: string };

// Korean names first (they cover the titles people type most), then the map's English names and aliases.
export async function searchJobs(query: string, limit = 12): Promise<JobHit[]> {
  const q = query.trim().slice(0, 60);
  if (!q) return [];
  const hits: JobHit[] = findKo(q, limit).map((entry) => ({ id: entry.id, name: entry.en, ko: entry.ko }));
  for (const found of searchKo(q, limit)) if (!hits.some((hit) => hit.id === found.id)) hits.push(found);
  if (/[a-z]/i.test(q) && process.env.DATABASE_URL) {
    try {
      for (const found of await findOccupations(q, limit)) {
        if (!hits.some((hit) => hit.id === found.id)) hits.push({ ...found, ...(koOccupation(found.id) ? { ko: koOccupation(found.id) } : {}) });
      }
    } catch (error) {
      console.error("job search failed", error);
    }
  }
  return hits.slice(0, limit);
}

// Every occupation with a page, for the sitemap.
export async function jobIds(): Promise<string[]> {
  "use cache";
  cacheLife("days");
  if (!process.env.DATABASE_URL) return [];
  const sql = connect();
  try {
    const rows = await sql`SELECT id FROM occupation WHERE id LIKE 'occ\_%' ORDER BY id`;
    return rows.map((row) => row.id as string);
  } catch (error) {
    console.error("job ids failed", error);
    return [];
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

// The AI career paths of a finished report (samples and shared reports), worked out once a day.
export async function reportPaths(report: Report): Promise<AiPaths | null> {
  "use cache";
  cacheLife("days");
  if (!process.env.DATABASE_URL) return null;
  try {
    return (await insightsFor(report, null, [])).ai;
  } catch (error) {
    console.error("report paths failed", error);
    return null;
  }
}
