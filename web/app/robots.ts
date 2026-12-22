import type { MetadataRoute } from "next";

// Shared reports (/r/...) are personal: they stay out of search engines.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/r/", "/api/", "/analyze"] },
    sitemap: "https://myjob-silk.vercel.app/sitemap.xml",
  };
}
