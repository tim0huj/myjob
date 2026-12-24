// Revenue features, each off until its account exists (docs/monetization.md):
//   1. Ads (Google AdSense) on the public occupation pages only, never on a report.
//   2. Recommended courses (Coursera, edX, DataCamp) for each skill to add, affiliate
//      links once the programs accept the site.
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

// The publisher id alone, which is all /ads.txt and the site-check meta tag need: they
// must be live before AdSense reviews the site, while the ad unit (slot) only exists
// after approval.
export function adClient(env: Record<string, string | undefined> = publicEnv()): string | null {
  const client = env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim() ?? "";
  return /^ca-pub-\d{10,20}$/.test(client) ? client : null;
}

// The line Google asks for at /ads.txt: "google.com, pub-…, DIRECT, f08c47fec0942fa0".
export function adsTxt(client: string) {
  return `google.com, ${client.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`;
}

// ---------------------------------------------------------------------------
// 2. Recommended courses (affiliate links once the programs accept the site)

export type CourseSite = { id: "coursera" | "edx" | "datacamp"; name: string };
export type CourseLink = CourseSite & { href: string; affiliate: boolean };

const SITES: (CourseSite & { search: (q: string) => string; env: string })[] = [
  { id: "coursera", name: "Coursera", env: "NEXT_PUBLIC_AFFILIATE_COURSERA", search: (q) => `https://www.coursera.org/search?query=${encodeURIComponent(q)}` },
  { id: "edx", name: "edX", env: "NEXT_PUBLIC_AFFILIATE_EDX", search: (q) => `https://www.edx.org/search?q=${encodeURIComponent(q)}` },
  { id: "datacamp", name: "DataCamp", env: "NEXT_PUBLIC_AFFILIATE_DATACAMP", search: (q) => `https://www.datacamp.com/search?q=${encodeURIComponent(q)}` },
];

// Course searches for one skill on Coursera, edX and (for data and tech skills) DataCamp. They are plain links until
// the site's affiliate program gives a tracking link, which goes in that site's variable,
// in one of three forms:
//   - a link with "{url}" where the course address goes (any network),
//   - a tracking link without "{url}" (Impact style): the course address is added as "u",
//   - only parameters, e.g. "utm_source=myjob&ref=123": added to the course address.
// DataCamp only teaches data, programming and AI, so it is offered for those skills alone.
const DATACAMP_SKILLS =
  /(?<![a-z])(?:data|sql|python|r programming|statistic|machine learning|deep learning|artificial intelligence|ai(?![a-z])|analytic|spreadsheet|excel|tableau|power bi|database|cloud|programming|software|algorithm|business intelligence|big data)/i;

export function courseLinks(skill: string, env: Record<string, string | undefined> = publicEnv()): CourseLink[] {
  const query = skill.trim();
  if (!query) return [];
  return SITES.filter((site) => site.id !== "datacamp" || DATACAMP_SKILLS.test(query)).map((site) => {
    const target = site.search(query);
    const tracking = env[site.env]?.trim() ?? "";
    const href = withTracking(target, tracking);
    return { id: site.id, name: site.name, href: href ?? target, affiliate: href !== null };
  });
}

function withTracking(target: string, tracking: string): string | null {
  if (!tracking) return null;
  if (/^https:\/\//.test(tracking)) {
    if (tracking.includes("{url}")) return tracking.replace("{url}", encodeURIComponent(target));
    try {
      const url = new URL(tracking);
      url.searchParams.set("u", target);
      return url.toString();
    } catch {
      return null;
    }
  }
  if (/^[\w.-]+=[^\s]*$/.test(tracking.split("&")[0])) {
    const url = new URL(target);
    for (const [key, value] of new URLSearchParams(tracking)) url.searchParams.set(key, value);
    return url.toString();
  }
  return null;
}

// Whether any course link earns a commission, which the page must then say.
export const affiliateOn = (env: Record<string, string | undefined> = publicEnv()) =>
  courseLinks("data analysis", env).some((link) => link.affiliate);

// Next.js only inlines NEXT_PUBLIC_* values written out in full, so they are listed here.
function publicEnv(): Record<string, string | undefined> {
  return {
    NEXT_PUBLIC_ADSENSE_CLIENT: process.env.NEXT_PUBLIC_ADSENSE_CLIENT,
    NEXT_PUBLIC_ADSENSE_SLOT_JOB: process.env.NEXT_PUBLIC_ADSENSE_SLOT_JOB,
    NEXT_PUBLIC_AFFILIATE_COURSERA: process.env.NEXT_PUBLIC_AFFILIATE_COURSERA,
    NEXT_PUBLIC_AFFILIATE_EDX: process.env.NEXT_PUBLIC_AFFILIATE_EDX,
    NEXT_PUBLIC_AFFILIATE_DATACAMP: process.env.NEXT_PUBLIC_AFFILIATE_DATACAMP,
  };
}
