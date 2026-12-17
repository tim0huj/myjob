"use client";

import { useEffect, useRef } from "react";

const format = (n: number) => Math.round(n).toLocaleString("en-US");

// A number that counts up to its value when the page opens.
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const started = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.min(1, (now - started) / 1800);
      node.textContent = format(value * (1 - Math.pow(1 - progress, 4)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(frame);
      node.textContent = format(value);
    };
  }, [value]);
  return (
    <span ref={ref} className="value">
      {format(value)}
    </span>
  );
}
