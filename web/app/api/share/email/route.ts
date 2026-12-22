import { z } from "zod";
import { fail, overLimit } from "@/lib/access";
import { emailConfigured, reportLinkMail, sendEmail, siteUrl } from "@/lib/email";
import { sharedOwned } from "@/lib/shared";

const Body = z.object({
  id: z.uuid(),
  token: z.string().min(1).max(100), // the browser's delete token: only the maker can send it
  email: z.email().max(254),
  lang: z.enum(["en", "ko"]),
});

// Sends the link of a shared report to an address the person typed. The address
// is used for this one email and not stored.
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL || !emailConfigured()) return fail(503, "not_configured");
  try {
    if (!(await sharedOwned(body.data.id, body.data.token))) return fail(404, "not_found");
    const over = await overLimit(request, "email");
    if (over) return fail(429, over);
    await sendEmail(reportLinkMail(body.data.lang, body.data.email, `${siteUrl()}/r/${body.data.id}`));
    return Response.json({ sent: true });
  } catch (error) {
    console.error("report email failed", error);
    return fail(502, "email_failed");
  }
}
