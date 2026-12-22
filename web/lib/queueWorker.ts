import { emailConfigured, queueReadyMail, sendEmail, siteUrl } from "./email";
import { Queue } from "./queue";
import { runAnalysis } from "./runAnalysis";

// Runs the next request in line, then asks the site to run the one after
// (a new request, so each run gets its own time limit). The chain stops by
// itself when the line is empty or today's limit is used up; the daily cron,
// the scheduled GitHub workflow and every waiting person's page start it again.
export async function workOnce(origin: string): Promise<boolean> {
  if (!process.env.DATABASE_URL || !process.env.ANTHROPIC_API_KEY) return false;
  const queue = new Queue();
  let ran = false;
  try {
    await queue.tidy();
    const next = await queue.claim();
    if (!next) return false;
    ran = true;
    const outcome = await runAnalysis(next.documents, { improve: next.improve });
    const goOn = await queue.finish(next.id, outcome, next.waited);
    await tell(queue, next.id);
    if (!goOn) console.error("queue paused: the site's setup needs fixing", "error" in outcome ? outcome.error : "");
    else if (await queue.hasWork()) await kick(origin);
  } catch (error) {
    console.error("queue work failed", error);
  } finally {
    await queue.close();
  }
  return ran;
}

// Starts a worker in a separate request without waiting for it to finish.
export async function kick(origin: string) {
  await fetch(`${origin}/api/queue/work`, { method: "POST", signal: AbortSignal.timeout(10_000) }).catch((error) =>
    console.error("queue kick failed", error),
  );
}

// Emails the person, if they asked, once their request has its final result.
export async function tell(queue: Queue, id: string) {
  if (!emailConfigured()) return;
  const who = await queue.takeNotify(id).catch(() => null);
  if (!who) return;
  const link = `${siteUrl()}/analyze?lang=${who.lang}#q=${id}.${who.secret}`;
  await sendEmail(queueReadyMail(who.lang, who.email, link, who.ok)).catch((error) => console.error("result email failed", error));
}
