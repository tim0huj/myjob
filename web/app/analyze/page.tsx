import { ModeSwitch } from "@/components/ModeSwitch";
import Link from "next/link";
import { Suspense } from "react";
import { codeRequired } from "@/lib/access";
import { emailConfigured } from "@/lib/email";
import { t, type Lang } from "../text";
import { AnalyzeForm } from "./AnalyzeForm";
import { pageMeta } from "../meta";

export function generateMetadata({ searchParams }: PageProps<"/analyze">) {
  return pageMeta(searchParams, (lang) => t(lang).form.title);
}

export default function Analyze({ searchParams }: PageProps<"/analyze">) {
  return (
    <Suspense>
      <AnalyzePage searchParams={searchParams} />
    </Suspense>
  );
}

async function AnalyzePage({ searchParams }: Pick<PageProps<"/analyze">, "searchParams">) {
  const params = await searchParams;
  const lang: Lang = params.lang === "ko" ? "ko" : "en";
  const text = t(lang);
  return (
    <main className="viz-root">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/?lang=${lang}`}>{text.homeLink}</Link>
          <Link href={`/samples?lang=${lang}`}>{text.samplesLink}</Link>
          <span className="spacer" />
          <ModeSwitch lang={lang} compact />
          <Link href="/analyze?lang=en" aria-current={lang === "en"}>English</Link>
          <Link href="/analyze?lang=ko" aria-current={lang === "ko"}>한국어</Link>
        </nav>
      </header>
      <AnalyzeForm lang={lang} codeRequired={codeRequired()} autoStart={params.start === "1"} emailOn={emailConfigured()} />
    </main>
  );
}
