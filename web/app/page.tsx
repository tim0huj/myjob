import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { AI_COLOR } from "@/components/AiImpactCard";
import { JobCheck } from "@/components/JobCheck";
import { LegalLinks } from "@/components/LegalPage";
import { MapStatsRow } from "@/components/MapStatsRow";
import { ResumeDrop } from "@/components/ResumeDrop";
import { AI_TYPES } from "@/lib/aiImpact";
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

// Share of U.S. jobs in each type, as OpenAI reports them (AI Jobs Transition Framework, April 2026).
const OPENAI_SHARE = { risk: 18, reorganize: 24, grow: 12, steady: 46 } as const;

const count = (n: number) => n.toLocaleString("en-US");

export async function generateMetadata({ searchParams }: PageProps<"/">): Promise<Metadata> {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  const home = t(lang).home;
  return {
    title: home.metaTitle,
    description: home.metaDescription,
    openGraph: { title: home.metaTitle, description: home.metaDescription, locale: lang === "ko" ? "ko_KR" : "en_US" },
  };
}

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
  const [aiGet, titleGet, pathGet] = home.gets;

  return (
    <main className="viz-root home">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/jobs?lang=${lang}`}>{text.jobs.link}</Link>
          <Link href={`/samples?lang=${lang}`}>{home.sampleLink}</Link>
          <Link href={`/radar?lang=${lang}`}>{text.radar.link}</Link>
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
      </section>

      <section className="card quick">
        <div>
          <p className="entry-tag">{text.jobs.tag}</p>
          <h2>{text.jobs.title}</h2>
          <p className="muted">{text.jobs.lead}</p>
        </div>
        <JobCheck lang={lang} />
      </section>

      <section className="card entry">
        <div className="entry-text">
          <p className="entry-tag">{home.entry.tag}</p>
          <h2>{home.entry.title}</h2>
          <p className="muted">{home.entry.lead}</p>
          <ul className="entry-points">
            {home.entry.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <p className="muted small">{home.drop.privacy}</p>
          <Link className="entry-sample" href={`/samples?lang=${lang}`}>
            {home.entry.sample} →
          </Link>
        </div>
        <div className="orbit">
          <Ring names={SKILLS} kind="skill" />
          <Ring names={OCCUPATIONS} kind="occupation" />
          <ResumeDrop lang={lang} />
        </div>
      </section>

      <MapStatsRow stats={stats} lang={lang} />

      <section aria-labelledby="gets-title">
        <h2 id="gets-title" className="section-title">{home.getsTitle}</h2>
        <ul className="gets">
          <li className="card">
            <span className="muted small">{home.example}</span>
            <strong>{aiGet.name}</strong>
            <p className="gauge">
              <b>82</b> <span className="muted">{home.gaugeLabel}</span>
            </p>
            <span className="ai-chip" style={{ "--ai": AI_COLOR.reorganize } as CSSProperties}>
              {text.ai.types.reorganize.name}
            </span>
            <p className="muted">{aiGet.meaning}</p>
          </li>
          <li className="card">
            <span className="muted small">{home.example}</span>
            <strong>{titleGet.name}</strong>
            <p className="title-vs">
              <span>{home.titleLabel}</span>
              <span aria-hidden="true">→</span>
              <span className="actual">{home.actualLabel}</span>
            </p>
            <p className="muted">{titleGet.meaning}</p>
          </li>
          <li className="card">
            <span className="muted small">{home.example}</span>
            <strong>{pathGet.name}</strong>
            <ul className="get-paths">
              {home.paths.map((path) => (
                <li key={path.name}>
                  <span>{path.name}</span>
                  <span className="ai-chip" style={{ "--ai": AI_COLOR.grow } as CSSProperties}>{path.note}</span>
                </li>
              ))}
            </ul>
            <p className="muted">{pathGet.meaning}</p>
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>{text.ai.homeTypesTitle}</h2>
        <ul className="ai-types">
          {AI_TYPES.map((type) => (
            <li key={type} style={{ "--ai": AI_COLOR[type] } as CSSProperties}>
              <span className="value">{text.ai.ofJobs(`${OPENAI_SHARE[type]}%`)}</span>
              <strong>{text.ai.types[type].name}</strong>
              <p className="muted">{text.ai.types[type].meaning}</p>
              <p className="muted small">{text.ai.types[type].examples}</p>
            </li>
          ))}
        </ul>
        <p className="muted small">
          {text.ai.homeTypesNote}{" "}
          <a href="https://openai.com/index/modeling-ai-jobs-transition/" target="_blank" rel="noreferrer">
            {text.ai.sourceLink}
          </a>
        </p>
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

      <footer className="trust">
        <p>
          {home.sourcesTitle}:{" "}
          {home.sources.map((source) => `${source.name} (${source.by})`).join(" · ")}
        </p>
        <p>
          {count(stats.occupations)} {home.stats.occupations} · {count(stats.skills)} {home.stats.skills} ·{" "}
          {count(stats.links)} {home.stats.links}
        </p>
        <p>{home.trust}</p>
        <LegalLinks lang={lang} />
      </footer>
    </main>
  );
}
