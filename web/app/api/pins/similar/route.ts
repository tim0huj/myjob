import { z } from "zod";
import { fail, overLimit } from "@/lib/access";
import { similarToPin } from "@/lib/insightsStore";

// The pins most like one pin: /api/pins/similar?pin=<id>
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("pin") ?? "";
  if (!z.uuid().safeParse(id).success) return fail(400, "invalid");
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    const over = await overLimit(request, "lookup");
    if (over) return fail(429, over);
    const similar = await similarToPin(id);
    return similar ? Response.json({ similar }) : fail(404, "not_found");
  } catch (error) {
    console.error("similar pins failed", error);
    return fail(500, "database");
  }
}
