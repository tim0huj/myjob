"use client";

import { useState } from "react";
import { ReportView } from "@/components/ReportView";
import type { Report } from "../report";
import { t, type Lang } from "../text";

type Step = keyof ReturnType<typeof t>["form"]["steps"];
type ErrorKey = keyof ReturnType<typeof t>["form"]["errors"];

export function AnalyzeForm({ lang }: { lang: Lang }) {
  const text = t(lang).form;
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  async function submit(form: FormData) {
    const resume = String(form.get("resume") ?? "").trim();
    const jd = String(form.get("jd") ?? "").trim();
    setError(null);
    setReport(null);
    if (!resume) return setError("invalid");
    setBusy(true);
    setStep("extract");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: String(form.get("code") ?? ""),
          documents: [
            { kind: "resume", text: resume },
            ...(jd ? [{ kind: "job_description", text: jd }] : []),
          ],
        }),
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => ({}));
        return setError(body.error in text.errors ? body.error : "failed");
      }
      // The answer arrives as one JSON object per line.
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        buffer += value ?? "";
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const event = JSON.parse(line);
          if (event.step) setStep(event.step);
          if (event.report) {
            setReport(event.report);
            finished = true;
          }
          if (event.error) {
            setError(event.error in text.errors ? event.error : "failed");
            finished = true;
          }
        }
        if (done) break;
      }
      if (!finished) setError("failed");
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
      setStep(null);
    }
  }

  return (
    <>
      <section className="intro">
        <h1>{text.title}</h1>
        <p className="muted">{text.intro}</p>
      </section>
      <form
        className="card form"
        onSubmit={(event) => {
          event.preventDefault(); // keep what was typed if the analysis fails
          void submit(new FormData(event.currentTarget));
        }}
      >
        <label>
          {text.resume}
          <textarea name="resume" rows={12} required disabled={busy} />
        </label>
        <label>
          {text.jd}
          <textarea name="jd" rows={5} disabled={busy} />
        </label>
        <label>
          {text.code}
          <input name="code" type="password" autoComplete="off" required disabled={busy} />
        </label>
        <button type="submit" disabled={busy}>
          {text.submit}
        </button>
        {busy && (
          <p className="status" role="status">
            {text.working} {step && `(${text.steps[step]})`}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {text.errors[error]}
          </p>
        )}
      </form>
      {report && <ReportView report={report} lang={lang} tag={text.result} />}
    </>
  );
}
