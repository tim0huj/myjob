// Prints job fit, skill growth and similar pins for a report file, without the site:
//   DATABASE_URL=... npx tsx scripts/insights.ts app/samples/en.json [occupation id]
import { readFileSync } from "node:fs";
import { insightsFor } from "../lib/insightsStore";

async function main() {
  const [file, target] = process.argv.slice(2);
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  const started = Date.now();
  const result = await insightsFor(parsed.report ?? parsed, target ?? null, []);
  console.log(JSON.stringify(result, null, 2));
  console.error(`${Date.now() - started} ms`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
