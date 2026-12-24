import { label, percent } from "@/app/report";
import { t, type Lang } from "@/app/text";
import { AI_TYPES, aiIndicator, SKILL_AI_KINDS, type AiImpact, type AiType } from "@/lib/aiImpact";

export const AI_COLOR: Record<AiType, string> = {
  risk: "var(--ai-risk)",
  reorganize: "var(--ai-reorganize)",
  grow: "var(--ai-grow)",
  steady: "var(--ai-steady)",
};

// The strongest reason a person stays central to an occupation.
function humanReason(impact: AiImpact) {
  const reasons = [
    ["accountable", impact.accountable],
    ["relational", impact.relational],
    ["physical", impact.physical],
  ] as const;
  return reasons.reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

type Props = {
  report: Parameters<typeof aiIndicator>[0];
  lang: Lang;
  className?: string;
  single?: boolean;
  title?: string;
  skillsTitle?: string;
};

// The AI indicator of a report: which of the four types the career falls into, three
// scores, and the reading of each occupation and top skill (lib/aiImpact.ts).
// `single` reads one occupation on its own (app/jobs): no mix of types, no list of the person's occupations.
export function AiImpactCard({ report, lang, className = "", single = false, title, skillsTitle }: Props) {
  const text = t(lang).ai;
  const indicator = aiIndicator(report);
  if (!indicator) return null;
  const top = text.types[indicator.type];
  const meters = (["exposure", "human", "demand"] as const).map((key) => ({ key, value: indicator[key], ...text.meters[key] }));
  const shown = AI_TYPES.filter((type) => indicator.mix[type] > 0.0005);
  const durable = indicator.skills.filter((skill) => skill.kind === "people" || skill.kind === "hands").length;

  return (
    <section className={`card ai-card ${className}`.trim()}>
      <h2>
        <span className="spark" aria-hidden="true">✦</span> {title ?? text.title}
      </h2>
      {!single && <p className="muted">{text.note}</p>}

      <div className="ai-head" style={{ "--ai": AI_COLOR[indicator.type] } as React.CSSProperties}>
        <p className="ai-type">{top.name}</p>
        {!single && <p>{text.headline(percent(indicator.mix[indicator.type]), top.name)}</p>}
        <p className="muted">{top.meaning}</p>
        <p className="ai-advice">{top.advice}</p>
      </div>

      {!single && (
        <>
      <p className="label">{text.mixTitle}</p>
      <div className="ai-mix" role="img" aria-label={shown.map((type) => `${text.types[type].name} ${percent(indicator.mix[type])}`).join(", ")}>
        {shown.map((type) => (
          <span key={type} style={{ flexGrow: indicator.mix[type], background: AI_COLOR[type] }} />
        ))}
      </div>
      <ul className="ai-legend">
        {AI_TYPES.map((type) => (
          <li key={type} className={indicator.mix[type] > 0.0005 ? undefined : "none"}>
            <span className="swatch" style={{ background: AI_COLOR[type] }} />
            <span className="name">{text.types[type].name}</span>
            <span className="value">{percent(indicator.mix[type])}</span>
          </li>
        ))}
      </ul>
        </>
      )}

      <ul className="ai-meters">
        {meters.map((meter) => (
          <li key={meter.key}>
            <span className="value" aria-label={text.outOf(meter.value)}>{meter.value}</span>
            <strong>{meter.name}</strong>
            <div className="track">
              <div className="bar" style={{ width: `${meter.value}%` }} />
            </div>
            <span>{meter.meaning}</span>
          </li>
        ))}
      </ul>

      {!single && (
        <>
      <p className="label">{text.occupationsTitle}</p>
      <ol className="bars">
        {indicator.occupations.map((item) => (
          <li key={item.id}>
            <div className="bar-head">
              <span>{label(item, lang)}</span>
              <span className="ai-chip" style={{ "--ai": AI_COLOR[item.impact.type] } as React.CSSProperties}>
                {text.types[item.impact.type].name}
              </span>
            </div>
            <div className="track">
              <div className="bar" style={{ width: `${item.impact.exposure * 100}%`, background: AI_COLOR[item.impact.type] }} />
            </div>
            {item.impact.observed !== null && (
              <div
                className="gap-row"
                role="img"
                aria-label={`${text.gap.youCould} ${Math.round(item.impact.exposure * 100)}%, ${text.gap.youObserved} ${Math.round(item.impact.observed * 100)}%`}
              >
                <span>{text.gap.youObserved}</span>
                <div className="track">
                  <div className="bar observed" style={{ width: `${item.impact.observed * 100}%` }} />
                </div>
                <span>{Math.round(item.impact.observed * 100)}%</span>
              </div>
            )}
            <p className="why">
              {text.occupationFacts(percent(item.share), Math.round(item.impact.exposure * 100))}
              {item.impact.type === "reorganize" ? ` · ${text.staysHuman(text.humanReasons[humanReason(item.impact)])}` : ""}
            </p>
          </li>
        ))}
      </ol>
        </>
      )}

      {indicator.skills.length > 0 && (
        <>
          <p className="label">{skillsTitle ?? text.skillsTitle}</p>
          <p className="muted">{text.skillSummary(durable, indicator.skills.length)}</p>
          <ul className="ai-skills">
            {indicator.skills.map((skill) => (
              <li key={skill.id}>
                <span className="name">{label(skill, lang)}</span>
                <span className={`ai-kind ${skill.kind}`}>{text.skillKinds[skill.kind].name}</span>
              </li>
            ))}
          </ul>
          <details>
            <summary>{text.skillsTitle}: {SKILL_AI_KINDS.map((kind) => text.skillKinds[kind].name).join(" · ")}</summary>
            <ul>
              {SKILL_AI_KINDS.map((kind) => (
                <li key={kind}>
                  <strong>{text.skillKinds[kind].name}</strong> {text.skillKinds[kind].meaning}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}

      <p className="muted small">
        {text.basis}{" "}
        <a href="https://openai.com/index/modeling-ai-jobs-transition/" data-stay target="_blank" rel="noreferrer">
          {text.sourceLink}
        </a>{" "}
        {text.observedBasis}{" "}
        <a href="https://huggingface.co/datasets/Anthropic/EconomicIndex" data-stay target="_blank" rel="noreferrer">
          {text.observedLink}
        </a>
      </p>
      <p className="small">
        <a href={`/radar?lang=${lang}`} data-stay target="_blank" rel="noreferrer">
          {t(lang).radar.link} →
        </a>
      </p>
    </section>
  );
}
