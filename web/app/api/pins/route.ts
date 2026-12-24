import { connection } from "next/server";
import { z } from "zod";
import { fail, overLimit } from "@/lib/access";
import { BirthDate, Color, deletePin, GENDERS, listPins, recolorPin, savePin } from "@/lib/pins";
import { ReportShape } from "@/lib/shared";

// Every pin on the map. Anyone may read them.
export async function GET() {
  await connection();
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    return Response.json({ pins: await listPins() });
  } catch (error) {
    console.error("pins failed", error);
    return fail(500, "database");
  }
}

const Body = z.object({
  lang: z.enum(["en", "ko"]),
  report: ReportShape,
  // Every new pin starts blue; the owner can change it on the map afterwards.
  color: Color.default("#257de0"),
  // Hidden details, present only when the person chose to store them.
  birth_date: BirthDate.nullable(),
  gender: z.enum(GENDERS),
});

// "Pin me": puts a pin on the map for this report.
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    const birth = body.error.issues.some((issue) => issue.path[0] === "birth_date");
    return fail(400, birth ? "birth_date" : "invalid");
  }
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    const over = await overLimit(request, "pin");
    if (over) return fail(429, over);
    const saved = await savePin({
      report: body.data.report,
      color: body.data.color,
      lang: body.data.lang,
      birthDate: body.data.birth_date,
      gender: body.data.birth_date ? body.data.gender : "NO_INFO",
    });
    if (saved === "no_place") return fail(422, "no_place");
    return Response.json(saved);
  } catch (error) {
    console.error("pin failed", error);
    return fail(500, "database");
  }
}

// The code a pin was given deletes it. "Delete my data" sends it as token.
const Removal = z.object({ id: z.string(), token: z.string().min(1).max(40) });

export async function DELETE(request: Request) {
  const body = Removal.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    return Response.json({ deleted: await deletePin(body.data.id, body.data.token) });
  } catch (error) {
    console.error("pin delete failed", error);
    return fail(500, "database");
  }
}

// The owner changes the colour of their pin. The code proves it is theirs.
const Recolor = z.object({ id: z.string(), token: z.string().min(1).max(40), color: Color });

export async function PATCH(request: Request) {
  const body = Recolor.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    return Response.json({ updated: await recolorPin(body.data.id, body.data.token, body.data.color) });
  } catch (error) {
    console.error("pin recolor failed", error);
    return fail(500, "database");
  }
}
