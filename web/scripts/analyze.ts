// Runs one analysis from the command line, with the same code as the web page:
//   npx tsx scripts/analyze.ts resume=cv.txt job_description=jd.txt
// Add survey=en or survey=ko to also print the follow-up survey made for the report.
// Add "baseline" to run every model skill with the settings used before they were tuned
// (medium effort, no caching), to compare tokens and time. Prints a USAGE line per skill.
// Needs DATABASE_URL and ANTHROPIC_API_KEY. Prints a summary, then the report as JSON.
import { readFile } from "node:fs/promises";
import { analyse, METHOD_VERSION, type InputDocument, type Trace } from "../lib/analyze";
import { ClaudeLlm } from "../lib/claude";
import { DOCUMENT_WEIGHT, type DocumentKind } from "../lib/scoring";
import { PostgresStore } from "../lib/store";
import { dollars, type SkillName } from "../lib/skills";
import { makeQuestions } from "../lib/survey";

async function main() {
  const documents: InputDocument[] = [];
  let survey: "en" | "ko" | null = null;
  let baseline = false;
  for (const arg of process.argv.slice(2)) {
    if (arg === "baseline") {
      baseline = true;
      continue;
    }
    const [kind, path] = arg.split("=");
    if (kind === "survey" && (path === "en" || path === "ko")) {
      survey = path;
      continue;
    }
    if (!path || !(kind in DOCUMENT_WEIGHT)) throw new Error(`Expected KIND=PATH, got "${arg}"`);
    const data = await readFile(path);
    documents.push(
      path.toLowerCase().endsWith(".pdf")
        ? { kind: kind as DocumentKind, pdf: data.toString("base64") }
        : { kind: kind as DocumentKind, text: data.toString("utf8") },
    );
  }
  if (documents.length === 0) throw new Error("Give at least one document as KIND=PATH.");

  const llm = new ClaudeLlm({ baseline });
  const started = Date.now();
  const store = new PostgresStore(process.env.DATABASE_URL!);
  try {
    const trace: Trace = { method: METHOD_VERSION };
    const report = await analyse(documents, llm, store, { onStep: (step) => console.error(`step: ${step}`), trace });
    console.log(`Titles: ${report.job_titles.join(" · ")}`);
    console.log(`Statements: ${report.statements}, matched: ${report.matched_statements}`);
    for (const item of report.occupations) {
      console.log(`  ${(item.share * 100).toFixed(1)}%  ${item.name}${item.years ? `  (${item.years} years)` : ""}`);
    }
    console.log(`  ${(report.other_occupations * 100).toFixed(1)}%  other`);
    for (const item of report.minor_occupations ?? []) {
      console.log(`      ${(item.share * 100).toFixed(1)}%  ${item.name}`);
    }
    for (const skill of report.skills) {
      console.log(`  L${skill.level ?? "?"}  ${skill.name}${skill.years ? `  (${skill.years} years)` : ""}: ${skill.reason ?? ""}`);
    }
    console.log(`Tokens: ${llm.inputTokens} in, ${llm.outputTokens} out`);
    const totalMs = Date.now() - started;
    trace.usage = llm.usage;
    for (const [skill, ms] of Object.entries(trace.ms ?? {})) {
      const u = llm.usage[skill as SkillName];
      console.log(
        `USAGE ${skill.padEnd(18)} ${String(ms).padStart(6)} ms` +
          (u ? `  in ${u.input}  cache_read ${u.cacheRead}  cache_write ${u.cacheWrite}  out ${u.output}` : "  (code)"),
      );
    }
    console.log(`USAGE total ${totalMs} ms, $${dollars(llm.usage).toFixed(4)}${baseline ? " (baseline settings)" : ""}`);
    console.log(JSON.stringify(report));
    console.log(`TRACE ${JSON.stringify(trace)}`);
    if (survey) {
      const names = new Map([...report.skills, ...report.occupations, ...(report.minor_occupations ?? [])].map((x) => [x.id, x.name]));
      for (const q of await makeQuestions(report, survey, llm)) {
        if (q.kind === "share") console.log(`SURVEY share: ${names.get(q.occupation_id)}`);
        else {
          console.log(`SURVEY ${q.kind}: ${q.kind === "level" ? `[${names.get(q.skill_id)}] ` : ""}${q.text}`);
          for (const option of q.options) {
            console.log(typeof option === "string" ? `    - ${option}` : `    - ${option.text} -> ${names.get(option.occupation_id ?? "") ?? "none"}`);
          }
        }
      }
      const u = llm.usage.survey;
      if (u) console.log(`USAGE survey ${u.ms} ms  in ${u.input}  cache_read ${u.cacheRead}  cache_write ${u.cacheWrite}  out ${u.output}`);
      console.log(`Tokens with survey: ${llm.inputTokens} in, ${llm.outputTokens} out, $${dollars(llm.usage).toFixed(4)}`);
    }
  } finally {
    await store.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
