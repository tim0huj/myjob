import { ModeSwitch } from "@/components/ModeSwitch";
import { Suspense } from "react";
import { MapView } from "@/components/MapView";
import { t, type Lang } from "../text";
import { pageMeta } from "../meta";
import { SiteHeader } from "@/components/SiteHeader";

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
      <SiteHeader lang={lang} current="map" langHref={{ en: here("en"), ko: here("ko") }} extra={<ModeSwitch lang={lang} compact />} />
      <section className="intro">
        <h1>{text.map.title}</h1>
      </section>
      <MapView lang={lang} focus={pin} />
    </main>
  );
}
