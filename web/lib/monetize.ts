// Revenue features, each off until its account exists (docs/monetization.md):
//   1. Ads (Google AdSense) on the public occupation pages only, never on a report.
//   2. Affiliate course links next to "skills to add" in the AI career paths.
//   3. A paid "skip the line" for a queued analysis (lib/pay.ts, Polar checkout).
// Ads and course links are read at build time (NEXT_PUBLIC_*), so changing them
// needs a new deployment, which Vercel does when an environment variable is saved
// and the project is redeployed.

// ---------------------------------------------------------------------------
// 1. Ads

export type AdConfig = { client: string; slot: string };

// NEXT_PUBLIC_ADSENSE_CLIENT is the publisher id ("ca-pub-1234567890123456"),
// NEXT_PUBLIC_ADSENSE_SLOT_JOB the id of the ad unit made for the occupation pages.
export function adConfig(env: Record<string, string | undefined> = publicEnv()): AdConfig | null {
  const client = env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim() ?? "";
  const slot = env.NEXT_PUBLIC_ADSENSE_SLOT_JOB?.trim() ?? "";
  if (!/^ca-pub-\d{10,20}$/.test(client) || !/^\d{5,20}$/.test(slot)) return null;
  return { client, slot };
}

// The line Google asks for at /ads.txt: "google.com, pub-…, DIRECT, f08c47fec0942fa0".
export function adsTxt(client: string) {
  return `google.com, ${client.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`;
}

// ---------------------------------------------------------------------------
// 2. Affiliate course links

export type CourseSite = { id: "coursera" | "udemy" | "edx" | "linkedin"; name: string };
export type CourseLink = CourseSite & { href: string };

const SITES: (CourseSite & { search: (q: string) => string; env: string })[] = [
  { id: "coursera", name: "Coursera", env: "NEXT_PUBLIC_AFFILIATE_COURSERA", search: (q) => `https://www.coursera.org/search?query=${encodeURIComponent(q)}` },
  { id: "udemy", name: "Udemy", env: "NEXT_PUBLIC_AFFILIATE_UDEMY", search: (q) => `https://www.udemy.com/courses/search/?q=${encodeURIComponent(q)}` },
  { id: "edx", name: "edX", env: "NEXT_PUBLIC_AFFILIATE_EDX", search: (q) => `https://www.edx.org/search?q=${encodeURIComponent(q)}` },
  { id: "linkedin", name: "LinkedIn Learning", env: "NEXT_PUBLIC_AFFILIATE_LINKEDIN", search: (q) => `https://www.linkedin.com/learning/search?keywords=${encodeURIComponent(q)}` },
];

// Each variable holds the tracking link the affiliate network gives for that site.
// Impact links (Coursera, Udemy, edX, LinkedIn Learning are all on Impact) send the
// visitor on to the page named in their "u" parameter, which is how a course search
// is reached. A link written with "{url}" has the search address put there instead,
// for networks that work differently. Sites without a variable are not shown.
export function courseLinks(skill: string, env: Record<string, string | undefined> = publicEnv()): CourseLink[] {
  const query = skill.trim();
  if (!query) return [];
  const links: CourseLink[] = [];
  for (const site of SITES) {
    const base = env[site.env]?.trim();
    if (!base || !/^https:\/\//.test(base)) continue;
    const target = site.search(query);
    let href: string;
    if (base.includes("{url}")) href = base.replace("{url}", encodeURIComponent(target));
    else {
      try {
        const url = new URL(base);
        url.searchParams.set("u", target);
        href = url.toString();
      } catch {
        continue;
      }
    }
    links.push({ id: site.id, name: site.name, href });
  }
  return links;
}

export const coursesOn = (env: Record<string, string | undefined> = publicEnv()) => courseLinks("x", env).length > 0;

// Next.js only inlines NEXT_PUBLIC_* values written out in full, so they are listed here.
function publicEnv(): Record<string, string | undefined> {
  return {
    NEXT_PUBLIC_ADSENSE_CLIENT: process.env.NEXT_PUBLIC_ADSENSE_CLIENT,
    NEXT_PUBLIC_ADSENSE_SLOT_JOB: process.env.NEXT_PUBLIC_ADSENSE_SLOT_JOB,
    NEXT_PUBLIC_AFFILIATE_COURSERA: process.env.NEXT_PUBLIC_AFFILIATE_COURSERA,
    NEXT_PUBLIC_AFFILIATE_UDEMY: process.env.NEXT_PUBLIC_AFFILIATE_UDEMY,
    NEXT_PUBLIC_AFFILIATE_EDX: process.env.NEXT_PUBLIC_AFFILIATE_EDX,
    NEXT_PUBLIC_AFFILIATE_LINKEDIN: process.env.NEXT_PUBLIC_AFFILIATE_LINKEDIN,
  };
}
