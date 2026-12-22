// Times the catalogue search (the code skills search_skills and find_occupations) against
// the real database, to see where the analysis waits on it. Free: database only.
//   npx tsx scripts/bench-search.ts
// Needs DATABASE_URL.
import postgres from "postgres";
import { PostgresStore } from "../lib/store";

// Typical statements as the extraction writes them, with their search terms.
const STATEMENTS = [
  ["Built SQL queries and Tableau dashboards to report weekly sales to leadership", "SQL", "Tableau", "data visualisation", "reporting"],
  ["Designed and analysed A/B experiments for the checkout page", "A/B testing", "experimental design", "statistics"],
  ["Built a churn prediction model with logistic regression and gradient boosting", "machine learning", "logistic regression", "Python"],
  ["Managed Google Ads and email campaign budgets and reported return on ad spend", "online marketing", "Google Ads", "budget management"],
  ["Verified and validated new equipment against product requirements before release", "verification", "validation", "product development"],
  ["Planned the product development roadmap and handed designs over to manufacturing", "product roadmap", "project planning", "design transfer"],
  ["Supported suppliers in resolving quality issues on incoming parts", "supplier quality", "quality assurance", "root cause analysis"],
  ["Coordinated weekly production schedules with the planning team", "production planning", "scheduling", "coordination"],
];
const TITLES = ["Senior Data Analyst", "Marketing Analyst", "product development engineer", "quality engineer"];

const ms = (started: bigint) => Number(process.hrtime.bigint() - started) / 1e6;

async function run(store: PostgresStore, label: string, queries: string[], atOnce: number, search: (q: string) => Promise<unknown>) {
  const started = process.hrtime.bigint();
  const each: number[] = [];
  for (let i = 0; i < queries.length; i += atOnce) {
    await Promise.all(
      queries.slice(i, i + atOnce).map(async (q) => {
        const t = process.hrtime.bigint();
        await search(q);
        each.push(ms(t));
      }),
    );
  }
  each.sort((a, b) => a - b);
  const total = ms(started);
  console.log(
    `BENCH ${label.padEnd(44)} queries ${String(queries.length).padStart(3)}  at once ${atOnce}  total ${total.toFixed(0).padStart(6)} ms  ` +
      `median ${each[Math.floor(each.length / 2)].toFixed(0)} ms  max ${each[each.length - 1].toFixed(0)} ms`,
  );
  return total;
}

async function main() {
  const store = new PostgresStore(process.env.DATABASE_URL!, 8);
  try {
    let t = process.hrtime.bigint();
    await store.ping();
    console.log(`BENCH connect + ping ${ms(t).toFixed(0)} ms`);
    t = process.hrtime.bigint();
    await store.ping();
    console.log(`BENCH round trip ${ms(t).toFixed(0)} ms`);

    const full = STATEMENTS.map((s) => s.join("; "));
    const terms = [...new Set(STATEMENTS.flatMap((s) => s.slice(1)))];
    const skills = (q: string) => store.searchSkills(q, 25);
    const sql = postgres(process.env.DATABASE_URL!, { max: 8, prepare: false, idle_timeout: 5 });
    const v1 = (q: string) => sql`SELECT skill_id FROM search_skills(${q}, 25)`;
    const v2 = (q: string) => sql`SELECT skill_id FROM search_skills_v2(${q}, 25)`;
    try {
      // Warm the database cache once so every variant starts equal.
      await run(store, "warm-up", full, 4, skills);
      for (const atOnce of [1, 4]) await run(store, "skills v1: full scan", full, atOnce, v1);
      const hasV2 = (await sql`SELECT 1 FROM pg_proc WHERE proname = 'search_skills_v2'`).length > 0;
      if (hasV2) {
        for (const atOnce of [1, 4, 8]) await run(store, "skills v2: word stems first", full, atOnce, v2);
        let same = 0;
        let total = 0;
        for (const q of full) {
          const a = new Set((await v1(q)).map((r) => r.skill_id));
          const b = new Set((await v2(q)).map((r) => r.skill_id));
          total += a.size;
          for (const id of a) if (b.has(id)) same++;
        }
        console.log(`BENCH v2 returns ${same} of ${total} v1 candidates (${((100 * same) / Math.max(1, total)).toFixed(1)}%)`);
      } else console.log("BENCH search_skills_v2 is not in the database yet (workflow task schema applies it)");
      await run(store, "skills: each search term alone (store)", terms, 4, skills);
      for (const atOnce of [4, 8]) await run(store, "occupations: titles (store)", TITLES, atOnce, (q) => store.searchOccupations(q, 3));
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await store.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
