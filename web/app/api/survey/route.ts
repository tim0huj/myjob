import postgres from "postgres";
import { z } from "zod";
import { allowed, configured, fail, overLimit } from "@/lib/access";
import { ClaudeLlm } from "@/lib/claude";
import { reasonFor } from "@/lib/reasons";
import { ReportShape } from "@/lib/shared";
import { makeQuestions, SURVEY_VERSION } from "@/lib/survey";

export const maxDuration = 120;

const Body = z.object({ code: z.string(), lang: z.enum(["en", "ko"]), report: ReportShape });

// Makes the follow-up survey for a report the browser just received.
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!configured()) return fail(503, "not_configured");
  if (!allowed(body.data.code)) return fail(401, "wrong_code");
  if (body.data.report.skills.length === 0) return fail(400, "invalid");
  try {
    const over = await overLimit(request, "survey");
    if (over) return fail(429, over);
  } catch (error) {
    console.error("usage check failed", error);
    return fail(503, "database");
  }
  try {
    const questions = await makeQuestions(body.data.report, body.data.lang, new ClaudeLlm());
    return Response.json({ questions });
  } catch (error) {
    console.error("survey failed", error);
    return fail(502, reasonFor(error));
  }
}

const id = z.string().min(1).max(200);
const Filled = z.object({
  lang: z.enum(["en", "ko"]),
  summary: z.object({
    version: z.literal(SURVEY_VERSION),
    asked: z.number().int().min(0).max(40),
    skills: z
      .array(
        z.object({
          id,
          document: z.number().int().min(1).max(5).nullable(),
          answer: z.number().int().min(0).max(5),
          final: z.number().int().min(1).max(5).nullable(),
        }),
      )
      .max(10),
    occupations: z
      .array(
        z.object({
          id,
          document: z.number().min(0).max(1),
          final: z.number().min(0).max(1),
          answer: z.number().int().min(0).max(4).optional(),
        }),
      )
      .max(15),
    focus: z.array(z.object({ options: z.array(id.nullable()).max(4), chosen: z.number().int().min(0).max(3) })).max(5),
  }),
});

// Keeps what a filled-in survey changed (ids and numbers only), to tune how far
// documents and self-ratings differ. Losing this record never matters to the visitor.
export async function PUT(request: Request) {
  const body = Filled.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });
  try {
    await sql`INSERT INTO survey_response (survey_version, lang, answers)
              VALUES (${SURVEY_VERSION}, ${body.data.lang}, ${sql.json(body.data.summary)})`;
    return Response.json({ saved: true });
  } catch (error) {
    console.error("survey record not saved", error);
    return fail(500, "failed");
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}
