import Link from "next/link";
import type { ReactNode } from "react";
import { t, type Lang } from "@/app/text";

export type Section = "jobs" | "samples" | "radar" | "map" | "analyze";

type Props = {
  lang: Lang;
  // Where this page lives in each language; without it the language links are left out.
  langHref?: Record<Lang, string>;
  current?: Section;
  // Page controls that sit before the language links (the AI / job mix switch).
  extra?: ReactNode;
  // A second row under the main links (the sample switch on /samples).
  sub?: ReactNode;
};

// The same header on every page: the logo goes home, then the five places of the site.
export function SiteHeader({ lang, langHref, current, extra, sub }: Props) {
  const text = t(lang);
  const links: { section: Section; href: string; label: string }[] = [
    { section: "jobs", href: `/jobs?lang=${lang}`, label: text.jobs.link },
    { section: "samples", href: `/samples?lang=${lang}`, label: text.samplesLink },
    { section: "radar", href: `/radar?lang=${lang}`, label: text.radar.link },
    { section: "map", href: `/map?lang=${lang}`, label: text.mapLink },
  ];
  return (
    <header>
      <div className="site-top">
        <Link href={`/?lang=${lang}`} className="brand" aria-label={text.homeLink}>
          MYJOB
        </Link>
        {langHref && (
          <span className="langs">
            <Link href={langHref.en} aria-current={lang === "en"}>English</Link>
            <Link href={langHref.ko} aria-current={lang === "ko"}>한국어</Link>
          </span>
        )}
      </div>
      <nav className="site-nav">
        {links.map((link) => (
          <Link key={link.section} href={link.href} aria-current={current === link.section ? "page" : undefined}>
            {link.label}
          </Link>
        ))}
        <Link href={`/analyze?lang=${lang}`} className="primary" aria-current={current === "analyze" ? "page" : undefined}>
          {text.analyzeLink}
        </Link>
        {extra && (
          <>
            <span className="spacer" />
            {extra}
          </>
        )}
      </nav>
      {sub}
    </header>
  );
}
