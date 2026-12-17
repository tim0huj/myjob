"use client";

import { useState } from "react";
import { percent, type Report } from "@/app/report";
import { t, type Lang } from "@/app/text";
import { calibrate, NOT_USED, SHARE_AS_IS, summary, type Answers, type Question } from "@/lib/survey";

type Props = {
  original: Report; // the report as worked out from the documents alone
  lang: Lang;
  code: string;
  onChange: (report: Report) => void; // the corrected report, or the original again
};

type Stage = "offer" | "loading" | "asking" | "applied";

// The follow-up survey under a report: asks about each skill and occupation,
// then hands back the report corrected by the answers.
export function Survey({ original, lang, code, onChange }: Props) {
  const all = t(lang);
  const text = all.survey;
  const [stage, setStage] = useState<Stage>("offer");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [applied, setApplied] = useState(false); // the report on screen carries the answers
  const [error, setError] = useState<keyof typeof all.form.errors | null>(null);

  const skillName = new Map(original.skills.map((skill) => [skill.id, skill.name]));
  const occupation = new Map([...original.occupations, ...(original.minor_occupations ?? [])].map((o) => [o.id, o]));
  const answered = questions.filter((q) => answers[q.id] !== undefined).length;

  async function start() {
    setError(null);
    if (questions.length > 0) return setStage("asking");
    setStage("loading");
    try {
      const response = await fetch("/api/survey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, lang, report: original }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(body.questions)) {
        setError(body.error in all.form.errors ? body.error : response.status === 504 ? "timeout" : "failed");
        return setStage("offer");
      }
      // The share questions start on "about right", so only a real correction needs a click.
      setAnswers(
        Object.fromEntries(
          (body.questions as Question[]).filter((q) => q.kind === "share").map((q) => [q.id, SHARE_AS_IS]),
        ),
      );
      setQuestions(body.questions);
      setStage("asking");
    } catch {
      setError("connection");
      setStage("offer");
    }
  }

  function apply() {
    const corrected = calibrate(original, questions, answers);
    onChange(corrected);
    setApplied(true);
    setStage("applied");
    window.scrollTo(0, 0);
    // Recorded without wording, to tune the method. Nothing depends on it.
    void fetch("/api/survey", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lang, summary: summary(original, corrected, questions, answers) }),
    }).catch(() => {});
  }

  function revert() {
    onChange(original);
    setApplied(false);
    setStage("offer");
    window.scrollTo(0, 0);
  }

  const choose = (id: string, value: number) => setAnswers((current) => ({ ...current, [id]: value }));
  const radio = (q: Question, value: number, label: string) => (
    <label key={value} className="option">
      <input type="radio" name={q.id} checked={answers[q.id] === value} onChange={() => choose(q.id, value)} />
      <span>{label}</span>
    </label>
  );
  const group = (kind: Question["kind"]) => questions.filter((q) => q.kind === kind);

  if (stage === "offer" || stage === "loading") {
    return (
      <section className="card form survey">
        <h2>{text.title}</h2>
        <p className="muted">{text.intro}</p>
        {stage === "loading" ? (
          <p role="status" aria-live="polite">
            {text.loading}
          </p>
        ) : (
          <button type="button" onClick={start}>
            {text.start}
          </button>
        )}
        {error && (
          <p className="error" role="alert">
            {all.form.errors[error]}
          </p>
        )}
      </section>
    );
  }

  if (stage === "applied") {
    return (
      <section className="card form survey">
        <h2>{text.title}</h2>
        <p>{text.applied(answered)}</p>
        <div className="actions">
          <button type="button" className="quiet" onClick={() => setStage("asking")}>
            {text.edit}
          </button>
          <button type="button" className="quiet" onClick={revert}>
            {text.revert}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="card form survey">
      <h2>{text.title}</h2>
      <p className="muted">{text.asking}</p>

      {group("level").length > 0 && (
        <>
          <h3>{text.skillsTitle}</h3>
          <p className="muted">{text.skillsNote}</p>
          {group("level").map((q) =>
            q.kind !== "level" ? null : (
              <fieldset key={q.id}>
                <legend>
                  <strong>{skillName.get(q.skill_id)}</strong>
                  <span>{q.text}</span>
                </legend>
                {q.options.map((option, i) => radio(q, i, option))}
                {radio(q, NOT_USED, text.notUsed)}
              </fieldset>
            ),
          )}
        </>
      )}

      {group("share").length + group("focus").length > 0 && (
        <>
          <h3>{text.occupationsTitle}</h3>
          <p className="muted">{text.occupationsNote}</p>
          {group("share").map((q) => {
            const item = q.kind === "share" ? occupation.get(q.occupation_id) : undefined;
            if (!item) return null;
            return (
              <fieldset key={q.id}>
                <legend>
                  <strong>{item.name}</strong>
                  <span>{text.shareQuestion(percent(item.share))}</span>
                </legend>
                {text.shareOptions.map((option, i) => radio(q, i, option))}
              </fieldset>
            );
          })}
          {group("focus").map((q) =>
            q.kind !== "focus" ? null : (
              <fieldset key={q.id}>
                <legend>
                  <span>{q.text}</span>
                </legend>
                {q.options.map((option, i) => radio(q, i, option.text))}
              </fieldset>
            ),
          )}
        </>
      )}

      <p className="muted">{text.progress(answered, questions.length)}</p>
      <div className="actions">
        <button type="button" disabled={answered === 0} onClick={apply}>
          {text.apply}
        </button>
        <button type="button" className="quiet" onClick={() => setStage(applied ? "applied" : "offer")}>
          {text.later}
        </button>
      </div>
    </section>
  );
}
