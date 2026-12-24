import { ModeSwitch } from "@/components/ModeSwitch";
import Link from "next/link";
import { Suspense } from "react";
import { MapView } from "@/components/MapView";
import { t, type Lang } from "../text";
import { pageMeta } from "../meta";

export function generateMetadata({ searchParams }: PageProps<"/map">) {
  return pageMeta(searchParams, (lang) => t(lang).map.title);
}

export default function FullMap({ searchParams }: PageProps<"/map">) {
  return (
    <Suspense>
      <MapPage searchParams={searchParams} />
    </Suspense>
  );
}

async function MapPage({ searchParams }: Pick<PageProps<"/map">, "searchParams">) {
  const params = await searchParams;
  const lang: Lang = params.lang === "ko" ? "ko" : "en";
  const pin = typeof params.pin === "string" ? params.pin : null;
  const text = t(lang);
  const here = (language: Lang) => `/map?lang=${language}${pin ? `&pin=${pin}` : ""}`;

  return (
    <main className="viz-root map-page">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/?lang=${lang}`}>{text.homeLink}</Link>
          <Link href={`/radar?lang=${lang}`}>{text.radar.link}</Link>
          <Link href={`/analyze?lang=${lang}`} className="primary">
            {text.analyzeLink}
          </Link>
          <span className="spacer" />
          <ModeSwitch lang={lang} compact />
          <Link href={here("en")} aria-current={lang === "en"}>English</Link>
          <Link href={here("ko")} aria-current={lang === "ko"}>한국어</Link>
        </nav>
      </header>
      <section className="intro">
        <h1>{text.map.title}</h1>
      </section>
      <MapView lang={lang} focus={pin} />
    </main>
  );
}
