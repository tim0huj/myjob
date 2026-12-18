"use client";

import { useSyncExternalStore } from "react";
import { t, type Lang } from "@/app/text";

// The site has two ways of looking at a career: the job mix (default) and the AI impact.
// The choice lives on <html data-mode> so that styles can follow it, and in the browser's
// storage so that it holds from page to page (app/layout.tsx applies it before the first paint).
export const MODE_KEY = "myjob-mode";
const CHANGED = "myjob-mode-changed";

const isAi = () => document.documentElement.dataset.mode === "ai";

function subscribe(listener: () => void) {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

export function useAiMode() {
  return useSyncExternalStore(subscribe, isAi, () => false);
}

function setMode(ai: boolean) {
  if (ai) document.documentElement.dataset.mode = "ai";
  else delete document.documentElement.dataset.mode;
  try {
    if (ai) localStorage.setItem(MODE_KEY, "ai");
    else localStorage.removeItem(MODE_KEY);
  } catch {
    // Storage can be switched off; the choice then lasts for this page only.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function ModeSwitch({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  const text = t(lang).ai;
  const ai = useAiMode();
  return (
    <div className={compact ? "mode-switch compact" : "mode-switch"} role="group" aria-label={text.switchLabel}>
      <button type="button" aria-pressed={!ai} onClick={() => setMode(false)}>
        {text.modes.job}
      </button>
      <button type="button" aria-pressed={ai} onClick={() => setMode(true)}>
        <span className="spark" aria-hidden="true">✦</span> {compact ? "AI" : text.modes.ai}
      </button>
    </div>
  );
}
