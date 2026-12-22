import { AiImpactCard } from "@/components/AiImpactCard";
import { AiPaths } from "@/components/AiPaths";
import { AiWeekCard } from "@/components/AiWeekCard";
import { DiagnosisSummary } from "@/components/DiagnosisSummary";
import type { AiPaths as PathsData } from "@/lib/insightsStore";
import { Caricature, CaricatureKey } from "@/components/Caricature";
import { ContributionCard } from "@/components/ContributionCard";
import { Donut } from "@/components/Donut";
import { label, percent, type Report } from "@/app/report";
import { t, type Lang } from "@/app/text";

// One colour per occupation in the ring, in this fixed order (lib/analyze.ts shows at most eight).
const SERIES = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `var(--series-${n})`);

// The report: occupation ring with reasons, then the top skills with their evidence.
// `paths`: the AI career paths when the page worked them out on the server (samples, shared
// reports); left out on the analysis page, where the insights cards below load them.
export function ReportView({
  report,
  lang,
  tag,
  note,
  paths,
}: {
  report: Report;
  lang: Lang;
  tag: string;
  note?: string;
  paths?: PathsData | null;
}) {
  const text = t(lang);
  // The caricature keeps skills by English name; this shows them in the page's language.
  const shown = new Map(report.skills.map((skill) => [skill.name, label(skill, lang)]));
  const slices = report.occupations.map((item, i) => ({
    key: item.id,
    label: label(item, lang),
    value: item.share,
    color: SERIES[i],
  }));
  if (report.other_occupations > 0.0005) {
    slices.push({ key: "other", label: text.other, value: report.other_occupations, color: "var(--other)" });
  }
  const minor = report.minor_occupations ?? [];
  const unplaced = minor.length > 0 ? report.other_occupations - minor.reduce((sum, item) => sum + item.share, 0) : 0;
  // "35.5% · about 3.4 years · Science and engineering professionals"
  const facts = (item: { share: number; years?: number; group?: string; group_ko?: string; survey?: { document?: number } }) =>
    [
      percent(item.share),
      item.years ? text.careerYears(item.years) : null,
      (lang === "ko" && item.group_ko) || item.group || null,
      // After the survey: what the documents alone gave, when the share moved.
      item.survey?.document !== undefined && Math.abs(item.survey.document - item.share) >= 0.001
        ? text.survey.documentShare(percent(item.survey.document))
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
  // What the survey did to a skill's level, in words.
  const surveyed = (skill: { level?: number; survey?: { document?: number; answer?: number } }) => {
    const { document, answer } = skill.survey ?? {};
    if (!skill.level || answer === undefined) return null;
    if (document === undefined) return text.survey.set(skill.level);
    if (answer > skill.level) return text.survey.capped(document, answer, skill.level);
    return document === skill.level ? text.survey.confirmed(skill.level) : text.survey.changed(document, skill.level);
  };
  const expert = report.skills.filter((skill) => (skill.level ?? 0) >= 4);
  const largest = Math.max(...report.skills.map((skill) => skill.share), 0);
  const LEVELS = [1, 2, 3, 4, 5] as const;

  return (
    <>
      <section className={report.avatar ? "intro with-caricature" : "intro"}>
        {report.avatar && (
          <Caricature
            avatar={report.avatar}
            title={text.caricatureAlt((report.occupations[0] && label(report.occupations[0], lang)) ?? report.job_titles[0] ?? "")}
          />
        )}
        <div>
          <p className="tag">{tag}</p>
          <h1>{report.job_titles[0] ?? "—"}</h1>
          {report.job_titles.length > 0 && (
            <p className="muted">
              {text.titles}: {report.job_titles.join(" · ")}
            </p>
          )}
          <p className="muted">{text.statements(report.statements, report.matched_statements)}</p>
          {note && <p className="note">{note}</p>}
          {report.survey && <p className="note">{text.survey.reportNote(report.survey.answered)}</p>}
          {report.avatar && (
            <CaricatureKey avatar={{ ...report.avatar, skills: report.avatar.skills.map((name) => shown.get(name) ?? name) }} traitsLabel={text.caricatureTraits} />
          )}
        </div>
      </section>

      {/* In AI mode the diagnosis summary and the AI cards lead the report; otherwise they follow the skills. */}
      <DiagnosisSummary report={report} lang={lang} paths={paths} />
      <AiImpactCard report={report} lang={lang} className="only-ai" />
      <AiWeekCard report={report} lang={lang} className="only-ai" />
      {paths && <AiPaths data={paths} lang={lang} />}

      <section className="card">
        <h2>{text.occupations}</h2>
        <p className="muted">{text.occupationsNote}</p>
        {slices.length > 0 ? (
          <>
            <Donut slices={slices} title={text.occupations} />
            <ol className="reasons">
              {report.occupations.map((item, i) => (
                <li key={item.id}>
                  <span className="swatch" style={{ background: SERIES[i] }} />
                  <div>
                    <strong>{label(item, lang)}</strong>{" "}
                    <span className="muted">{facts(item)}</span>
                    <p>{item.evidence[0]}</p>
                  </div>
                </li>
              ))}
              {report.other_occupations > 0.0005 && (
                <li>
                  <span className="swatch" style={{ background: "var(--other)" }} />
                  <div>
                    <strong>{text.other}</strong> <span className="muted">{percent(report.other_occupations)}</span>
                    {(minor.length > 0 || unplaced > 0.0005) && (
                      <details className="minor">
                        <summary>
                          {[
                            ...minor.map((item) => `${label(item, lang)} ${percent(item.share)}`),
                            ...(unplaced > 0.0005 ? [`${text.unplaced} ${percent(unplaced)}`] : []),
                          ].join(" · ")}
                        </summary>
                        <ul>
                          {minor.map((item) => (
                            <li key={item.id}>
                              <strong>{label(item, lang)}</strong> <span className="muted">{facts(item)}</span>
                              {item.evidence?.[0] && <p>{item.evidence[0]}</p>}
                            </li>
                          ))}
                          {unplaced > 0.0005 && (
                            <li>
                              <strong>{text.unplaced}</strong> <span className="muted">{percent(unplaced)}</span>
                              <p>{text.unplacedNote}</p>
                            </li>
                          )}
                        </ul>
                      </details>
                    )}
                  </div>
                </li>
              )}
            </ol>
          </>
        ) : (
          <p className="empty">{text.none}</p>
        )}
      </section>

      <section className="card">
        <h2>{text.skills}</h2>
        <p className="muted">{!report.skills.some((skill) => skill.level)
            ? text.skillsShareNote
            : report.survey
              ? text.survey.skillsNote2
              : text.skillsNote}</p>
        {report.skills.length === 0 && <p className="empty">{text.none}</p>}
        {report.skills.some((skill) => skill.level) && (
          <p className="expertise">
            <strong>{text.expertise}</strong>{" "}
            {expert.length > 0 ? expert.map((skill) => label(skill, lang)).join(" · ") : text.noExpertise}
          </p>
        )}
        <ol className="bars">
          {report.skills.map((skill) => (
            <li key={skill.id}>
              {skill.level ? (
                <>
                  <div className="bar-head">
                    <span>{label(skill, lang)}</span>
                    <span className="value">
                      {text.level(skill.level)} · {text.levels[skill.level - 1].name}
                    </span>
                  </div>
                  <div className="level" role="img" aria-label={text.levelOf(skill.level)}>
                    {LEVELS.map((n) => (
                      <span key={n} className={n <= skill.level! ? "on" : undefined} />
                    ))}
                  </div>
                  <p className="why">
                    {skill.reason}
                    {skill.years ? ` (${text.usedYears(skill.years)})` : ""}
                  </p>
                  {surveyed(skill) && <p className="why surveyed">{surveyed(skill)}</p>}
                </>
              ) : (
                <>
                  <div className="bar-head">
                    <span>{label(skill, lang)}</span>
                    <span className="value">{percent(skill.share)}</span>
                  </div>
                  <div className="track">
                    <div className="bar" style={{ width: `${(skill.share / largest) * 100}%` }} />
                  </div>
                </>
              )}
              <details>
                <summary>
                  {text.evidence} ({skill.evidence.length})
                </summary>
                <ul>
                  {skill.evidence.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ol>
        {report.skills.some((skill) => skill.level) && (
          <details className="scale">
            <summary>{text.scaleTitle}</summary>
            <ol>
              {text.levels.map((level, i) => (
                <li key={level.name}>
                  <strong>
                    {text.level(i + 1)} · {level.name}
                  </strong>{" "}
                  {level.meaning}
                </li>
              ))}
            </ol>
            <p className="muted">{text.scaleSource}</p>
          </details>
        )}
      </section>

      <AiImpactCard report={report} lang={lang} className="not-ai" />
      <AiWeekCard report={report} lang={lang} className="not-ai" />

      {report.contribution && <ContributionCard contribution={report.contribution} lang={lang} />}

      <section className="card basis">
        <h2>{text.sources.title}</h2>
        <ul>
          {text.sources.items.map((item) => (
            <li key={item.name}>
              <strong>{item.name}</strong> {item.use}{" "}
              <a href={item.url} data-stay target="_blank" rel="noreferrer">
                {item.link}
              </a>
            </li>
          ))}
        </ul>
        <p className="muted">{text.sources.method}</p>
        <p className="muted small">{text.sources.notice}</p>
      </section>
    </>
  );
}
