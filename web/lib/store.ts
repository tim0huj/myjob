import { randomBytes } from "node:crypto";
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
    // ISCO groups are in the same table (ids "isco_..."); only real occupations are candidates.
    const rows = await this.sql`
      SELECT occupation_id FROM search_occupations(${text}, ${n + 5})
      WHERE occupation_id NOT LIKE 'isco\_%' LIMIT ${n}`;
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

  async occupationGroups(occupationIds: string[]) {
    const rows = await this.sql`
      SELECT o.id, g.name_en FROM occupation o
      JOIN occupation g ON g.id = 'isco_' || left(o.isco_code, 2)
      WHERE o.id = ANY(${occupationIds})`;
    return new Map(rows.map((row) => [row.id as string, row.name_en as string]));
  }

  // Keeps the record of one analysis (see Trace in lib/analyze.ts). A record that holds the
  // person's wording gets a token, so the browser that made it can delete it later.
  async saveLog(log: {
    method: string;
    outcome: string;
    ms: number;
    inputTokens: number;
    outputTokens: number;
    trace: object;
    hasText: boolean;
  }) {
    const token = log.hasText ? randomBytes(24).toString("base64url") : null;
    const [row] = await this.sql`
      INSERT INTO analysis_log (method_version, outcome, duration_ms, input_tokens, output_tokens, trace, has_text, delete_token)
      VALUES (${log.method}, ${log.outcome}, ${log.ms}, ${log.inputTokens}, ${log.outputTokens},
              ${this.sql.json(log.trace as postgres.JSONValue)}, ${log.hasText}, ${token})
      RETURNING id`;
    return token ? { id: row.id as string, token } : null;
  }

  async deleteLog(id: string, token: string) {
    const rows = await this.sql`DELETE FROM analysis_log WHERE id = ${id} AND delete_token = ${token} RETURNING id`;
    return rows.length > 0;
  }
}
