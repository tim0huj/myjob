import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import type { Llm, Part } from "./analyze";

export class Refused extends Error {}

// Calls the Claude API. Reads the key from ANTHROPIC_API_KEY.
export class ClaudeLlm implements Llm {
  private client = new Anthropic();
  inputTokens = 0;
  outputTokens = 0;

  async ask<S extends z.ZodType>(system: string, user: string | Part[], answer: S): Promise<z.infer<S>> {
    const response = await this.client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium", format: betaZodOutputFormat(answer) },
      // If the model declines for policy reasons, the API retries once on its
      // default substitute model inside the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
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
    this.inputTokens += response.usage.input_tokens;
    this.outputTokens += response.usage.output_tokens;
    if (response.stop_reason === "refusal") throw new Refused("Claude declined to analyse these documents.");
    if (response.stop_reason === "max_tokens") throw new Error("The answer was cut off; the documents are too long.");
    if (response.parsed_output == null) throw new Error(`No usable answer (stop_reason=${response.stop_reason}).`);
    return response.parsed_output;
  }
}
