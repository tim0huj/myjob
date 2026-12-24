import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Suspense } from "react";
import { AdSlot } from "@/components/AdSlot";
import { JobCheck } from "@/components/JobCheck";
import { LegalLinks } from "@/components/LegalPage";
import { searchJobs } from "@/lib/jobStore";
import { mapStats } from "@/lib/stats";
import { t, type Lang } from "../text";

export async function generateMetadata({ searchParams }: PageProps<"/jobs">): Promise<Metadata> {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  const text = t(lang).jobs;
  const stats = await mapStats();
  return { title: `${text.pageTitle} · MYJOB`, description: text.pageLead(stats.occupations.toLocaleString("en-US")) };
}

export default function JobsPage({ searchParams }: PageProps<"/jobs">) {
  return (
    <Suspense>
      <Jobs searchParams={searchParams} />
    </Suspense>
  );
}

async function Jobs({ searchParams }: Pick<PageProps<"/jobs">, "searchParams">) {
  const params = await searchParams;
  const lang: Lang = params.lang === "ko" ? "ko" : "en";
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 60) : "";
  const text = t(lang);
  if (query) await io(); // the database driver draws random numbers, which must not happen while prerendering
  const [hits, stats] = await Promise.all([searchJobs(query), mapStats()]);

  return (
    <main className="viz-root jobs">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/?lang=${lang}`}>{text.homeLink}</Link>
          <Link href={`/analyze?lang=${lang}`} className="primary">
            {text.analyzeLink}
          </Link>
          <span className="spacer" />
          <Link href={`/jobs?lang=en${query ? `&q=${encodeURIComponent(query)}` : ""}`} aria-current={lang === "en"}>English</Link>
          <Link href={`/jobs?lang=ko${query ? `&q=${encodeURIComponent(query)}` : ""}`} aria-current={lang === "ko"}>한국어</Link>
        </nav>
      </header>
      <section className="hero">
        <p className="tag">{text.jobs.tag}</p>
        <h1>{text.jobs.pageTitle}</h1>
        <p className="lead">{text.jobs.pageLead(stats.occupations.toLocaleString("en-US"))}</p>
      </section>
      <section className="card">
        <JobCheck lang={lang} query={query} popular={!query} />
        {query && (
          <div className="job-results">
            <p className="muted">{text.jobs.results(query, hits.length)}</p>
            {hits.length === 0 ? (
              <p className="muted small">{text.jobs.noneHint}</p>
            ) : (
              <ul>
                {hits.map((hit) => (
                  <li key={hit.id}>
                    <Link href={`/jobs/${hit.id}?lang=${lang}`}>
                      <strong>{lang === "ko" && hit.ko ? hit.ko : hit.name}</strong>
                      {lang === "ko" && hit.ko && <span className="muted"> {hit.name}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
      <AdSlot label={text.money.ad} />
      <LegalLinks lang={lang} />
    </main>
  );
}
