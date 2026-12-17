import { cacheLife } from "next/cache";
import postgres from "postgres";

export type MapStats = { occupations: number; skills: number; aliases: number; links: number };

// Counted on 2026-12-17; shown when the database cannot be asked.
const COUNTED: MapStats = { occupations: 3900, skills: 22700, aliases: 186295, links: 227504 };

// How much the occupation and skill map holds right now.
export async function mapStats(): Promise<MapStats> {
  "use cache";
  cacheLife("hours");
  if (!process.env.DATABASE_URL) return COUNTED;
  const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 8 });
  try {
    const [row] = await sql`
      SELECT (SELECT count(*) FROM occupation)::int AS occupations,
             (SELECT count(*) FROM skill)::int AS skills,
             (SELECT count(*) FROM alias)::int AS aliases,
             (SELECT count(*) FROM occupation_skill)::int AS links`;
    return row.occupations > 0 ? (row as unknown as MapStats) : COUNTED;
  } catch (error) {
    console.error("map stats failed", error);
    return COUNTED;
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}
