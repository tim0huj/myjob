import { z } from "zod";
import { fail, overLimit } from "@/lib/access";
import { BirthDate, findPins, GENDERS } from "@/lib/pins";

const Body = z.union([
  z.object({ code: z.string().min(1).max(40) }),
  z.object({ birth_date: BirthDate, gender: z.enum(GENDERS) }),
]);

// "Find my pin": by the code, or by the birth date and gender stored with the pin.
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    const over = await overLimit(request, "find");
    if (over) return fail(429, over);
    const by = "code" in body.data ? { code: body.data.code } : { birthDate: body.data.birth_date, gender: body.data.gender };
    return Response.json({ ids: await findPins(by) });
  } catch (error) {
    console.error("pin search failed", error);
    return fail(500, "database");
  }
}
