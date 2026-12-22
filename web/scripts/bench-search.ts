// Times the catalogue search (the code skills search_skills and find_occupations) against
// the real database, to see where the analysis waits on it. Free: database only.
//   npx tsx scripts/bench-search.ts
// Needs DATABASE_URL.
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
    // Warm the database cache once so every variant starts equal.
    await run(store, "warm-up", full, 8, skills);
    for (const atOnce of [1, 4, 8]) await run(store, "skills: statement + terms (current)", full, atOnce, skills);
    await run(store, "skills: each search term alone", terms, 8, skills);
    await run(store, "skills: statement + terms, 3rd time (cache)", full, 8, skills);
    for (const atOnce of [4, 8]) await run(store, "occupations: titles", TITLES, atOnce, (q) => store.searchOccupations(q, 3));
  } finally {
    await store.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
