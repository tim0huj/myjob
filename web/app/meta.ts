import type { Metadata } from "next";
import { t, type Lang } from "./text";

// Page title and share preview in the page's language (?lang=ko gives Korean).
export async function pageMeta(searchParams: Promise<Record<string, string | string[] | undefined>>, title: (lang: Lang) => string): Promise<Metadata> {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  const home = t(lang).home;
  const full = `${title(lang)} · MYJOB`;
  return {
    title: full,
    description: home.metaDescription,
    openGraph: { title: full, description: home.metaDescription, locale: lang === "ko" ? "ko_KR" : "en_US" },
  };
}
