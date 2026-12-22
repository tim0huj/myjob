import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { z } from "zod";
import { AvatarShape } from "./caricature";

const Share = z.object({
  id: z.string(),
  name: z.string(),
  share: z.number(),
  evidence: z.array(z.string()),
  years: z.number().optional(),
  level: z.number().int().min(1).max(5).optional(),
  reason: z.string().max(600).optional(),
  group: z.string().max(200).optional(),
  isco: z.string().regex(/^\d{1,4}$/).optional(),
  survey: z.object({ document: z.number().optional(), answer: z.number().optional() }).optional(),
});

const Count = z.number().int().min(0);
const Years = z.number().min(0);
const Name = z.string().max(300);

export const ContributionShape = z.object({
  analyses: Count,
  years: Years,
  total_years: Years,
  statements: Count,
  total_statements: Count,
  occupations: z
    .array(z.object({ id: z.string().max(200), name: Name, years: Years, total_years: Years, analyses: Count }))
    .max(20),
  first_occupations: Count,
  skills: Count,
  first_skills: Count,
  first_skill_names: z.array(Name).max(10),
  links: Count,
  new_links: Count,
  new_link_examples: z.array(z.object({ occupation: Name, skill: Name })).max(10),
  seen: z.object({ occupations: Count, skills: Count, links: Count }),
  map: z.object({ occupations: Count, skills: Count }),
});

export const ReportShape = z.object({
  job_titles: z.array(z.string()),
  names: z.array(z.string().max(200)).max(100).optional(),
  statements: z.number(),
  matched_statements: z.number(),
  occupations: z.array(Share).max(8),
  other_occupations: z.number(),
  minor_occupations: z
    .array(Share.partial({ evidence: true }))
    .max(10)
    .optional(),
  skills: z.array(Share).max(10),
  skill_profile: z
    .array(z.object({ id: z.string().max(200), name: z.string().max(300).optional(), share: z.number().min(0).max(1) }))
    .max(60)
    .optional(),
  survey: z.object({ version: z.string().max(40), answered: z.number().int() }).optional(),
  avatar: AvatarShape.optional(),
  contribution: ContributionShape.optional(),
});

export type SavedFile = { kind: string; name: string; data: string }; // data: base64

const connect = () => postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });

// Stores a report for sharing by link, with the files the person agreed to keep.
export async function saveShared(report: z.infer<typeof ReportShape>, lang: string, files: SavedFile[]) {
  const sql = connect();
  try {
    return await sql.begin(async (tx) => {
      const token = randomBytes(24).toString("base64url");
      const [row] = await tx`
        INSERT INTO shared_report (report, lang, delete_token) VALUES (${tx.json(report)}, ${lang}, ${token}) RETURNING id`;
      for (const file of files) {
        await tx`INSERT INTO shared_file (report_id, kind, filename, content)
                 VALUES (${row.id}, ${file.kind}, ${file.name}, ${Buffer.from(file.data, "base64")})`;
      }
      return { id: row.id as string, token };
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function loadShared(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const sql = connect();
  try {
    const [row] = await sql`SELECT report, lang FROM shared_report WHERE id = ${id}`;
    const report = row && ReportShape.safeParse(row.report);
    return report?.success ? { report: report.data, lang: row.lang as string } : null;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// Deletes a shared report and its files. Only the browser that created it knows the token.
export async function deleteShared(id: string, token: string) {
  if (!z.uuid().safeParse(id).success) return false;
  const sql = connect();
  try {
    const rows = await sql`DELETE FROM shared_report WHERE id = ${id} AND delete_token = ${token} RETURNING id`;
    return rows.length > 0;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// Whether this browser made the shared report (it holds the delete token).
export async function sharedOwned(id: string, token: string) {
  if (!z.uuid().safeParse(id).success) return false;
  const sql = connect();
  try {
    const rows = await sql`SELECT 1 FROM shared_report WHERE id = ${id} AND delete_token = ${token}`;
    return rows.length > 0;
  } finally {
    await sql.end({ timeout: 5 });
  }
}
