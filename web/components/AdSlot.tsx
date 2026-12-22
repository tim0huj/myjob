"use client";
import Script from "next/script";
import { useEffect, useRef } from "react";
import { adConfig } from "@/lib/monetize";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

// One Google AdSense unit, used only on the public occupation pages (/jobs), never on
// a report, an analysis or a shared result. Shows nothing until NEXT_PUBLIC_ADSENSE_CLIENT
// and NEXT_PUBLIC_ADSENSE_SLOT_JOB are set (lib/monetize.ts). Visitors from the EEA, the
// UK and Switzerland get Google's own consent message, switched on in AdSense under
// "Privacy & messaging".
export function AdSlot({ label }: { label: string }) {
  const config = adConfig();
  const pushed = useRef(false);
  useEffect(() => {
    if (!config || pushed.current) return;
    pushed.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // a blocked or slow ad script leaves the space empty
    }
  }, [config]);
  if (!config) return null;
  return (
    <aside className="ad-slot" aria-label={label}>
      <Script
        id="adsbygoogle"
        async
        strategy="afterInteractive"
        crossOrigin="anonymous"
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${config.client}`}
      />
      <p className="ad-label">{label}</p>
      <ins
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={config.client}
        data-ad-slot={config.slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
