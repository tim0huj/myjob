import { ModeSwitch } from "@/components/ModeSwitch";
import { Suspense } from "react";
import { codeRequired } from "@/lib/access";
import { emailConfigured } from "@/lib/email";
import { t, type Lang } from "../text";
import { AnalyzeForm } from "./AnalyzeForm";
import { pageMeta } from "../meta";
import { SiteHeader } from "@/components/SiteHeader";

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
  return (
    <main className="viz-root">
      <SiteHeader lang={lang} current="analyze" langHref={{ en: "/analyze?lang=en", ko: "/analyze?lang=ko" }} extra={<ModeSwitch lang={lang} compact />} />
      <AnalyzeForm lang={lang} codeRequired={codeRequired()} autoStart={params.start === "1"} emailOn={emailConfigured()} />
    </main>
  );
}
