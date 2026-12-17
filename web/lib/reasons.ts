import Anthropic from "@anthropic-ai/sdk";
import { Refused } from "./claude";

// Short reason codes the page turns into a plain explanation of what went wrong.
export type Reason =
  | "refused" // the analysis was declined for this content
  | "unreadable" // the file could not be read (damaged, password protected, scanned too large...)
  | "too_long" // too much text or too many pages
  | "service_key" // the site's AI key is missing or wrong (owner must fix)
  | "service_credit" // the site's AI account has no credit left (owner must fix)
  | "busy" // the AI service is overloaded or rate limited; try again shortly
  | "timeout" // it took too long
  | "database" // the site cannot reach its database (owner must fix)
  | "failed"; // anything else

export function reasonFor(error: unknown): Reason {
  if (error instanceof Refused) return "refused";
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (error instanceof Anthropic.APIConnectionError) return "busy";
  if (error instanceof Anthropic.APIError) {
    const message = String(error.message).toLowerCase();
    if (error.status === 401 || error.status === 403) return "service_key";
    if (message.includes("credit balance") || message.includes("billing")) return "service_credit";
    if (error.status === 413 || message.includes("too long") || message.includes("pages")) return "too_long";
    if (error.status === 400) return "unreadable";
    if (error.status === 429 || (error.status ?? 0) >= 500) return "busy";
    return "failed";
  }
  if (error instanceof Error && /cut off/.test(error.message)) return "too_long";
  // The database driver's errors carry a Postgres or network code.
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && /^(E[A-Z]+|[0-9A-Z]{5}|CONNECT_TIMEOUT|CONNECTION_[A-Z]+)$/.test(code)) return "database";
  return "failed";
}
