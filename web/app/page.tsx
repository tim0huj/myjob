import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { CountUp } from "@/components/CountUp";
import { ResumeDrop } from "@/components/ResumeDrop";
import { mapStats } from "@/lib/stats";
import { t, type Lang } from "./text";

// Names as they stand in the map (ESCO preferred labels).
const OCCUPATIONS = [
  "data scientist", "purchasing manager", "civil engineer", "graphic designer",
  "welder", "pharmacist", "product manager",
];
const SKILLS = [
  "SQL", "negotiate supplier arrangements", "machine learning", "manage budgets", "perform data analysis",
  "lead a team", "cloud technologies", "think analytically", "project management", "statistics",
  "welding techniques", "create data models",
];

const count = (n: number) => n.toLocaleString("en-US");

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense>
      <HomePage searchParams={searchParams} />
    </Suspense>
  );
}

function Ring({ names, kind }: { names: string[]; kind: "occupation" | "skill" }) {
  return (
    <div className={`ring ${kind}`} aria-hidden="true">
      {names.map((name, index) => (
        <span key={name} className="chip" style={{ "--a": `${(360 / names.length) * index}deg` } as CSSProperties}>
          <span>{name}</span>
        </span>
      ))}
    </div>
  );
}

async function HomePage({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  const text = t(lang);
  const home = text.home;
  const stats = await mapStats();
  const figures = (["occupations", "skills", "aliases", "links"] as const).map((key) => ({
    key,
    label: home.stats[key],
    value: stats[key],
  }));

  return (
    <main className="viz-root home">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/samples?lang=${lang}`}>{home.sampleLink}</Link>
          <Link href={`/map?lang=${lang}`}>{text.mapLink}</Link>
          <span className="spacer" />
          <Link href="/?lang=en" aria-current={lang === "en"}>English</Link>
          <Link href="/?lang=ko" aria-current={lang === "ko"}>한국어</Link>
        </nav>
      </header>

      <section className="hero">
        <p className="tag">{home.kicker}</p>
        <h1>{home.title}</h1>
        <p className="lead">{home.lead(count(stats.occupations), count(stats.skills))}</p>
        <div className="orbit">
          <Ring names={SKILLS} kind="skill" />
          <Ring names={OCCUPATIONS} kind="occupation" />
          <ResumeDrop lang={lang} />
        </div>
        <p className="muted">{home.drop.privacy}</p>
      </section>

      <section className="figures" aria-label={home.sourcesTitle}>
        {figures.map((figure) => (
          <div key={figure.key} className="figure">
            <CountUp value={figure.value} />
            <span>{figure.label}</span>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>{home.sourcesTitle}</h2>
        <ul className="sources">
          {home.sources.map((source) => (
            <li key={source.name}>
              <strong>{source.name}</strong>
              <span className="muted">{source.by}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>{home.howTitle}</h2>
        <ol className="how">
          {home.how.map((step, index) => (
            <li key={step.name}>
              <span className="how-number">{index + 1}</span>
              <strong>{step.name}</strong>
              <p className="muted">{step.meaning}</p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
