// Reads what lib/radar.ts needs: the monthly posting counts and the pins.
import { cacheLife } from "next/cache";
import postgres from "postgres";
import { radar, type Radar } from "./radar";
import type { PinCard } from "./pins";

const month = (value: Date | string) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10));

// The same for everyone and the counts change once a week, so it is cached.
export async function radarData(): Promise<Radar> {
  "use cache";
  cacheLife("hours");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });
  try {
    const months = await sql`
      SELECT month, sum(postings)::int AS postings, sum(with_occupation)::int AS with_occupation, sum(with_skills)::int AS with_skills
      FROM posting_batch GROUP BY month ORDER BY month DESC LIMIT 2`;
    const picked = months.map((row) => row.month as Date);
    const occupations = picked.length
      ? await sql`
          SELECT p.month, p.occupation_id AS id, o.name_en AS name, o.isco_code AS isco, sum(p.postings)::int AS postings
          FROM posting_occupation p JOIN occupation o ON o.id = p.occupation_id
          WHERE p.month = ANY(${picked}) GROUP BY 1, 2, 3, 4`
      : [];
    const skills = picked.length
      ? await sql`
          SELECT p.month, p.skill_id AS id, s.name_en AS name, sum(p.postings)::int AS postings
          FROM posting_skill p JOIN skill s ON s.id = p.skill_id
          WHERE p.month = ANY(${picked}) GROUP BY 1, 2, 3`
      : [];
    const pinRows = await sql`SELECT created_at, card FROM map_pin`;
    const top = pinRows.map((row) => (row.card as PinCard).occupations?.[0]?.id ?? null);
    const ids = [...new Set(top.filter((id): id is string => Boolean(id)))];
    const codes = ids.length ? await sql`SELECT id, isco_code FROM occupation WHERE id = ANY(${ids})` : [];
    const isco = new Map(codes.map((row) => [row.id as string, (row.isco_code as string | null) ?? null]));

    return radar({
      months: months.map((row) => ({
        month: month(row.month),
        postings: Number(row.postings),
        with_occupation: Number(row.with_occupation),
        with_skills: Number(row.with_skills),
      })),
      occupations: occupations.map((row) => ({ month: month(row.month), id: row.id, name: row.name, isco: row.isco ?? null, postings: Number(row.postings) })),
      skills: skills.map((row) => ({ month: month(row.month), id: row.id, name: row.name, postings: Number(row.postings) })),
      pins: pinRows.map((row, index) => ({ created_at: new Date(row.created_at as Date).toISOString(), isco: top[index] ? (isco.get(top[index]!) ?? null) : null })),
      now: new Date(),
    });
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}
