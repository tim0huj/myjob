import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

// Every analysis costs money, so until there are user accounts the site only
// works for people who know ACCESS_CODE.
export function allowed(code: string) {
  const expected = process.env.ACCESS_CODE;
  return Boolean(expected) && timingSafeEqual(digest(code), digest(expected!));
}

export const configured = () =>
  Boolean(process.env.ACCESS_CODE && process.env.DATABASE_URL && process.env.ANTHROPIC_API_KEY);

export const fail = (status: number, error: string) => Response.json({ error }, { status });
