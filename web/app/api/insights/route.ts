import { z } from "zod";
import { fail, overLimit } from "@/lib/access";
import { findOccupations, insightsFor } from "@/lib/insightsStore";
import { koOccupation } from "@/lib/koNames";
import { ReportShape } from "@/lib/shared";

const Body = z.object({
  report: ReportShape,
  // The occupation to look at closely; left out, it is the person's top occupation.
  target: z.string().max(200).nullable().optional(),
  // Pins this browser saved: the person's own pins are not "similar pins".
  own_pins: z.array(z.string().max(60)).max(50).optional(),
});

// Job fit, skill growth and similar pins for a report. Worked out from the map alone.
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    const over = await overLimit(request, "insight");
    if (over) return fail(429, over);
    return Response.json(await insightsFor(body.data.report, body.data.target ?? null, body.data.own_pins ?? []));
  } catch (error) {
    console.error("insights failed", error);
    return fail(500, "database");
  }
}

// Finds occupations by name, to choose one to compare with: /api/insights?q=nurse
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 80) return Response.json({ occupations: [] });
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    const over = await overLimit(request, "lookup");
    if (over) return fail(429, over);
    return Response.json({ occupations: (await findOccupations(query)).map((item) => (koOccupation(item.id) ? { ...item, ko: koOccupation(item.id) } : item)) });
  } catch (error) {
    console.error("occupation lookup failed", error);
    return fail(500, "database");
  }
}
