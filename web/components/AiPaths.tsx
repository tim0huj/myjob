import { label } from "@/app/report";
import { t, type Lang } from "@/app/text";
import type { AiPaths as Data } from "@/lib/insightsStore";
import { coursesOn } from "@/lib/monetize";
import { AI_COLOR } from "./AiImpactCard";
import { CourseLinks } from "./CourseLinks";

const whole = (value: number) => `${Math.round(value * 100)}%`;

// Where the person's skills can take them, toward work AI weighs on less (lib/aiPaths.ts).
// Shown with the job fit cards; choosing a path opens its full skill plan there.
export function AiPaths({ data, lang, busy = false, onPlan, note }: { data: Data; lang: Lang; busy?: boolean; onPlan?: (id: string) => void; note?: string }) {
  const text = t(lang).aiPaths;
  const types = t(lang).ai.types;
  const meters = t(lang).ai.meters;
  const from = data.from;
  const money = t(lang).money.courses;
  const courses = coursesOn();
  return (
    <section id="ai-paths" className="card insights ai-paths" aria-busy={busy}>
      <h2>
        <span className="spark" aria-hidden="true">✦</span> {text.title}
      </h2>
      <p className="muted">{note ?? text.note(types[from.type].name)}</p>
      <p className="paths-from">
        <span className="ai-chip" style={{ "--ai": AI_COLOR[from.type] } as React.CSSProperties}>
          {types[from.type].name}
        </span>
        <span className="muted">
          {meters.exposure.name} {from.exposure} · {meters.human.name} {from.human} · {meters.demand.name} {from.demand}
        </span>
      </p>
      {data.paths.length === 0 ? (
        <p className="empty">{text.none}</p>
      ) : (
        <ol className="paths">
          {data.paths.map((path) => (
            <li key={path.id} style={{ "--ai": AI_COLOR[path.type] } as React.CSSProperties}>
              <div className="bar-head">
                <strong>{label(path, lang)}</strong>
                <span className="ai-chip">{types[path.type].name}</span>
              </div>
              <p className="overlap">
                {whole(path.skills)}
                <small>
                  {text.overlap} · {text.fit(whole(path.fit))}
                  {path.postings ? ` · ${text.postings(path.postings)}` : ""}
                </small>
              </p>
              <p className="compare">
                {text.compare}:{" "}
                <b>
                  {from.exposure} → {path.exposure}
                </b>{" "}
                ·{" "}
                <b>
                  {from.human} → {path.human}
                </b>{" "}
                ·{" "}
                <b>
                  {from.demand} → {path.demand}
                </b>
              </p>
              {path.learn.length > 0 ? (
                <div className="adds" aria-label={text.add}>
                  <span className="label" style={{ border: 0, padding: 0 }}>{text.add}:</span>
                  {path.learn.map((skill) => (
                    <span key={skill.id}>
                      + {label(skill, lang)}
                      {skill.near && <em>{text.near(skill.near)}</em>}
                      {courses && <CourseLinks skill={skill.name} label={money.label} />}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="muted">{text.nothingToAdd}</p>
              )}
              {onPlan && (
                <button type="button" className="quiet" onClick={() => onPlan(path.id)}>
                  {text.plan}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="muted small">{text.basis}</p>
      {courses && <p className="muted small">{money.disclosure}</p>}
    </section>
  );
}
