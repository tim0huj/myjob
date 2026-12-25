import Link from "next/link";
import { t, type Lang } from "@/app/text";
import { payConfig } from "@/lib/pay";
import { SiteHeader } from "./SiteHeader";

// The privacy policy and terms, written out in app/text.ts (money.legal).
export function LegalPage({ lang, kind }: { lang: Lang; kind: "privacy" | "terms" }) {
  const text = t(lang);
  const legal = text.money.legal;
  const [title, body] = kind === "privacy" ? [legal.privacyTitle, legal.privacyBody] : [legal.termsTitle, legal.termsBody];
  // Sections about payments show only while the paid option is on (lib/pay.ts).
  const paid = payConfig() !== null;
  const shown = body.filter(([, , only]) => !only || (only === "paid") === paid);
  return (
    <main className="viz-root legal">
      <SiteHeader lang={lang} langHref={{ en: `/${kind}?lang=en`, ko: `/${kind}?lang=ko` }} />
      <section className="card">
        <h1>{title}</h1>
        <p className="muted small">{legal.updated}</p>
        {shown.map(([heading, paragraph]) => (
          <div key={heading}>
            <h2>{heading}</h2>
            <p>{paragraph}</p>
          </div>
        ))}
      </section>
    </main>
  );
}

export function LegalLinks({ lang }: { lang: Lang }) {
  const legal = t(lang).money.legal;
  return (
    <p className="legal-links">
      <Link href={`/privacy?lang=${lang}`}>{legal.privacy}</Link> · <Link href={`/terms?lang=${lang}`}>{legal.terms}</Link>
    </p>
  );
}
