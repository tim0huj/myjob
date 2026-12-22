import type { MetadataRoute } from "next";
import { jobIds } from "@/lib/jobStore";

const SITE = "https://myjob-silk.vercel.app";

// The front pages and one AI page per occupation, in both languages, for search engines.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["/", "/jobs", "/samples", "/radar", "/map"];
  const ids = await jobIds();
  return [
    ...pages.flatMap((path) => ["en", "ko"].map((lang) => ({ url: `${SITE}${path}?lang=${lang}`, changeFrequency: "weekly" as const }))),
    ...ids.flatMap((id) => ["en", "ko"].map((lang) => ({ url: `${SITE}/jobs/${id}?lang=${lang}`, changeFrequency: "monthly" as const }))),
  ];
}
