import { z } from "zod";
import { withoutNames } from "@/app/report";
import { allowed, configured, fail, overLimit } from "@/lib/access";
import { KINDS } from "@/lib/files";
import { deleteShared, ReportShape, saveShared } from "@/lib/shared";

const MAX_BASE64 = 4_000_000;

const Body = z.object({
  code: z.string(),
  lang: z.enum(["en", "ko"]),
  report: ReportShape,
  // Present only when the person ticked the box agreeing to keep their files.
  files: z
    .array(
      z.object({
        kind: z.enum(KINDS),
        name: z.string().min(1).max(200),
        data: z.string().min(1),
      }),
    )
    .max(KINDS.length),
});

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!configured()) return fail(503, "not_configured");
  if (!allowed(body.data.code)) return fail(401, "wrong_code");
  if (body.data.files.reduce((sum, file) => sum + file.data.length, 0) > MAX_BASE64) return fail(413, "too_long");
  try {
    const over = await overLimit(request, "share");
    if (over) return fail(429, over);
    return Response.json(await saveShared(withoutNames(body.data.report), body.data.lang, body.data.files));
  } catch (error) {
    console.error("share failed", error);
    return fail(500, "failed");
  }
}

const Removal = z.object({ id: z.string(), token: z.string().min(1) });

// "Delete my data": removes a shared report and any files stored with it.
export async function DELETE(request: Request) {
  const body = Removal.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    return Response.json({ deleted: await deleteShared(body.data.id, body.data.token) });
  } catch (error) {
    console.error("delete failed", error);
    return fail(500, "failed");
  }
}
