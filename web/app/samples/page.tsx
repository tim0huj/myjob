import { ModeSwitch } from "@/components/ModeSwitch";
import Link from "next/link";
import { Suspense } from "react";
import { PrintButton } from "@/components/PrintButton";
import { ReportView } from "@/components/ReportView";
import { reportPaths } from "@/lib/jobStore";
import { withKo } from "@/lib/koNames";
import type { Report } from "../report";
import en from "./en.json";
import ko from "./ko.json";
import { t, type Lang } from "../text";
import { pageMeta } from "../meta";
import { SiteHeader } from "@/components/SiteHeader";

// JSON gives the caricature's parts as plain strings; the files hold valid part names.
const samples = { en, ko } as Record<string, Report>;

export function generateMetadata({ searchParams }: PageProps<"/samples">) {
  return pageMeta(searchParams, (lang) => (lang === "ko" ? "예시 리포트" : "Sample report"));
}

export default function Samples({ searchParams }: PageProps<"/samples">) {
  return (
    <Suspense>
      <SamplePage searchParams={searchParams} />
    </Suspense>
  );
}

async function SamplePage({ searchParams }: Pick<PageProps<"/samples">, "searchParams">) {
  const params = await searchParams;
  const lang: Lang = params.lang === "ko" ? "ko" : "en";
  const sampleKey = params.sample === "ko" ? "ko" : "en";
  const text = t(lang);
  const paths = await reportPaths(samples[sampleKey]);

  return (
    <main className="viz-root">
      <SiteHeader
        lang={lang}
        current="samples"
        langHref={{ en: `/samples?sample=${sampleKey}&lang=en`, ko: `/samples?sample=${sampleKey}&lang=ko` }}
        extra={<ModeSwitch lang={lang} compact />}
        sub={
          <nav className="sub-nav">
            {(["en", "ko"] as const).map((key) => (
              <Link key={key} href={`/samples?sample=${key}&lang=${lang}`} aria-current={key === sampleKey}>
                {text.samples[key]}
              </Link>
            ))}
          </nav>
        }
      />
      <ReportView report={withKo(samples[sampleKey])} lang={lang} tag={text.sample} note={text.sampleNote} paths={paths} />
      <PrintButton label={text.pdf.button} note={text.pdf.note} title={text.pdf.title(samples[sampleKey].job_titles[0] ?? "")} />
    </main>
  );
}
