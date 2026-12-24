import { adClient, adsTxt } from "@/lib/monetize";

// /ads.txt, which AdSense checks before it pays for ads on the site. Needs only the
// publisher id, so it is live before the site review, before any ad unit exists.
export function GET() {
  const client = adClient();
  if (!client) return new Response("", { status: 404 });
  return new Response(adsTxt(client), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
