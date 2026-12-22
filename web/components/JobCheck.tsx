import Link from "next/link";
import type { CSSProperties } from "react";
import { t, type Lang } from "@/app/text";
import { impactOfIsco } from "@/lib/aiImpact";
import { POPULAR } from "@/lib/koOccupations";
import { AI_COLOR } from "./AiImpactCard";

// The 10-second check: a job title in, the occupation's AI page out (app/jobs).
export function JobCheck({ lang, query = "", popular = true }: { lang: Lang; query?: string; popular?: boolean }) {
  const text = t(lang).jobs;
  return (
    <div className="job-check">
      <form action="/jobs" method="get" role="search">
        <input type="hidden" name="lang" value={lang} />
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder={text.placeholder}
          aria-label={text.placeholder}
          maxLength={60}
          autoComplete="off"
        />
        <button type="submit">{text.button}</button>
      </form>
      {popular && (
        <div className="job-chips" aria-label={text.popular}>
          {POPULAR.map((entry) => {
            const type = impactOfIsco(entry.isco)?.type;
            return (
              <Link
                key={entry.id}
                href={`/jobs/${entry.id}?lang=${lang}`}
                style={type ? ({ "--ai": AI_COLOR[type] } as CSSProperties) : undefined}
              >
                {lang === "ko" ? entry.ko : entry.en}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
