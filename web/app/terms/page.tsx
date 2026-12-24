import type { Metadata } from "next";
import { Suspense } from "react";
import { LegalPage } from "@/components/LegalPage";
import { t, type Lang } from "../text";

export async function generateMetadata({ searchParams }: PageProps<"/terms">): Promise<Metadata> {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  return { title: `${t(lang).money.legal.termsTitle} · MYJOB` };
}

export default function TermsPage({ searchParams }: PageProps<"/terms">) {
  return (
    <Suspense>
      <View searchParams={searchParams} />
    </Suspense>
  );
}

async function View({ searchParams }: Pick<PageProps<"/terms">, "searchParams">) {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  return <LegalPage lang={lang} kind="terms" />;
}
