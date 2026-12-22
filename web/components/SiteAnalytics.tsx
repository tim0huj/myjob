"use client";
import { Analytics } from "@vercel/analytics/next";

// Page views for Vercel Web Analytics (no cookies). Shared report links and search words are
// personal, so they are cut from the address before it leaves the browser: /r/<id> becomes
// /r/[id], and only the lang and sample parameters are kept.
export function SiteAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        const url = new URL(event.url);
        if (url.pathname.startsWith("/r/")) url.pathname = "/r/[id]";
        if (url.pathname.startsWith("/api/")) return null;
        const keep = new URLSearchParams();
        for (const key of ["lang", "sample"]) {
          const value = url.searchParams.get(key);
          if (value) keep.set(key, value);
        }
        url.search = keep.toString();
        return { ...event, url: url.toString() };
      }}
    />
  );
}
