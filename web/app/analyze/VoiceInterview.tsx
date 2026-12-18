"use client";

import { useEffect, useRef, useState } from "react";
import type { t } from "../text";
import { MAX_INTERVIEW } from "./tempFiles";

type Text = ReturnType<typeof t>["form"]["interview"];
type Props = { lang: "en" | "ko"; text: Text; value: string; onChange: (value: string) => void };

// The part of the browser's speech recognition this needs (not every TypeScript version describes it).
type Heard = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<Heard> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

// The person describes their work out loud and the browser turns it into text, which
// they can correct by hand. Only the text is used; no recording is made or sent to the site.
// Where the browser cannot do this, the box still works for typing.
export function VoiceInterview({ lang, text, value, onChange }: Props) {
  const [listening, setListening] = useState(false);
  const [hearing, setHearing] = useState(""); // words not yet settled
  const [problem, setProblem] = useState<"unsupported" | "blocked" | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const wanted = useRef(false); // the browser stops by itself after a pause; restart while this holds
  const latest = useRef(value);

  useEffect(() => {
    latest.current = value;
  }, [value]);

  useEffect(
    () => () => {
      wanted.current = false;
      recognition.current?.abort();
    },
    [],
  );

  function stop() {
    wanted.current = false;
    recognition.current?.stop();
    setListening(false);
    setHearing("");
  }

  function start() {
    const speech = window as SpeechWindow;
    const Api = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
    if (!Api) return setProblem("unsupported");
    setProblem(null);
    const session = new Api();
    session.lang = lang === "ko" ? "ko-KR" : "en-US";
    session.continuous = true;
    session.interimResults = true;
    session.onresult = (event) => {
      let unsettled = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const heard = event.results[i][0].transcript;
        if (!event.results[i].isFinal) unsettled += heard;
        else if (heard.trim()) {
          const joined = `${latest.current.trimEnd()} ${heard.trim()}`.trim().slice(0, MAX_INTERVIEW);
          latest.current = joined;
          onChange(joined);
        }
      }
      setHearing(unsettled);
    };
    session.onerror = (event) => {
      if (["not-allowed", "service-not-allowed", "audio-capture"].includes(event.error)) {
        wanted.current = false;
        setProblem("blocked");
      }
    };
    session.onend = () => {
      setHearing("");
      if (wanted.current && latest.current.length < MAX_INTERVIEW) {
        try {
          session.start();
          return;
        } catch {
          wanted.current = false;
        }
      }
      wanted.current = false;
      setListening(false);
    };
    recognition.current = session;
    wanted.current = true;
    try {
      session.start();
      setListening(true);
    } catch {
      wanted.current = false;
      setProblem("blocked");
    }
  }

  return (
    <div className="field interview">
      <span className="label">{text.title}</span>
      <p className="muted">{text.ask}</p>
      <ul className="muted prompts">
        {text.prompts.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className={listening ? "mic on" : "mic"} aria-pressed={listening} onClick={listening ? stop : start}>
          <span className="dot" aria-hidden="true" />
          {listening ? text.stop : text.start}
        </button>
        {value && (
          <button type="button" className="quiet" onClick={() => (stop(), onChange(""))}>
            {text.clear}
          </button>
        )}
      </div>
      {listening && (
        <p className="muted" role="status" aria-live="polite">
          {hearing || text.listening}
        </p>
      )}
      {problem && (
        <p className="error" role="alert">
          {text[problem]}
        </p>
      )}
      <textarea
        rows={6}
        maxLength={MAX_INTERVIEW}
        placeholder={text.placeholder}
        aria-label={text.title}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="muted">{text.privacy}</p>
    </div>
  );
}
