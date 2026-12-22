import type { CSSProperties } from "react";
import { label, type Report } from "@/app/report";
import { t, type Lang } from "@/app/text";
import { aiIndicator } from "@/lib/aiImpact";
import { aiWeek } from "@/lib/aiWeek";
import type { AiPaths } from "@/lib/insightsStore";
import { titleCheck } from "@/lib/titleMatch";
import { AI_COLOR } from "./AiImpactCard";
import { ShareCardButton } from "./ShareCardButton";

const percent = (value: number) => `${Math.round(value * 100)}%`;

// The first screen of a report in the AI view: one sentence, then the four answers the
// check-up gives (AI type, title vs actual work, the week with AI, career paths).
// `paths` is given where the page could work them out; otherwise the tile points down to them.
export function DiagnosisSummary({ report, lang, paths }: { report: Report; lang: Lang; paths?: AiPaths | null }) {
  const text = t(lang);
  const s = text.summary;
  const indicator = aiIndicator(report);
  if (!indicator) return null;
  const week = aiWeek(report, text.aiWeek.other);
  const check = titleCheck(report);
  const type = text.ai.types[indicator.type];
  const top = [...report.occupations].sort((a, b) => b.share - a.share).slice(0, 3);
  const matched = new Set(check?.matched.map((item) => item.id) ?? []);

  return (
    <section className="summary only-ai" aria-label={s.kicker}>
      <p className="tag">
        <span className="spark" aria-hidden="true">✦</span> {s.kicker}
      </p>
      <p className="summary-headline">{s.headline[indicator.type](indicator.exposure)}</p>

      <div className="summary-grid">
        <div className="card" style={{ "--ai": AI_COLOR[indicator.type] } as CSSProperties}>
          <p className="label">① {s.aiTitle}</p>
          <p className="summary-big">
            <b>{indicator.exposure}</b> <span className="muted">{s.exposure}</span>
          </p>
          <span className="ai-chip">{type.name}</span>
          <p className="muted">{type.meaning}</p>
          <p className="summary-advice">{type.advice}</p>
        </div>

        {check && (
          <div className="card">
            <p className="label">② {s.titleTitle}</p>
            <p className="muted small">
              {s.titles}: {check.titles.join(" · ")}
            </p>
            <ul className="summary-bars">
              {top.map((item) => (
                <li key={item.id} className={matched.has(item.id) ? "named" : undefined}>
                  <span>{label(item, lang)}</span>
                  <span>{percent(item.share)}</span>
                  <div className="track">
                    <div className="bar" style={{ width: percent(item.share) }} />
                  </div>
                </li>
              ))}
            </ul>
            <p className={`verdict ${check.verdict}`}>
              {s.verdicts[check.verdict]} {s.covered(percent(check.covered))}
              {check.outside && (check.verdict !== "match" || check.outside.share >= 0.2) && (
                <> {s.outside[check.verdict](label(check.outside, lang), percent(check.outside.share))}</>
              )}
            </p>
          </div>
        )}

        {week && (
          <div className="card">
            <p className="label">③ {s.weekTitle}</p>
            <p className="summary-big">
              <b>{s.weekUnit(String(week.freed))}</b> <span className="muted">{s.weekLine}</span>
            </p>
            <div className="summary-week" aria-hidden="true">
              {(["ai", "with", "people", "hands"] as const).map((kind) =>
                week.now[kind] > 0 ? <span key={kind} className={`week-part ${kind}`} style={{ flexGrow: week.now[kind] }} /> : null,
              )}
            </div>
            <p className="muted">{text.aiWeek.headline(String(week.freed))}</p>
          </div>
        )}

        <div className="card summary-paths">
          <p className="label">④ {s.pathsTitle}</p>
          {paths === undefined ? (
            <a href="#ai-paths">{s.pathsBelow}</a>
          ) : !paths || paths.paths.length === 0 ? (
            <p className="muted">{s.pathsNone}</p>
          ) : (
            <ol>
              {paths.paths.map((path) => (
                <li key={path.id} style={{ "--ai": AI_COLOR[path.type] } as CSSProperties}>
                  <strong>{label(path, lang)}</strong>
                  <span className="ai-chip">
                    {text.ai.types[path.type].name} · {s.pathsFit(percent(path.fit))}
                  </span>
                  {path.learn.length > 0 && (
                    <span className="muted small">+ {path.learn.slice(0, 2).map((skill) => label(skill, lang)).join(", ")}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <ShareCardButton
        lang={lang}
        type={indicator.type}
        exposure={indicator.exposure}
        freed={week?.freed ?? null}
        work={top.slice(0, 2).map((item) => ({ name: label(item, lang), share: item.share }))}
        path={paths?.paths[0] ? label(paths.paths[0], lang) : null}
      />
    </section>
  );
}
