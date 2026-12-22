import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import type { Llm, Part } from "./analyze";
import { addUsage, SKILLS, type SkillName, type SkillUsage } from "./skills";

export class Refused extends Error {}

const MODEL = "claude-opus-5-5";

// Calls the Claude API. Reads the key from ANTHROPIC_API_KEY.
// Each call runs one skill (lib/skills.ts), whose settings decide effort and caching.
export class ClaudeLlm implements Llm {
  private client = new Anthropic();
  inputTokens = 0; // everything read, cached or not
  outputTokens = 0;
  usage: Partial<Record<SkillName, SkillUsage>> = {};

  // baseline: the settings used before skills were tuned (medium effort, no cache), for comparison runs.
  constructor(private options: { baseline?: boolean } = {}) {}

  async ask<S extends z.ZodType>(system: string, user: string | Part[], answer: S, skill?: SkillName): Promise<z.infer<S>> {
    const spec = skill ? SKILLS[skill] : undefined;
    const baseline = this.options.baseline === true;
    const effort = baseline ? "medium" : (spec?.effort ?? "medium");
    const cache = !baseline && spec?.cache === true;
    const started = Date.now();
    const response = await this.client.beta.messages.parse({
      model: MODEL,
      max_tokens: baseline ? 16000 : (spec?.maxTokens ?? 16000),
      thinking: { type: "adaptive" },
      output_config: { effort, format: betaZodOutputFormat(answer) },
      // If the model declines for policy reasons, the API retries once on its
      // default substitute model inside the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      // The instruction is the same on every call of a skill, so it is cached and
      // later calls within five minutes read it at a twentieth of the price.
      system: cache ? [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] : system,
      messages: [
        {
          role: "user",
          content:
            typeof user === "string"
              ? user
              : user.map((part) =>
                  "pdf" in part
                    ? {
                        type: "document" as const,
                        source: { type: "base64" as const, media_type: "application/pdf" as const, data: part.pdf },
                      }
                    : { type: "text" as const, text: part.text },
                ),
        },
      ],
    });
    const u = response.usage;
    const cacheRead = u.cache_read_input_tokens ?? 0;
    const cacheWrite = u.cache_creation_input_tokens ?? 0;
    this.inputTokens += u.input_tokens + cacheRead + cacheWrite;
    this.outputTokens += u.output_tokens;
    if (skill) {
      addUsage(this.usage, skill, {
        calls: 1,
        ms: Date.now() - started,
        input: u.input_tokens,
        output: u.output_tokens,
        cacheRead,
        cacheWrite,
      });
    }
    if (response.stop_reason === "refusal") throw new Refused("Claude declined to analyse these documents.");
    if (response.stop_reason === "max_tokens") throw new Error("The answer was cut off; the documents are too long.");
    if (response.parsed_output == null) throw new Error(`No usable answer (stop_reason=${response.stop_reason}).`);
    return response.parsed_output;
  }
}
