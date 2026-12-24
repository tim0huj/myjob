import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ModeSwitch } from "@/components/ModeSwitch";
import { PrintButton } from "@/components/PrintButton";
import { ReportView } from "@/components/ReportView";
import { reportPaths } from "@/lib/jobStore";
import { withKo } from "@/lib/koNames";
import { loadShared } from "@/lib/shared";
import { t, type Lang } from "../../text";

// Shared reports stay out of search engines (also in robots.ts); the preview picture
// for chat apps comes from opengraph-image.tsx next to this file.
export async function generateMetadata({ params }: Pick<PageProps<"/r/[id]">, "params">): Promise<Metadata> {
  const { id } = await params;
  const saved = process.env.DATABASE_URL ? await loadShared(id).catch(() => null) : null;
  const lang: Lang = saved?.lang === "ko" ? "ko" : "en";
  const title = `${t(lang).summary.card.title} · MYJOB`;
  return {
    title,
    robots: { index: false, follow: false },
    openGraph: { title, type: "website", url: `/r/${id}` },
    twitter: { card: "summary_large_image", title },
  };
}

export default function Shared({ params }: PageProps<"/r/[id]">) {
  return (
    <Suspense>
      <SharedPage params={params} />
    </Suspense>
  );
}

async function SharedPage({ params }: Pick<PageProps<"/r/[id]">, "params">) {
  const { id } = await params;
  await io(); // the database driver draws random numbers, which must not happen while prerendering
  const saved = process.env.DATABASE_URL ? await loadShared(id) : null;
  if (!saved) notFound();
  const lang: Lang = saved.lang === "ko" ? "ko" : "en";
  const text = t(lang);
  const report = withKo(saved.report);
  const paths = await reportPaths(saved.report);
  return (
    <main className="viz-root">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/analyze?lang=${lang}`} className="primary">
            {text.analyzeLink}
          </Link>
          <span className="spacer" />
          <ModeSwitch lang={lang} compact />
        </nav>
      </header>
      <ReportView report={report} lang={lang} tag={text.shared} paths={paths} />
      <PrintButton label={text.pdf.button} note={text.pdf.note} title={text.pdf.title(saved.report.job_titles[0] ?? "")} />
    </main>
  );
}
