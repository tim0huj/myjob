import { label } from "@/app/report";
import { t, type Lang } from "@/app/text";
import { SKILL_AI_KINDS, type SkillAiKind } from "@/lib/aiImpact";
import { aiWeek, WEEK_HOURS } from "@/lib/aiWeek";

type Part = SkillAiKind | "new";
const PARTS: Part[] = [...SKILL_AI_KINDS, "new"];

type Props = {
  report: Parameters<typeof aiWeek>[0];
  lang: Lang;
  className?: string;
  note?: string;
};

function WeekBar({ hours, label, names }: { hours: Partial<Record<Part, number>>; label: string; names: Record<Part, string> }) {
  const shown = PARTS.filter((part) => (hours[part] ?? 0) > 0);
  return (
    <div className="week-bar" role="img" aria-label={`${label}: ${shown.map((part) => `${names[part]} ${hours[part]}`).join(", ")}`}>
      {shown.map((part) => (
        <span key={part} className={`week-part ${part}`} style={{ flexGrow: hours[part] }} title={`${names[part]} ${hours[part]}`}>
          {hours[part]! >= 2 ? hours[part] : ""}
        </span>
      ))}
    </div>
  );
}

// "My week with AI": the working week divided by what AI is likely to do with each part (lib/aiWeek.ts).
export function AiWeekCard({ report, lang, className = "", note }: Props) {
  const text = t(lang).aiWeek;
  const kinds = t(lang).ai.skillKinds;
  const week = aiWeek(report, text.other);
  if (!week) return null;
  const hours = (n: number) => text.hours(n);

  return (
    <section className={`card week-card ${className}`.trim()}>
      <h2>
        <span className="spark" aria-hidden="true">✦</span> {text.title}
      </h2>
      <p className="muted">{note ?? text.note}</p>
      {week.even && <p className="muted small">{text.even}</p>}
      <p className="week-headline">{text.headline(String(week.freed))}</p>

      <div className="bar-head week-label">
        <span className="label">{text.now}</span>
        <span className="muted">{hours(WEEK_HOURS)}</span>
      </div>
      <WeekBar hours={week.now} label={text.now} names={text.kinds} />
      <div className="bar-head week-label">
        <span className="label">{text.after}</span>
        <span className="muted">{hours(WEEK_HOURS)}</span>
      </div>
      <WeekBar hours={week.after} label={text.after} names={text.kinds} />
      <ul className="week-legend">
        {PARTS.map((part) => (
          <li key={part}>
            <span className={`swatch week-part ${part}`} /> {text.kinds[part]}
          </li>
        ))}
      </ul>

      <div className="week-grid">
        <div>
          <p className="label">{text.tasksTitle}</p>
          <ol className="week-tasks">
            {week.tasks.map((task) => (
              <li key={task.id}>
                <span className={`swatch week-part ${task.kind}`} title={kinds[task.kind].name} />
                <span className="name">{label(task, lang)}</span>
                <span className="muted">{hours(task.now)}</span>
                <span className={task.after < task.now ? "less" : task.after > task.now ? "more" : undefined}>→ {hours(task.after)}</span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <p className="label">{text.freedTitle}</p>
          <p className="week-freed">
            <strong>{hours(week.freed)}</strong> <span className="muted">{text.yearly(week.yearly)}</span>
          </p>
          <p className="label">{text.spendTitle}</p>
          <ul className="grow">
            <li>
              <span>{text.back}</span>
              <strong>+{hours(week.back)}</strong>
            </li>
            <li>
              <span>{text.added}</span>
              <strong>+{hours(week.added)}</strong>
            </li>
          </ul>
          <p className="week-summary">{text.summary(String(week.back), String(week.added))}</p>
        </div>
      </div>
      <p className="muted small">{text.basis}</p>
    </section>
  );
}
