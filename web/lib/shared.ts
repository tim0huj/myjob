import postgres from "postgres";
import { z } from "zod";

const Share = z.object({ id: z.string(), name: z.string(), share: z.number(), evidence: z.array(z.string()) });

export const ReportShape = z.object({
  job_titles: z.array(z.string()),
  statements: z.number(),
  matched_statements: z.number(),
  occupations: z.array(Share).max(5),
  other_occupations: z.number(),
  skills: z.array(Share).max(10),
});

export type SavedFile = { kind: string; name: string; data: string }; // data: base64

const connect = () => postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });

// Stores a report for sharing by link, with the files the person agreed to keep.
export async function saveShared(report: z.infer<typeof ReportShape>, lang: string, files: SavedFile[]) {
  const sql = connect();
  try {
    return await sql.begin(async (tx) => {
      const [row] = await tx`INSERT INTO shared_report (report, lang) VALUES (${tx.json(report)}, ${lang}) RETURNING id`;
      for (const file of files) {
        await tx`INSERT INTO shared_file (report_id, kind, filename, content)
                 VALUES (${row.id}, ${file.kind}, ${file.name}, ${Buffer.from(file.data, "base64")})`;
      }
      return row.id as string;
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
