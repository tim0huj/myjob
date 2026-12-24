import Link from "next/link";
import { Suspense, type CSSProperties } from "react";
import { AI_COLOR } from "@/components/AiImpactCard";
import { ModeSwitch } from "@/components/ModeSwitch";
import { AI_TYPES } from "@/lib/aiImpact";
import type { Mover, Radar } from "@/lib/radar";
import { radarData } from "@/lib/radarStore";
import { t, type Lang } from "../text";
import { pageMeta } from "../meta";

export function generateMetadata({ searchParams }: PageProps<"/radar">) {
  return pageMeta(searchParams, (lang) => t(lang).radar.title);
}

export default function RadarPage({ searchParams }: PageProps<"/radar">) {
  return (
    <Suspense>
      <RadarView searchParams={searchParams} />
    </Suspense>
  );
}

type Text = ReturnType<typeof t>;

const monthName = (month: string, lang: Lang) =>
  new Date(`${month}T00:00:00Z`).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US", { year: "numeric", month: "long", timeZone: "UTC" });
const pct = (value: number) => `${Math.round(value * 100)}%`;
const signedPct = (value: number) => `${value > 0 ? "+" : "−"}${Math.round(Math.abs(value) * 100)}%`;
const points = (value: number) => `${value > 0 ? "+" : "−"}${(Math.abs(value) * 100).toFixed(1)}%p`;

function Movers({ items, text, change }: { items: Mover[]; text: Text; change: (value: number) => string }) {
  if (items.length === 0) return <p className="empty">—</p>;
  return (
    <ol className="movers">
      {items.map((item) => (
        <li key={item.id}>
          <span className="name">
            {item.name}
            {item.type && (
              <span className="ai-chip" style={{ "--ai": AI_COLOR[item.type] } as CSSProperties}>
                {text.ai.types[item.type].name}
              </span>
            )}
          </span>
          <span className={item.change > 0 ? "up" : "down"}>{change(item.change)}</span>
        </li>
      ))}
    </ol>
  );
}

function MixBar({ mix, label, text }: { mix: Radar["mix"]["latest"]; label: string; text: Text }) {
  const shown = AI_TYPES.filter((type) => mix[type] > 0.0005);
  return (
    <>
      <div className="bar-head">
        <span>{label}</span>
      </div>
      <div className="ai-mix" role="img" aria-label={`${label}: ${shown.map((type) => `${text.ai.types[type].name} ${pct(mix[type])}`).join(", ")}`}>
        {shown.map((type) => (
          <span key={type} style={{ flexGrow: mix[type], background: AI_COLOR[type] }} />
        ))}
      </div>
    </>
  );
}

async function RadarView({ searchParams }: Pick<PageProps<"/radar">, "searchParams">) {
  const lang: Lang = (await searchParams).lang === "ko" ? "ko" : "en";
  const text = t(lang);
  const r = text.radar;
  let data: Radar | null = null;
  let error: keyof typeof r.errors | null = null;
  if (!process.env.DATABASE_URL) error = "not_configured";
  else {
    try {
      data = await radarData();
    } catch (failure) {
      console.error("radar failed", failure);
      error = "database";
    }
  }

  const summary: string[] = [];
  if (data?.rising[0]) {
    const item = data.rising[0];
    summary.push(r.summaryRise(item.name, signedPct(item.change).replace("+", ""), item.type ? text.ai.types[item.type].name : r.unknownType));
  }
  if (data?.falling[0]) {
    const item = data.falling[0];
    summary.push(r.summaryFall(item.name, signedPct(item.change).replace("−", ""), item.type ? text.ai.types[item.type].name : r.unknownType));
  }
  if (data?.skillsUp[0]) summary.push(r.summarySkill(data.skillsUp[0].name, points(data.skillsUp[0].change)));
  if (data && data.aiMentions.previous !== null) summary.push(r.summaryAi(String(data.aiMentions.latest), String(data.aiMentions.previous)));

  return (
    <main className="viz-root radar">
      <header>
        <p className="brand">MYJOB</p>
        <nav>
          <Link href={`/?lang=${lang}`}>{text.homeLink}</Link>
          <Link href={`/map?lang=${lang}`}>{text.mapLink}</Link>
          <Link href={`/analyze?lang=${lang}`} className="primary">
            {text.analyzeLink}
          </Link>
          <span className="spacer" />
          <ModeSwitch lang={lang} compact />
          <Link href="/radar?lang=en" aria-current={lang === "en"}>English</Link>
          <Link href="/radar?lang=ko" aria-current={lang === "ko"}>한국어</Link>
        </nav>
      </header>

      <section className="intro">
        <p className="tag">
          <span className="spark" aria-hidden="true">✦</span> {r.kicker}
        </p>
        <h1>{r.title}</h1>
        <p className="muted">{r.lead}</p>
        {data?.latest && (
          <p className="muted">
            {data.previous ? r.months(monthName(data.latest.month, lang), monthName(data.previous.month, lang)) : r.updated(monthName(data.latest.month, lang))}
          </p>
        )}
      </section>

      {error && (
        <section className="card">
          <p className="error" role="alert">
            {r.errors[error]}
          </p>
        </section>
      )}

      {data && (
        <>
          <ul className="radar-kpis">
            <li>
              <span>{r.postings}</span>
              <strong>{(data.latest?.postings ?? 0).toLocaleString(lang === "ko" ? "ko-KR" : "en-US")}</strong>
              {data.previous && <span>{r.wasBefore(data.previous.postings.toLocaleString(lang === "ko" ? "ko-KR" : "en-US"))}</span>}
            </li>
            <li>
              <span>{r.aiMentions}</span>
              <strong style={{ color: "var(--ai-accent)" }}>{data.aiMentions.latest}</strong>
              {data.aiMentions.previous !== null && <span>{r.wasBefore(String(data.aiMentions.previous))}</span>}
            </li>
            <li>
              <span>{r.growShare}</span>
              <strong style={{ color: "var(--ai-grow)" }}>{pct(data.mix.latest.grow)}</strong>
              {data.mix.previous && <span>{r.wasBefore(pct(data.mix.previous.grow))}</span>}
            </li>
            <li>
              <span>{r.pinsTotal}</span>
              <strong>{data.pins.total.toLocaleString(lang === "ko" ? "ko-KR" : "en-US")}</strong>
              <span>{r.pinsWeek(data.pins.week)}</span>
            </li>
          </ul>

          {!data.previous ? (
            <section className="card">
              <p className="empty">{r.empty}</p>
            </section>
          ) : (
            <>
              <div className="radar-grid">
                <section className="card">
                  <h2>{r.rising}</h2>
                  <p className="muted">{r.risingNote}</p>
                  <Movers items={data.rising} text={text} change={signedPct} />
                  <h2 style={{ marginTop: 22 }}>{r.falling}</h2>
                  <Movers items={data.falling} text={text} change={signedPct} />
                </section>
                <section className="card">
                  <h2>{r.skillsUp}</h2>
                  <p className="muted">{r.skillsNote}</p>
                  <Movers items={data.skillsUp} text={text} change={points} />
                  <h2 style={{ marginTop: 22 }}>{r.skillsDown}</h2>
                  <Movers items={data.skillsDown} text={text} change={points} />
                </section>
              </div>
              {summary.length > 0 && (
                <section className="card">
                  <h2>{r.summaryTitle}</h2>
                  <ul className="radar-feed">
                    {summary.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          <section className="card radar-mix">
            <h2>{r.mixTitle}</h2>
            <p className="muted">{r.mixNote}</p>
            <MixBar mix={data.mix.latest} label={r.latestMonth} text={text} />
            {data.mix.previous && <MixBar mix={data.mix.previous} label={r.previousMonth} text={text} />}
            <ul className="ai-legend">
              {AI_TYPES.map((type) => (
                <li key={type}>
                  <span className="swatch" style={{ background: AI_COLOR[type] }} />
                  <span className="name">{text.ai.types[type].name}</span>
                  <span className="value">{pct(data.mix.latest[type])}</span>
                </li>
              ))}
            </ul>
            <h2 style={{ marginTop: 22 }}>{r.pinsMix}</h2>
            {data.pins.typed === 0 ? <p className="empty">{r.noPins}</p> : <MixBar mix={data.pins.mix} label={`${r.pinsTotal} · ${data.pins.typed}`} text={text} />}
            <div className="actions" style={{ marginTop: 18 }}>
              <Link href={`/analyze?lang=${lang}`} className="button">
                {r.cta}
              </Link>
            </div>
            <p className="muted small">{r.sources}</p>
          </section>
        </>
      )}
    </main>
  );
}
