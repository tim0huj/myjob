import { z } from "zod";
import { allowed, configured, fail, overLimit } from "@/lib/access";
import { MAX_ITEMS, MAX_TRAITS } from "@/lib/avatar";
import { chooseAvatar, NoFace } from "@/lib/caricature";
import { reasonFor } from "@/lib/reasons";

export const maxDuration = 60;

// The browser shrinks the photo before sending it, so anything larger is not from this site.
const MAX_PHOTO_BASE64 = 1_400_000;

const Body = z.object({
  code: z.string(),
  // Optional: without a photo the avatar gets neutral looks and the occupation's clothes.
  photo: z
    .object({
      data: z.string().min(1).max(MAX_PHOTO_BASE64).regex(/^[A-Za-z0-9+/=]+$/),
      media_type: z.enum(["image/jpeg", "image/png", "image/webp"]),
    })
    .optional(),
  occupation: z.string().min(1).max(200),
  group: z.string().max(200).optional(),
  skills: z.array(z.string().min(1).max(200)).max(MAX_ITEMS),
  occupations: z.array(z.object({ name: z.string().min(1).max(200), share: z.number().min(0).max(1) })).max(MAX_TRAITS).optional(),
});

// Chooses the avatar's parts. The photo lives only for the length of this
// request: it is not written to the database, to storage or to the logs.
export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid");
  if (!configured()) return fail(503, "not_configured");
  const { code, ...input } = body.data;
  if (!allowed(code)) return fail(401, "wrong_code");
  try {
    const over = await overLimit(request, "caricature");
    if (over) return fail(429, over);
  } catch (error) {
    console.error("usage check failed", error);
    return fail(503, "database");
  }
  try {
    return Response.json({ avatar: await chooseAvatar(input) });
  } catch (error) {
    if (error instanceof NoFace) return fail(422, "no_face");
    console.error("caricature failed", error instanceof Error ? error.message : error);
    return fail(502, reasonFor(error));
  }
}
