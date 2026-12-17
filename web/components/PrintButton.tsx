"use client";

import { useEffect } from "react";

// Saves the report as a PDF through the browser's own print window, which keeps the
// text selectable and works in every language. Folded parts are opened for the PDF
// and folded again afterwards.
export function PrintButton({ label, note, title }: { label: string; note: string; title?: string }) {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    let before: string | null = null;
    let printing = false;
    const open = () => {
      if (printing) return; // some browsers announce the same print twice
      printing = true;
      opened = [...document.querySelectorAll<HTMLDetailsElement>("details:not([open])")];
      for (const part of opened) part.open = true;
      if (title) {
        before = document.title;
        document.title = title; // becomes the suggested file name
      }
    };
    const close = () => {
      for (const part of opened) part.open = false;
      opened = [];
      if (before !== null) document.title = before;
      before = null;
      printing = false;
    };
    window.addEventListener("beforeprint", open);
    window.addEventListener("afterprint", close);
    return () => {
      window.removeEventListener("beforeprint", open);
      window.removeEventListener("afterprint", close);
    };
  }, [title]);

  return (
    <div className="pdf no-print">
      <button type="button" onClick={() => window.print()}>
        {label}
      </button>
      <p className="muted">{note}</p>
    </div>
  );
}
