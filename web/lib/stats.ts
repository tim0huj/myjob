import { cacheLife } from "next/cache";
import postgres from "postgres";
import { occupationBucket, skillBucket, split, type MapAiSplit } from "./statsAi";

export type MapStats = { occupations: number; skills: number; aliases: number; links: number; ai: MapAiSplit };

// Counted from map-v4 on 2026-12-24 (AI split with AI_IMPACT_VERSION 2026-12-22.1); shown when the database cannot be asked.
const COUNTED: MapStats = {
  occupations: 3900,
  skills: 22627,
  aliases: 186295,
  links: 227504,
  ai: {
    occupations: { risk: 217, reorganize: 1303, grow: 138, steady: 2161, none: 81 },
    skills: { risk: 964, reorganize: 17996, grow: 1808, steady: 1859, none: 0 },
    aliases: { risk: 8466, reorganize: 100723, grow: 14301, steady: 59921, none: 2884 },
    links: { risk: 13735, reorganize: 104329, grow: 10865, steady: 97831, none: 744 },
  },
};

type Coded = { isco_code: string | null; n: number };

// How much the occupation and skill map holds right now, and how it splits by AI impact.
export async function mapStats(): Promise<MapStats> {
  "use cache";
  cacheLife("hours");
  if (!process.env.DATABASE_URL) return COUNTED;
  const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 8 });
  try {
    const occupations = await sql<Coded[]>`SELECT isco_code, count(*)::int AS n FROM occupation GROUP BY isco_code`;
    if (occupations.length === 0) return COUNTED;
    const skills = await sql<{ name_en: string }[]>`SELECT name_en FROM skill`;
    const links = await sql<Coded[]>`
      SELECT o.isco_code, count(*)::int AS n FROM occupation_skill os JOIN occupation o ON o.id = os.occupation_id GROUP BY o.isco_code`;
    const aliasOccupations = await sql<Coded[]>`
      SELECT o.isco_code, count(*)::int AS n FROM alias a LEFT JOIN occupation o ON o.id = a.target_id
      WHERE a.target_type = 'occupation' GROUP BY o.isco_code`;
    const aliasSkills = await sql<{ name_en: string | null; n: number }[]>`
      SELECT s.name_en, count(*)::int AS n FROM alias a LEFT JOIN skill s ON s.id = a.target_id
      WHERE a.target_type = 'skill' GROUP BY s.name_en`;

    const byCode = (row: Coded) => occupationBucket(row.isco_code);
    const n = (row: { n: number }) => row.n;
    const aliases = split(aliasOccupations, byCode, n);
    for (const row of aliasSkills) aliases[row.name_en ? skillBucket(row.name_en) : "none"] += row.n;
    const ai: MapAiSplit = {
      occupations: split(occupations, byCode, n),
      skills: split(skills, (row) => skillBucket(row.name_en)),
      aliases,
      links: split(links, byCode, n),
    };
    const total = (part: keyof MapAiSplit) => Object.values(ai[part]).reduce((sum, value) => sum + value, 0);
    return { occupations: total("occupations"), skills: total("skills"), aliases: total("aliases"), links: total("links"), ai };
  } catch (error) {
    console.error("map stats failed", error);
    return COUNTED;
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}
