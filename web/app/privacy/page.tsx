import type { Metadata } from "next";
import { Suspense } from "react";
import { LegalPage } from "@/components/LegalPage";
import { t, type Lang } from "../text";

export async function generateMetadata({ searchParams }: PageProps<"/privacy">): Promise<Metadata> {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  return { title: `${t(lang).money.legal.privacyTitle} · MYJOB` };
}

export default function PrivacyPage({ searchParams }: PageProps<"/privacy">) {
  return (
    <Suspense>
      <View searchParams={searchParams} />
    </Suspense>
  );
}

async function View({ searchParams }: Pick<PageProps<"/privacy">, "searchParams">) {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  return <LegalPage lang={lang} kind="privacy" />;
}
