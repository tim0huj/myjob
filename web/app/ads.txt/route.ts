import { adConfig, adsTxt } from "@/lib/monetize";

// /ads.txt, which AdSense checks before it pays for ads on the site.
export function GET() {
  const config = adConfig();
  if (!config) return new Response("", { status: 404 });
  return new Response(adsTxt(config.client), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
