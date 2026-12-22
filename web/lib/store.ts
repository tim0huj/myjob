import { randomBytes } from "node:crypto";
import postgres from "postgres";
import type { SkillCandidate, Store } from "./analyze";
import type { Counted, Given } from "./contribution";

export const SEARCH_CONNECTIONS = 4;

// Reads the unified map through the functions in db/search.sql.
export class PostgresStore implements Store {
  private sql: postgres.Sql;

  // connections: how many queries may run at once (the catalogue searches run in parallel).
  constructor(url: string, connections = SEARCH_CONNECTIONS) {
    // prepare: false keeps it working behind a transaction-mode pooler too.
    this.sql = postgres(url, { max: connections, prepare: false, idle_timeout: 5, connect_timeout: 15 });
  }

  // Fails fast when the connection settings are wrong, before any paid work starts.
  async ping() {
    await this.sql`SELECT 1`;
  }

  close() {
    return this.sql.end({ timeout: 5 });
  }

  // The fast search (search_*_v2 in db/search.sql) until the database turns out not to
  // have it yet; then the original one, so the site keeps working before the SQL is applied.
  private fast = true;

  private async withFallback<T>(run: (fast: boolean) => Promise<T>): Promise<T> {
    if (!this.fast) return run(false);
    try {
      return await run(true);
    } catch (error) {
      if ((error as { code?: string }).code !== "42883") throw error; // 42883: no such function
      this.fast = false;
      return run(false);
    }
  }

  async searchSkills(text: string, n: number): Promise<SkillCandidate[]> {
    const rows = await this.withFallback((fast) =>
      fast
        ? this.sql`SELECT skill_id, name_en, kind FROM search_skills_v2(${text}, ${n})`
        : this.sql`SELECT skill_id, name_en, kind FROM search_skills(${text}, ${n})`,
    );
    return rows.map((row) => ({ skillId: row.skill_id, name: row.name_en, kind: row.kind }));
  }

  async searchOccupations(text: string, n: number): Promise<string[]> {
    // ISCO groups are in the same table (ids "isco_..."); only real occupations are candidates.
    const rows = await this.withFallback((fast) =>
      fast
        ? this.sql`
            SELECT occupation_id FROM search_occupations_v2(${text}, ${n + 5})
            WHERE occupation_id NOT LIKE 'isco\_%' LIMIT ${n}`
        : this.sql`
            SELECT occupation_id FROM search_occupations(${text}, ${n + 5})
            WHERE occupation_id NOT LIKE 'isco\_%' LIMIT ${n}`,
    );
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
      SELECT o.id, g.name_en, o.isco_code FROM occupation o
      JOIN occupation g ON g.id = 'isco_' || left(o.isco_code, 2)
      WHERE o.id = ANY(${occupationIds})`;
    return new Map(rows.map((row) => [row.id as string, { name: row.name_en as string, isco: row.isco_code as string }]));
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

  // Adds one analysis to the counts of real work seen (tables data_*; see lib/contribution.ts)
  // and answers with the totals as they stand afterwards. All or nothing.
  async addContribution(given: Given): Promise<Counted> {
    return this.sql.begin(async (tx) => {
      const [total] = await tx`
        INSERT INTO data_total (id, analyses, statements, years) VALUES (true, 1, ${given.statements}, ${given.years})
        ON CONFLICT (id) DO UPDATE SET analyses = data_total.analyses + 1,
          statements = data_total.statements + EXCLUDED.statements, years = data_total.years + EXCLUDED.years
        RETURNING analyses, statements, years`;
      const occupations = await tx`
        INSERT INTO data_occupation (occupation_id, analyses, years)
        SELECT id, 1, years FROM jsonb_to_recordset(${tx.json(given.occupations)}::jsonb) AS t(id text, years float8)
        ON CONFLICT (occupation_id) DO UPDATE SET analyses = data_occupation.analyses + 1,
          years = data_occupation.years + EXCLUDED.years
        RETURNING occupation_id, analyses, years`;
      const skills = await tx`
        INSERT INTO data_skill (skill_id, analyses, statements)
        SELECT id, 1, statements FROM jsonb_to_recordset(${tx.json(given.skills)}::jsonb) AS t(id text, statements int)
        ON CONFLICT (skill_id) DO UPDATE SET analyses = data_skill.analyses + 1,
          statements = data_skill.statements + EXCLUDED.statements
        RETURNING skill_id, analyses`;
      const links = await tx`
        INSERT INTO data_link (occupation_id, skill_id, analyses, statements)
        SELECT occupation, skill, 1, statements
        FROM jsonb_to_recordset(${tx.json(given.links)}::jsonb) AS t(occupation text, skill text, statements int)
        ON CONFLICT (occupation_id, skill_id) DO UPDATE SET analyses = data_link.analyses + 1,
          statements = data_link.statements + EXCLUDED.statements
        RETURNING occupation_id, skill_id, analyses`;
      const unmapped = await tx`
        SELECT t.occupation, t.skill
        FROM jsonb_to_recordset(${tx.json(given.links)}::jsonb) AS t(occupation text, skill text)
        WHERE NOT EXISTS (
          SELECT 1 FROM occupation_skill os WHERE os.occupation_id = t.occupation AND os.skill_id = t.skill)`;
      const [sizes] = await tx`
        SELECT (SELECT count(*) FROM data_occupation)::int AS seen_occupations,
               (SELECT count(*) FROM data_skill)::int AS seen_skills,
               (SELECT count(*) FROM data_link)::int AS seen_links,
               (SELECT count(*) FROM occupation WHERE id NOT LIKE 'isco\\_%')::int AS map_occupations,
               (SELECT count(*) FROM skill)::int AS map_skills`;
      return {
        analyses: total.analyses,
        statements: total.statements,
        years: Number(total.years),
        occupations: occupations.map((row) => ({ id: row.occupation_id, analyses: row.analyses, years: Number(row.years) })),
        skills: skills.map((row) => ({ id: row.skill_id, analyses: row.analyses })),
        links: links.map((row) => ({ occupation: row.occupation_id, skill: row.skill_id, analyses: row.analyses })),
        unmapped: unmapped.map((row) => ({ occupation: row.occupation, skill: row.skill })),
        seen: { occupations: sizes.seen_occupations, skills: sizes.seen_skills, links: sizes.seen_links },
        map: { occupations: sizes.map_occupations, skills: sizes.map_skills },
      };
    });
  }

  async skillNames(skillIds: string[]) {
    const rows = await this.sql`SELECT id, name_en FROM skill WHERE id = ANY(${skillIds})`;
    return new Map(rows.map((row) => [row.id as string, row.name_en as string]));
  }
}
