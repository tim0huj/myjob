"use client";

import { useEffect, useRef, useState } from "react";
import { label, type Report } from "@/app/report";
import { t, type Lang } from "@/app/text";
import type { FitRow, Insights as Data } from "@/lib/insightsStore";
import { affiliateOn } from "@/lib/monetize";
import { AiPaths } from "./AiPaths";
import { CourseLinks } from "./CourseLinks";
import { readOwnPins } from "./PinMe";

type Text = ReturnType<typeof t>["insights"];
type ErrorKey = keyof Text["errors"];

const whole = (value: number) => `${Math.round(value * 100)}%`;
// By the rounded figure, so that a shown 70% is never called medium.
const band = (value: number) => (Math.round(value * 100) >= 70 ? "high" : Math.round(value * 100) >= 40 ? "medium" : "low");

function FitList({ rows, chosen, text, lang, onChoose }: { rows: FitRow[]; chosen: string | null; text: Text; lang: Lang; onChoose: (id: string) => void }) {
  return (
    <ol className="fits">
      {rows.map((row) => (
        <li key={row.id}>
          <button type="button" className={row.id === chosen ? "fit chosen" : "fit"} aria-pressed={row.id === chosen} onClick={() => onChoose(row.id)}>
            <span className="bar-head">
              <span>{label(row, lang)}</span>
              <span className="value">
                {whole(row.fit)} · {text.bands[band(row.fit)]}
              </span>
            </span>
            <span className="track">
              <span className={`bar ${band(row.fit)}`} style={{ width: whole(row.fit) }} />
            </span>
            <span className="muted">{text.parts(whole(row.experience), whole(row.skills))}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

// Under the report: how well the person fits occupations, what to grow for one of
// them, and the pins on the map most like them.
export function Insights({ report, lang }: { report: Report; lang: Lang }) {
  const text = t(lang).insights;
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, setBusy] = useState(true);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ id: string; name: string; ko?: string }[] | null>(null);
  const latest = useRef(0);
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Asks for the insights; answers with the data, or with the reason it failed.
  async function ask(target: string | null): Promise<Data | ErrorKey> {
    try {
      const response = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report, target, own_pins: readOwnPins().map((pin) => pin.id) }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.own) return body as Data;
      return body.error in text.errors ? (body.error as ErrorKey) : "failed";
    } catch {
      return "failed";
    }
  }

  function take(turn: number, answer: Data | ErrorKey) {
    if (turn !== latest.current) return; // a newer choice was made meanwhile
    if (typeof answer === "string") setError(answer);
    else setData(answer);
    setBusy(false);
  }

  function load(target: string | null) {
    const turn = ++latest.current;
    setBusy(true);
    setError(null);
    void ask(target).then((answer) => take(turn, answer));
  }

  // Once, when the report appears. A changed report remounts this component (see its key).
  useEffect(() => {
    const turn = ++latest.current;
    void ask(null).then((answer) => take(turn, answer));
    return () => clearTimeout(typing.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function search(value: string) {
    setQuery(value);
    clearTimeout(typing.current);
    if (value.trim().length < 2) return setFound(null);
    typing.current = setTimeout(async () => {
      const response = await fetch(`/api/insights?q=${encodeURIComponent(value.trim())}`).catch(() => null);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      setFound(body?.occupations ?? []);
    }, 300);
  }

  if (!data) {
    return (
      <section className="card insights">
        <h2>{text.fitTitle}</h2>
        {error ? (
          <>
            <p className="error" role="alert">
              {text.errors[error]}
            </p>
            <div className="actions">
              <button type="button" className="quiet" onClick={() => load(null)}>
                {text.retry}
              </button>
            </div>
          </>
        ) : (
          <p className="status" role="status">
            {text.loading}
          </p>
        )}
      </section>
    );
  }

  const target = data.target;
  return (
    <>
      <section className="card insights" aria-busy={busy}>
        <h2>{text.fitTitle}</h2>
        <p className="muted">{text.fitNote}</p>
        {data.own.length > 0 && (
          <>
            <h3>{text.own}</h3>
            <FitList rows={data.own} chosen={target?.id ?? null} text={text} lang={lang} onChoose={load} />
          </>
        )}
        {data.others.length > 0 && (
          <>
            <h3>{text.others}</h3>
            <FitList rows={data.others} chosen={target?.id ?? null} text={text} lang={lang} onChoose={load} />
          </>
        )}
        <label className="field lookup">
          <span className="label">{text.search}</span>
          <input type="text" value={query} autoComplete="off" spellCheck={false} onChange={(event) => search(event.target.value)} />
        </label>
        <p className="muted">{text.searchHint}</p>
        {found && found.length === 0 && <p className="empty">{text.noResults}</p>}
        {found && found.length > 0 && (
          <div className="chips">
            {found.map((item) => (
              <button
                key={item.id}
                type="button"
                className="quiet"
                onClick={() => {
                  setFound(null);
                  setQuery("");
                  load(item.id);
                }}
              >
                {label(item, lang)}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {text.errors[error]}
          </p>
        )}
      </section>

      {data.ai && <AiPaths data={data.ai} lang={lang} busy={busy} onPlan={load} />}

      {target && (
        <section className="card insights" aria-busy={busy}>
          <h2>{text.growthTitle(label(target, lang))}</h2>
          <p className="muted">
            {text.growthNote(whole(target.fit))} {text.parts(whole(target.experience), whole(target.skills))}.
            {target.essential.total > 0 && ` ${text.essential(target.essential.held, target.essential.total)}`}
          </p>
          {target.learn.length > 0 ? (
            <>
              <h3>{text.learn}</h3>
              <ol className="grow">
                {target.learn.map((skill) => (
                  <li key={skill.id}>
                    <span>{label(skill, lang)}</span>
                    <span className="muted">
                      {[skill.essential ? text.essentialMark : null, skill.near ? text.near(skill.near) : null].filter(Boolean).join(" · ")}
                    </span>
                    <CourseLinks skill={skill.name} label={t(lang).money.courses.label} />
                  </li>
                ))}
              </ol>
              {affiliateOn() && <p className="muted small">{t(lang).money.courses.disclosure}</p>}
            </>
          ) : (
            <p className="empty">{text.nothingToLearn}</p>
          )}
          {target.raise.length > 0 && (
            <>
              <h3>{text.raise}</h3>
              <ol className="grow">
                {target.raise.map((skill) => (
                  <li key={skill.id}>
                    <span>{label(skill, lang)}</span>
                    <span className="muted">{text.level(skill.level)}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {target.have.length > 0 && (
            <>
              <h3>{text.have}</h3>
              <p className="held">
                {target.have.map((skill) => (skill.level ? `${label(skill, lang)} (${text.level(skill.level)})` : label(skill, lang))).join(" · ")}
              </p>
            </>
          )}
          <p className="muted small">{text.limits}</p>
        </section>
      )}

      <section className="card insights">
        <h2>{text.similarTitle}</h2>
        <p className="muted">{text.similarNote}</p>
        {data.similar.length === 0 ? (
          <p className="empty">{text.noSimilar(data.pins)}</p>
        ) : (
          <ol className="grow similar">
            {data.similar.map((pin) => (
              <li key={pin.id}>
                <span>
                  <span className="swatch round" style={{ background: pin.color }} /> <strong>{pin.occupation}</strong>{" "}
                  <span className="muted">
                    {[text.similarity(whole(pin.score)), pin.shared.length > 0 ? `${text.shared}: ${pin.shared.join(", ")}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <a href={`/map?pin=${pin.id}&lang=${lang}`} data-stay target="_blank" rel="noreferrer">
                  {text.seePin}
                </a>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
