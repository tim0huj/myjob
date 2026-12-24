import Link from "next/link";
import { t, type Lang } from "@/app/text";

// The privacy policy and terms, written out in app/text.ts (money.legal).
export function LegalPage({ lang, kind }: { lang: Lang; kind: "privacy" | "terms" }) {
  const text = t(lang);
  const legal = text.money.legal;
  const [title, body] = kind === "privacy" ? [legal.privacyTitle, legal.privacyBody] : [legal.termsTitle, legal.termsBody];
  return (
    <main className="viz-root legal">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/?lang=${lang}`}>{text.homeLink}</Link>
          <span className="spacer" />
          <Link href={`/${kind}?lang=en`} aria-current={lang === "en"}>English</Link>
          <Link href={`/${kind}?lang=ko`} aria-current={lang === "ko"}>한국어</Link>
        </nav>
      </header>
      <section className="card">
        <h1>{title}</h1>
        <p className="muted small">{legal.updated}</p>
        {body.map(([heading, paragraph]) => (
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
