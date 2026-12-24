"use client";

import Link from "next/link";
import { useState } from "react";
import type { Report } from "@/app/report";
import { t, type Lang } from "@/app/text";

// Pins saved from this browser, with the code that finds or deletes them.
// "Delete my data" on the analysis page goes through this list too.
export const PINS_KEY = "myjob-pins";
export type OwnPin = { id: string; token: string };
export const readOwnPins = (): OwnPin[] => {
  try {
    return JSON.parse(localStorage.getItem(PINS_KEY) ?? "[]");
  } catch {
    return [];
  }
};

// Named in text.pin.colors, in this order. The first, blue, is every new pin's colour.
export const PIN_COLORS = ["#257de0", "#f47230", "#00a884", "#8e5bd0", "#d9434e", "#d9a400", "#1697a6", "#6b7280"];
export const DEFAULT_PIN_COLOR = PIN_COLORS[0];
const GENDERS = ["NO_INFO", "MALE", "FEMALE"] as const;

type PinText = ReturnType<typeof t>["pin"];
type ErrorKey = keyof PinText["errors"];

// The colours an owner can give their pin, on the map once it is saved.
export function PinColors({ value, lang, busy, onPick }: { value: string; lang: Lang; busy?: boolean; onPick: (color: string) => void }) {
  const text = t(lang).pin;
  return (
    <fieldset className="swatches small" disabled={busy}>
      <legend className="label">{text.color}</legend>
      {PIN_COLORS.map((color, index) => (
        <label key={color} title={text.colors[index]}>
          <input type="radio" name="pin-color" checked={value === color} onChange={() => onPick(color)} />
          <span className="dot" style={{ background: color }} />
          <span className="sr-only">{text.colors[index]}</span>
        </label>
      ))}
      <label className="custom" title={text.custom}>
        <input type="color" value={value} aria-label={text.custom} onChange={(event) => onPick(event.target.value.toLowerCase())} />
      </label>
    </fieldset>
  );
}

// "Pin me": puts the report on the full map as a blue pin; the colour can be changed on the map later.
export function PinMe({ report, lang }: { report: Report; lang: Lang }) {
  const text = t(lang).pin;
  const [hidden, setHidden] = useState(false);
  const [birth, setBirth] = useState("");
  const [gender, setGender] = useState<(typeof GENDERS)[number]>("NO_INFO");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [saved, setSaved] = useState<{ id: string; code: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function save() {
    if (hidden && !/^\d{8}$/.test(birth)) return setError("birth_date");
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/pins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang, report, color: DEFAULT_PIN_COLOR, birth_date: hidden ? birth : null, gender: hidden ? gender : "NO_INFO" }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return setError(body.error in text.errors ? body.error : "failed");
      localStorage.setItem(PINS_KEY, JSON.stringify([...readOwnPins(), { id: body.id, token: body.code }]));
      setSaved(body);
    } catch {
      setError("failed");
    } finally {
      setSaving(false);
    }
  }

  if (saved) {
    return (
      <section className="card form pin-me">
        <h2>{text.title}</h2>
        <p>{text.done}</p>
        <div className="pin-code">
          <span className="label">{text.codeTitle}</span>
          <code>{saved.code}</code>
          <button type="button" className="quiet" onClick={() => navigator.clipboard.writeText(saved.code).then(() => setCopied(true))}>
            {copied ? text.copied : text.copy}
          </button>
        </div>
        <p className="muted">{text.codeNote}</p>
        <Link href={`/map?pin=${saved.id}&lang=${lang}`} data-stay target="_blank" className="button">
          {text.open}
        </Link>
      </section>
    );
  }

  return (
    <section className="card form pin-me">
      <h2>{text.title}</h2>
      <p className="muted">{text.intro}</p>
      <p className="muted">{text.colorLater}</p>
      <label className="check">
        <input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.target.checked)} />
        <span>{text.hidden}</span>
      </label>
      <p className="muted">{text.hiddenNote}</p>
      {hidden && (
        <div className="pin-hidden">
          <label className="field">
            <span className="label">{text.birth}</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              placeholder="19900214"
              value={birth}
              onChange={(event) => setBirth(event.target.value.replace(/\D/g, ""))}
            />
          </label>
          <label className="field">
            <span className="label">{text.gender}</span>
            <select value={gender} onChange={(event) => setGender(event.target.value as typeof gender)}>
              {GENDERS.map((value) => (
                <option key={value} value={value}>
                  {text.genders[value]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <button type="button" disabled={saving} onClick={save}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className="pin-icon">
          <path d="M12 22s7-7.1 7-12.5a7 7 0 1 0-14 0C5 14.9 12 22 12 22Z" fill={DEFAULT_PIN_COLOR} stroke="currentColor" strokeWidth="1.5" />
        </svg>
        {saving ? text.saving : text.button}
      </button>
      {error && (
        <p className="error" role="alert">
          {text.errors[error]}
        </p>
      )}
    </section>
  );
}
