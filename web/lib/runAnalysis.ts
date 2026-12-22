import { analyse, METHOD_VERSION, type InputDocument, type Trace } from "./analyze";
import { ClaudeLlm } from "./claude";
import { contribute } from "./contribution";
import { withKo } from "./koNames";
import { reasonFor } from "./reasons";
import { PostgresStore } from "./store";

export type Log = { id: string; token: string } | null;
type Result = Awaited<ReturnType<typeof analyse>> & { contribution?: unknown };
export type Outcome = { report: Result; log: Log } | { error: string; log: Log };

// One full analysis, as the page runs it straight away and as the queue runs it later.
// Never throws: a failure comes back as { error } with the reason shown to the visitor.
export async function runAnalysis(
  documents: InputDocument[],
  options: { improve: boolean; onStep?: (step: string) => void },
): Promise<Outcome> {
  const { improve, onStep = () => {} } = options;
  const store = new PostgresStore(process.env.DATABASE_URL!);
  const llm = new ClaudeLlm();
  const trace: Trace = { method: METHOD_VERSION };
  const started = Date.now();
  // The record of how this run went, for improving the method. A failure to save it
  // never blocks the answer. With consent it holds the wording too, and the browser
  // gets what it needs to delete it again.
  const record = (outcome: string): Promise<Log> => {
    trace.usage = llm.usage; // tokens and time per skill
    return store
      .saveLog({
        method: METHOD_VERSION,
        outcome,
        ms: Date.now() - started,
        inputTokens: llm.inputTokens,
        outputTokens: llm.outputTokens,
        trace,
        hasText: trace.text !== undefined,
      })
      .catch((error) => {
        console.error("analysis log not saved", error);
        return null;
      });
  };
  try {
    onStep("extract");
    await store.ping();
    const report = await analyse(documents, llm, store, { onStep, trace, keepText: improve });
    if (report.statements === 0) return { error: "nothing_found", log: await record("nothing_found") };
    // What this analysis adds to the data. The report is complete without it,
    // so a failure here only leaves that part out.
    const contribution = await contribute(trace, store).catch((error) => {
      console.error("contribution not counted", error);
      return null;
    });
    return { report: withKo(contribution ? { ...report, contribution } : report), log: await record("ok") };
  } catch (error) {
    console.error("analysis failed", error);
    const reason = reasonFor(error);
    return { error: reason, log: await record(reason) };
  } finally {
    await store.close().catch(() => {});
  }
}
