import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AiImpactCard } from "@/components/AiImpactCard";
import { AiPaths } from "@/components/AiPaths";
import { AiWeekCard } from "@/components/AiWeekCard";
import { AdSlot } from "@/components/AdSlot";
import { JobCheck } from "@/components/JobCheck";
import { LegalLinks } from "@/components/LegalPage";
import { ShareCardButton } from "@/components/ShareCardButton";
import { aiIndicator, SKILL_AI_KINDS } from "@/lib/aiImpact";
import { aiWeek } from "@/lib/aiWeek";
import { job, jobPaths, type Job } from "@/lib/jobStore";
import { t, type Lang } from "../../text";

const display = (found: Job, lang: Lang) => (lang === "ko" && found.ko ? found.ko : found.name);

export async function generateMetadata({ params, searchParams }: PageProps<"/jobs/[id]">): Promise<Metadata> {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const lang: Lang = query.lang === "ko" ? "ko" : "en";
  const text = t(lang);
  const found = await job(id);
  if (!found) return { title: "MYJOB" };
  const name = display(found, lang);
  const indicator = aiIndicator(found.report);
  return {
    title: text.jobs.metaTitle(name),
    description: text.jobs.metaDescription(name, indicator ? text.ai.types[indicator.type].name : ""),
    alternates: { languages: { en: `/jobs/${id}?lang=en`, ko: `/jobs/${id}?lang=ko` } },
  };
}

export default function JobPage({ params, searchParams }: PageProps<"/jobs/[id]">) {
  return (
    <Suspense>
      <JobView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function JobView({ params, searchParams }: Pick<PageProps<"/jobs/[id]">, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const lang: Lang = query.lang === "ko" ? "ko" : "en";
  const text = t(lang);
  const found = await job(id);
  if (!found) notFound();
  const name = display(found, lang);

  return (
    <main className="viz-root jobs">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/?lang=${lang}`}>{text.homeLink}</Link>
          <Link href={`/jobs?lang=${lang}`}>{text.jobs.back}</Link>
          <Link href={`/analyze?lang=${lang}`} className="primary">
            {text.analyzeLink}
          </Link>
          <span className="spacer" />
          <Link href={`/jobs/${id}?lang=en`} aria-current={lang === "en"}>English</Link>
          <Link href={`/jobs/${id}?lang=ko`} aria-current={lang === "ko"}>한국어</Link>
        </nav>
      </header>

      <section className="intro job-head">
        <p className="tag">
          <span className="spark" aria-hidden="true">✦</span> {text.jobs.pageTitle}
        </p>
        <h1>{name}</h1>
        {lang === "ko" && found.ko && <p className="muted">{found.name}</p>}
        {found.group && (
          <p className="muted small">
            {text.jobs.group}: {(lang === "ko" && found.group_ko) || found.group}
            {found.isco ? ` (ISCO-08 ${found.isco})` : ""}
          </p>
        )}
        <p className="muted small">{text.jobs.readAs(name)}</p>
      </section>

      <AiImpactCard report={found.report} lang={lang} single title={text.jobs.impactTitle} skillsTitle={text.jobs.skillsTitle} />

      <Suspense>
        <JobShare found={found} name={name} lang={lang} />
      </Suspense>

      <section className="card job-mine">
        <h2>{text.jobs.mineTitle}</h2>
        <p className="muted">{text.jobs.mineLead}</p>
        <Link className="button" href={`/analyze?lang=${lang}`}>
          {text.jobs.mineButton}
        </Link>
      </section>

      <AiWeekCard report={found.report} lang={lang} note={text.jobs.weekNote} />

      <Suspense>
        <Paths id={id} name={name} lang={lang} />
      </Suspense>

      <AdSlot label={text.money.ad} />

      {found.description && (
        <section className="card">
          <h2>{text.jobs.about}</h2>
          <p className="muted">{found.description}</p>
        </section>
      )}

      <section className="card">
        <h2>{text.jobs.title}</h2>
        <JobCheck lang={lang} />
      </section>
      <LegalLinks lang={lang} />
    </main>
  );
}

// The 10-second check's own result card, so a job page can be shared like a full report.
async function JobShare({ found, name, lang }: { found: Job; name: string; lang: Lang }) {
  const indicator = aiIndicator(found.report);
  if (!indicator) return null;
  const text = t(lang);
  const paths = await jobPaths(found.id).catch(() => null);
  const week = aiWeek(found.report);
  const counts = SKILL_AI_KINDS.map((kind) => ({ kind, n: indicator.skills.filter((skill) => skill.kind === kind).length }))
    .filter((item) => item.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 2);
  const total = indicator.skills.length || 1;
  const first = paths?.paths[0];
  return (
    <ShareCardButton
      lang={lang}
      type={indicator.type}
      exposure={indicator.exposure}
      freed={week?.freed ?? null}
      work={counts.map((item) => ({ name: text.ai.skillKinds[item.kind].name, share: item.n / total }))}
      path={first ? (lang === "ko" && first.ko) || first.name : null}
      heading={name}
      workLabel={text.summary.card.jobWork}
      url={`https://myjobmap.io/jobs/${found.id}?lang=${lang}`}
    />
  );
}

async function Paths({ id, name, lang }: { id: string; name: string; lang: Lang }) {
  const paths = await jobPaths(id);
  if (!paths) return null;
  return <AiPaths data={paths} lang={lang} note={t(lang).jobs.pathsNote(name)} />;
}
