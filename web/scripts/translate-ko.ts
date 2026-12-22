// Writes Korean names for the map's occupations and skills into i18n/ko/occupations.json and
// i18n/ko/skills.json. Only names missing there are sent, so a stopped run can simply be started
// again, and the weekly map rebuild only adds the few new names. Costs money (Claude API):
//   DATABASE_URL=... ANTHROPIC_API_KEY=... npx tsx scripts/translate-ko.ts [kind=occupations|skills|all] [limit=N] [model=...]
// Hand-written names (lib/koOccupations.ts, i18n/ko/groups.json) always win over these.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import postgres from "postgres";
import { z } from "zod";

const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.split("=") as [string, string]));
const KIND = args.kind ?? "all";
const LIMIT = args.limit ? Number(args.limit) : Infinity;
const MODEL = args.model ?? process.env.KO_MODEL ?? "claude-opus-5-5";
const BATCH = Number(args.batch ?? 150);
const PARALLEL = 4;
// US dollars per million tokens (Claude API list prices, December 2026, prompts under 100K tokens).
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5-6": { input: 4, output: 20 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

const DIR = join(__dirname, "..", "i18n", "ko");
const SYSTEM = `You translate English occupation and skill names from the European ESCO / US O*NET classifications into Korean for a Korean career website.
Rules:
- Use the words Korean job postings, 워크넷/고용24 and the Korean Standard Classification of Occupations would use. Natural, short, no explanations.
- Occupations: a job title, e.g. "accountant" -> "회계사", "software developer" -> "소프트웨어 개발자", "nurse responsible for general care" -> "일반 간호사".
- Skills: a short noun phrase for the activity or knowledge, e.g. "manage inventory" -> "재고 관리", "build predictive models" -> "예측 모델 구축", "accounting techniques" -> "회계 기법".
- Keep widely used English terms and acronyms as they are written in Korea (SQL, ERP, CAD, Python, UX).
- Two different English names may get the same Korean name only if they truly mean the same.
- Answer every item, using its number i.`;

const Answer = z.object({ items: z.array(z.object({ i: z.number().int(), ko: z.string() })) });
type Item = { id: string; en: string; hint?: string };

const client = new Anthropic();
const used = { input: 0, output: 0 };

async function translate(kind: "occupations" | "skills", batch: Item[]): Promise<Map<string, string>> {
  const lines = batch.map((item, i) => JSON.stringify({ i, en: item.en, ...(item.hint ? { group: item.hint } : {}) })).join("\n");
  const fallbacks = MODEL.startsWith("claude-haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    output_config: { effort: "low", format: betaZodOutputFormat(Answer) },
    ...fallbacks,
    system: SYSTEM,
    messages: [{ role: "user", content: `Translate these ${kind === "occupations" ? "occupation" : "skill"} names (one JSON per line):\n${lines}` }],
  });
  used.input += response.usage.input_tokens;
  used.output += response.usage.output_tokens;
  if (response.stop_reason !== "end_turn" || !response.parsed_output) throw new Error(`No usable answer (stop_reason=${response.stop_reason}).`);
  const result = new Map<string, string>();
  for (const { i, ko } of response.parsed_output.items) {
    const name = ko.trim();
    if (batch[i] && name && /[가-힣A-Za-z]/.test(name)) result.set(batch[i].id, name);
  }
  return result;
}

const read = (file: string) => JSON.parse(readFileSync(join(DIR, file), "utf8")) as Record<string, unknown>;
const write = (file: string, data: Record<string, unknown>) => {
  const sorted = Object.fromEntries(Object.entries(data).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(join(DIR, file), `${JSON.stringify(sorted, null, 0).replace(/,"/g, ',\n"').replace(/^\{"/, '{\n"').replace(/\}$/, "\n}")}\n`);
};

async function run(kind: "occupations" | "skills", items: Item[]) {
  const file = `${kind}.json`;
  const data = read(file);
  const todo = items.filter((item) => !(item.id in data)).slice(0, LIMIT);
  console.log(`${kind}: ${items.length} in the map, ${todo.length} to translate with ${MODEL}`);
  const batches: Item[][] = [];
  for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const batch = batches[next++];
      let names: Map<string, string> | null = null;
      for (let attempt = 1; attempt <= 3 && !names; attempt++) {
        try {
          names = await translate(kind, batch);
        } catch (error) {
          console.error(`batch failed (attempt ${attempt}):`, (error as Error).message);
        }
      }
      if (!names) continue;
      for (const item of batch) {
        const ko = names.get(item.id);
        if (ko) data[item.id] = kind === "occupations" ? [ko, item.en] : ko;
      }
      done += names.size;
      write(file, data); // after every batch, so a stopped run keeps what it has
      console.log(`  ${done}/${todo.length}  (${used.input} in / ${used.output} out tokens)`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  try {
    if (KIND === "all" || KIND === "occupations") {
      const rows = await sql`
        SELECT o.id, o.name_en, g.name_en AS group_name FROM occupation o
        LEFT JOIN occupation g ON g.id = 'isco_' || left(o.isco_code, 2)
        WHERE o.id NOT LIKE 'isco\_%' AND o.name_en IS NOT NULL ORDER BY o.id`;
      await run("occupations", rows.map((row) => ({ id: row.id, en: row.name_en, ...(row.group_name ? { hint: row.group_name } : {}) })));
    }
    if (KIND === "all" || KIND === "skills") {
      // Skills that occupations list first: the ones pages show most.
      const rows = await sql`
        SELECT s.id, s.name_en FROM skill s
        LEFT JOIN (SELECT skill_id, count(*) AS n FROM occupation_skill GROUP BY skill_id) c ON c.skill_id = s.id
        WHERE s.name_en IS NOT NULL ORDER BY coalesce(c.n, 0) DESC, s.id`;
      await run("skills", rows.map((row) => ({ id: row.id, en: row.name_en })));
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  const price = PRICES[MODEL];
  const cost = price ? (used.input * price.input + used.output * price.output) / 1e6 : null;
  console.log(`tokens: ${used.input} in / ${used.output} out${cost !== null ? `, about $${cost.toFixed(2)}` : ""}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
