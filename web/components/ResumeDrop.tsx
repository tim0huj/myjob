"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ACCEPT, accepted, clearTemp, MAX_BYTES, putTemp } from "@/app/analyze/tempFiles";
import { t, type Lang } from "@/app/text";

// The sheet in the middle of the front page: takes a resume and starts the analysis.
export function ResumeDrop({ lang }: { lang: Lang }) {
  const text = t(lang);
  const router = useRouter();
  const [over, setOver] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<"too_long" | "unsupported" | "failed" | null>(null);

  // The page stays alive in the background after leaving; be ready again on return.
  useEffect(() => () => setStarting(false), []);

  async function take(file: File | undefined) {
    setOver(false);
    setError(null);
    if (!file || starting) return;
    if (file.size > MAX_BYTES) return setError("too_long");
    if (!accepted(file.name)) return setError("unsupported");
    setStarting(true);
    try {
      // The analysis page picks the file up from the browser's temporary storage.
      await clearTemp();
      await putTemp("resume", file);
      router.push(`/analyze?lang=${lang}&start=1`);
    } catch {
      setStarting(false);
      setError("failed");
    }
  }

  return (
    <div className="sheet-wrap">
      <label
        className={`sheet${over ? " over" : ""}${starting ? " go" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          void take(event.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          accept={ACCEPT}
          disabled={starting}
          onChange={(event) => {
            void take(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <span className="sheet-head" aria-hidden="true">
          <i />
          <b />
          <b />
        </span>
        <span className="sheet-lines" aria-hidden="true">
          <b />
          <b />
          <b />
        </span>
        <strong>{starting ? text.home.drop.starting : over ? text.home.drop.release : text.home.drop.title}</strong>
        <span className="sheet-button">{text.home.drop.choose}</span>
        <small>{text.form.fileHint}</small>
        <em aria-hidden="true" />
      </label>
      {error && (
        <p className="error" role="alert">
          {text.form.errors[error]}
        </p>
      )}
    </div>
  );
}
