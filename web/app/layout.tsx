import type { Metadata } from "next";
import { Geist, Geist_Mono, Noto_Sans_KR } from "next/font/google";
import "./globals.css";
import { SiteAnalytics } from "@/components/SiteAnalytics";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Korean text: Geist has no Hangul, so Korean falls through to Noto Sans KR.
const notoKr = Noto_Sans_KR({
  variable: "--font-noto-kr",
  weight: ["400", "500", "700", "900"],
  subsets: ["latin"],
  preload: false,
  display: "swap",
});

// AdSense asks for this tag to check the site belongs to the publisher (lib/monetize.ts).
const adsense = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim();

export const metadata: Metadata = {
  ...(adsense ? { other: { "google-adsense-account": adsense } } : {}),
  metadataBase: new URL("https://myjobmap.io"),
  title: "MYJOB · How will AI change my work?",
  description:
    "A free career check-up for the AI era. From the work you actually do, see how AI affects it, which job you really do and where to go next.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-mode="ai" className={`${geistSans.variable} ${geistMono.variable} ${notoKr.variable}`} suppressHydrationWarning>
      <head>
        {/* Impact.com (affiliate network) checks this tag to confirm the site belongs to the account. */}
        <meta name="impact-site-verification" content="f4f9c44a-fb89-4644-9cbb-ea0cbc070a77" {...{ value: "f4f9c44a-fb89-4644-9cbb-ea0cbc070a77" }} />
        {/* The AI view is the default; a stored switch to the job mix (components/ModeSwitch.tsx)
            and the page language (?lang=ko) are applied before the first paint. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var d=document.documentElement;try{if(new URLSearchParams(location.search).get("lang")==="ko")d.lang="ko"}catch(e){}try{if(localStorage.getItem("myjob-mode")==="job")d.removeAttribute("data-mode")}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        {children}
        <SiteAnalytics />
      </body>
    </html>
  );
}
