import postgres from "postgres";
import type { SkillCandidate, Store } from "./analyze";

// Reads the unified map through the functions in db/search.sql.
export class PostgresStore implements Store {
  private sql: postgres.Sql;

  constructor(url: string) {
    // prepare: false keeps it working behind a transaction-mode pooler too.
    this.sql = postgres(url, { max: 4, prepare: false, idle_timeout: 5, connect_timeout: 15 });
  }

  // Fails fast when the connection settings are wrong, before any paid work starts.
  async ping() {
    await this.sql`SELECT 1`;
  }

  close() {
    return this.sql.end({ timeout: 5 });
  }

  async searchSkills(text: string, n: number): Promise<SkillCandidate[]> {
    const rows = await this.sql`SELECT skill_id, name_en, kind FROM search_skills(${text}, ${n})`;
    return rows.map((row) => ({ skillId: row.skill_id, name: row.name_en, kind: row.kind }));
  }

  async searchOccupations(text: string, n: number): Promise<string[]> {
    const rows = await this.sql`SELECT occupation_id FROM search_occupations(${text}, ${n})`;
    return rows.map((row) => row.occupation_id);
  }

  async occupationsForSkills(skillIds: string[]) {
    const rows = await this.sql`
      SELECT occupation_id, skill_id, max(weight) AS weight FROM occupation_skill
      WHERE skill_id = ANY(${skillIds}) GROUP BY 1, 2`;
    const result = new Map<string, Map<string, number>>();
    for (const row of rows) {
      if (!result.has(row.occupation_id)) result.set(row.occupation_id, new Map());
      result.get(row.occupation_id)!.set(row.skill_id, Number(row.weight));
    }
    return result;
  }

  async occupationNames(occupationIds: string[]) {
    const rows = await this.sql`SELECT id, name_en FROM occupation WHERE id = ANY(${occupationIds})`;
    return new Map(rows.map((row) => [row.id as string, row.name_en as string]));
  }
}
