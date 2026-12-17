import Link from "next/link";
import { Suspense } from "react";
import { Donut } from "@/components/Donut";
import { percent, type Report } from "./report";
import en from "./samples/en.json";
import ko from "./samples/ko.json";
import { t, type Lang } from "./text";

const samples: Record<string, Report> = { en, ko };
const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense>
      <ReportPage searchParams={searchParams} />
    </Suspense>
  );
}

async function ReportPage({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const params = await searchParams;
  const lang: Lang = params.lang === "ko" ? "ko" : "en";
  const sampleKey = params.sample === "ko" ? "ko" : "en";
  const report = samples[sampleKey];
  const text = t(lang);

  const slices = report.occupations.map((item, i) => ({
    key: item.id,
    label: item.name,
    value: item.share,
    color: SERIES[i],
  }));
  if (report.other_occupations > 0) {
    slices.push({ key: "other", label: text.other, value: report.other_occupations, color: "var(--other)" });
  }
  const largest = Math.max(...report.skills.map((skill) => skill.share));

  return (
    <main className="viz-root">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          {(["en", "ko"] as const).map((key) => (
            <Link key={key} href={`/?sample=${key}&lang=${lang}`} aria-current={key === sampleKey}>
              {text.samples[key]}
            </Link>
          ))}
          <span className="spacer" />
          <Link href={`/?sample=${sampleKey}&lang=en`} aria-current={lang === "en"}>English</Link>
          <Link href={`/?sample=${sampleKey}&lang=ko`} aria-current={lang === "ko"}>한국어</Link>
        </nav>
      </header>

      <section className="intro">
        <p className="tag">{text.sample}</p>
        <h1>{report.job_titles[0]}</h1>
        <p className="muted">
          {text.titles}: {report.job_titles.join(" · ")}
        </p>
        <p className="muted">{text.statements(report.statements, report.matched_statements)}</p>
        <p className="note">{text.sampleNote}</p>
      </section>

      <section className="card">
        <h2>{text.occupations}</h2>
        <p className="muted">{text.occupationsNote}</p>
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
      </section>

      <section className="card">
        <h2>{text.skills}</h2>
        <p className="muted">{text.skillsNote}</p>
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
    </main>
  );
}
