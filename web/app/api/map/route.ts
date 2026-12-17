import { connection } from "next/server";
import { fail } from "@/lib/access";
import { mapData } from "@/lib/pins";

// The full map's occupations and region names. The same for everyone, so it is cached.
export async function GET() {
  await connection();
  if (!process.env.DATABASE_URL) return fail(503, "not_configured");
  try {
    return Response.json(await mapData(), { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (error) {
    console.error("map failed", error);
    return fail(500, "database");
  }
}
