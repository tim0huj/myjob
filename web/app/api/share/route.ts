import { z } from "zod";
import { allowed, configured, fail } from "@/lib/access";
import { ReportShape, saveShared } from "@/lib/shared";

const MAX_BASE64 = 4_000_000;

const Body = z.object({
  code: z.string(),
  lang: z.enum(["en", "ko"]),
  report: ReportShape,
  // Present only when the person ticked the box agreeing to keep their files.
  files: z
    .array(
      z.object({
        kind: z.enum(["resume", "job_description"]),
        name: z.string().min(1).max(200),
        data: z.string().min(1),
      }),
    )
    .max(2),
});

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!configured()) return fail(503, "not_configured");
  if (!allowed(body.data.code)) return fail(401, "wrong_code");
  if (body.data.files.reduce((sum, file) => sum + file.data.length, 0) > MAX_BASE64) return fail(413, "too_long");
  try {
    const id = await saveShared(body.data.report, body.data.lang, body.data.files);
    return Response.json({ id });
  } catch (error) {
    console.error("share failed", error);
    return fail(500, "failed");
  }
}
