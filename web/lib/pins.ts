import { createHash, randomBytes, randomInt } from "node:crypto";
import { cacheLife } from "next/cache";
import postgres from "postgres";
import { z } from "zod";
import type { Report } from "@/app/report";
import type { Avatar } from "./avatar";

// What everyone sees when they point at a pin. It holds names, percentages and
// levels, and the caricature if the person made one (its parts, never the photo):
// no evidence sentences, no job titles from the documents.
export type PinCard = {
  occupation: string; // the top occupation
  skill: string | null; // the top skill
  career_years: number | null;
  // Ids are kept since 2026-12-18, so that similar pins can be found (lib/insights.ts).
  occupations: { id?: string; name: string; share: number }[]; // top 3
  skills: { id?: string; name: string; level: number | null }[]; // top 7
  avatar?: Avatar; // the caricature drawn for the report
};

export type Pin = { id: string; x: number; y: number; color: string; card: PinCard };

export type MapPoint = { id: string; name: string; x: number; y: number; code: string };
// An ISCO-08 group with the middle of its occupations: major (1 digit) and sub-major (2 digits).
export type MapGroup = { code: string; name: string; x: number; y: number };
export type MapData = { version: number | null; points: MapPoint[]; groups: MapGroup[] };

export const GENDERS = ["MALE", "FEMALE", "NO_INFO"] as const;
export const Color = z.string().regex(/^#[0-9a-f]{6}$/);
export const BirthDate = z.string().regex(/^\d{8}$/).refine((value) => {
  const [year, month, day] = [value.slice(0, 4), value.slice(4, 6), value.slice(6)].map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day && date.getTime() <= Date.now();
});

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

export function cardFromReport(report: Report): PinCard | null {
  const top = report.occupations[0];
  if (!top) return null;
  const years = [...report.occupations, ...(report.minor_occupations ?? [])].reduce((sum, item) => sum + (item.years ?? 0), 0);
  return {
    occupation: top.name,
    skill: report.skills[0]?.name ?? null,
    career_years: years > 0 ? round(years, 1) : null,
    occupations: report.occupations.slice(0, 3).map((item) => ({ id: item.id, name: item.name, share: round(item.share, 3) })),
    skills: report.skills.slice(0, 7).map((item) => ({ id: item.id, name: item.name, level: item.level ?? null })),
    ...(report.avatar ? { avatar: report.avatar } : {}),
  };
}

// A pin stands at the middle of the person's occupations, each counting by its share.
// Occupations the map has no place for are left out; with none left there is no place.
export function pinPlace(
  occupations: { id: string; share: number }[],
  places: Map<string, { x: number; y: number }>,
): { x: number; y: number } | null {
  let x = 0;
  let y = 0;
  let total = 0;
  for (const item of occupations) {
    const place = places.get(item.id);
    if (!place || !(item.share > 0)) continue;
    x += place.x * item.share;
    y += place.y * item.share;
    total += item.share;
  }
  return total > 0 ? { x: x / total, y: y / total } : null;
}

// Letters and digits that are not mistaken for each other when read or typed.
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode() {
  const letters = Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]);
  return `${letters.slice(0, 4).join("")}-${letters.slice(4).join("")}`;
}

// Typed codes are forgiving: any case, with or without the dash or spaces.
export const tidyCode = (code: string) => {
  const letters = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return letters.length === 8 ? `${letters.slice(0, 4)}-${letters.slice(4)}` : null;
};

// Only the hash of a code is stored.
const hashCode = (code: string) => createHash("sha256").update(`${process.env.DATABASE_URL}|pin|${code}`).digest("hex");

const connect = () => postgres(process.env.DATABASE_URL!, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15 });

export async function savePin(input: {
  report: Report;
  color: string;
  lang: string;
  birthDate: string | null;
  gender: (typeof GENDERS)[number];
}): Promise<{ id: string; code: string } | "no_place"> {
  const card = cardFromReport(input.report);
  if (!card) return "no_place";
  const occupations = [...input.report.occupations, ...(input.report.minor_occupations ?? [])];
  const sql = connect();
  try {
    const rows = await sql`
      SELECT id, map_x, map_y FROM occupation
      WHERE id = ANY(${occupations.map((item) => item.id)}) AND map_x IS NOT NULL AND map_y IS NOT NULL`;
    const place = pinPlace(occupations, new Map(rows.map((row) => [row.id as string, { x: row.map_x, y: row.map_y }])));
    if (!place) return "no_place";
    // A small step aside, so people with the same mix do not hide each other.
    const [dx, dy] = Array.from(randomBytes(2), (byte) => (byte / 255 - 0.5) * 6);
    const code = newCode();
    const [row] = await sql`
      INSERT INTO map_pin (x, y, color, lang, card, map_version, code_hash, birth_date, gender)
      VALUES (${round(place.x + dx, 1)}, ${round(place.y + dy, 1)}, ${input.color}, ${input.lang}, ${sql.json(card)},
              (SELECT version FROM map_version WHERE is_current), ${hashCode(code)}, ${input.birthDate}, ${input.gender})
      RETURNING id`;
    return { id: row.id as string, code };
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

// Every pin, newest first. Hidden details never leave the database through this.
export async function listPins(): Promise<Pin[]> {
  const sql = connect();
  try {
    const rows = await sql`SELECT id, x, y, color, card FROM map_pin ORDER BY created_at DESC LIMIT 5000`;
    return rows.map((row) => ({ id: row.id, x: row.x, y: row.y, color: row.color, card: row.card as PinCard }));
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

export async function deletePin(id: string, code: string) {
  const tidy = tidyCode(code);
  if (!tidy || !z.uuid().safeParse(id).success) return false;
  const sql = connect();
  try {
    const rows = await sql`DELETE FROM map_pin WHERE id = ${id} AND code_hash = ${hashCode(tidy)} RETURNING id`;
    return rows.length > 0;
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

// The owner changes their pin's colour later, proving it is theirs with the code.
export async function recolorPin(id: string, code: string, color: string) {
  const tidy = tidyCode(code);
  if (!tidy || !z.uuid().safeParse(id).success) return false;
  const sql = connect();
  try {
    const rows = await sql`UPDATE map_pin SET color = ${color} WHERE id = ${id} AND code_hash = ${hashCode(tidy)} RETURNING id`;
    return rows.length > 0;
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

// Finds a person's own pins: by the code they were given, or by the birth date and
// gender they chose to store. Answers with pin ids only.
export async function findPins(by: { code: string } | { birthDate: string; gender: (typeof GENDERS)[number] }) {
  const sql = connect();
  try {
    if ("code" in by) {
      const tidy = tidyCode(by.code);
      if (!tidy) return [];
      const rows = await sql`SELECT id FROM map_pin WHERE code_hash = ${hashCode(tidy)}`;
      return rows.map((row) => row.id as string);
    }
    const rows = await sql`
      SELECT id FROM map_pin WHERE birth_date = ${by.birthDate} AND gender = ${by.gender}
      ORDER BY created_at DESC LIMIT 50`;
    return rows.map((row) => row.id as string);
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

// The full map: every occupation with a place, and the ISCO groups used as region names.
export async function mapData(): Promise<MapData> {
  "use cache";
  cacheLife("hours");
  const sql = connect();
  try {
    const rows = await sql`
      SELECT id, name_en, map_x, map_y, coalesce(isco_code, '') AS code FROM occupation
      WHERE map_x IS NOT NULL AND map_y IS NOT NULL AND (id NOT LIKE 'isco\_%' OR length(isco_code) <= 2)
      ORDER BY id`;
    const [current] = await sql`SELECT version FROM map_version WHERE is_current`;
    const points: MapPoint[] = [];
    const groups: MapGroup[] = [];
    for (const row of rows) {
      if (row.id.startsWith("isco_")) groups.push({ code: row.code, name: row.name_en, x: row.map_x, y: row.map_y });
      else points.push({ id: row.id, name: row.name_en, x: row.map_x, y: row.map_y, code: row.code });
    }
    return { version: current?.version ?? null, points, groups };
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}
