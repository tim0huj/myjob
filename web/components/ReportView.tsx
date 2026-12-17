import { Donut } from "@/components/Donut";
import { percent, type Report } from "@/app/report";
import { t, type Lang } from "@/app/text";

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

// The report: occupation ring with reasons, then the top skills with their evidence.
export function ReportView({ report, lang, tag, note }: { report: Report; lang: Lang; tag: string; note?: string }) {
  const text = t(lang);
  const slices = report.occupations.map((item, i) => ({
    key: item.id,
    label: item.name,
    value: item.share,
    color: SERIES[i],
  }));
  if (report.other_occupations > 0.0005) {
    slices.push({ key: "other", label: text.other, value: report.other_occupations, color: "var(--other)" });
  }
  const largest = Math.max(...report.skills.map((skill) => skill.share), 0);

  return (
    <>
      <section className="intro">
        <p className="tag">{tag}</p>
        <h1>{report.job_titles[0] ?? "—"}</h1>
        {report.job_titles.length > 0 && (
          <p className="muted">
            {text.titles}: {report.job_titles.join(" · ")}
          </p>
        )}
        <p className="muted">{text.statements(report.statements, report.matched_statements)}</p>
        {note && <p className="note">{note}</p>}
      </section>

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
                    <strong>{item.name}</strong> <span className="muted">{percent(item.share)}</span>
                    <p>{item.evidence[0]}</p>
                  </div>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="empty">{text.none}</p>
        )}
      </section>

      <section className="card">
        <h2>{text.skills}</h2>
        <p className="muted">{text.skillsNote}</p>
        {report.skills.length === 0 && <p className="empty">{text.none}</p>}
        <ol className="bars">
          {report.skills.map((skill) => (
            <li key={skill.id}>
              <div className="bar-head">
                <span>{skill.name}</span>
                <span className="value">{percent(skill.share)}</span>
              </div>
              <div className="track">
                <div className="bar" style={{ width: `${(skill.share / largest) * 100}%` }} />
              </div>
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
      </section>
    </>
  );
}
