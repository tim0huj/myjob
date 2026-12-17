"use client";

import { useState } from "react";
import { percent } from "@/app/report";

export type Slice = { key: string; label: string; value: number; color: string };

const SIZE = 220;
const RADIUS = 86;
const WIDTH = 30;
const GAP = 0.012; // share of the ring left open between slices

function arc(start: number, end: number) {
  const point = (turn: number) => {
    const angle = turn * 2 * Math.PI - Math.PI / 2;
    return `${SIZE / 2 + RADIUS * Math.cos(angle)} ${SIZE / 2 + RADIUS * Math.sin(angle)}`;
  };
  return `M ${point(start)} A ${RADIUS} ${RADIUS} 0 ${end - start > 0.5 ? 1 : 0} 1 ${point(end)}`;
}

// Ring of shares with a legend that doubles as the table of values.
export function Donut({ slices, title }: { slices: Slice[]; title: string }) {
  const [active, setActive] = useState<string | null>(null);
  const shown = slices.find((slice) => slice.key === active) ?? slices[0];
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((sum, s) => sum + s.value, 0) / total);

  return (
    <div className="donut">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={title}>
        {slices.map((slice, i) => {
          const start = starts[i];
          const span = slice.value / total;
          const gap = slices.length > 1 ? GAP / 2 : 0;
          return (
            <path
              key={slice.key}
              d={arc(start + gap, Math.max(start + gap, start + span - gap) - (span >= 1 ? 0.0001 : 0))}
              fill="none"
              stroke={slice.color}
              strokeWidth={active === slice.key ? WIDTH + 6 : WIDTH}
              opacity={active && active !== slice.key ? 0.45 : 1}
              onMouseEnter={() => setActive(slice.key)}
              onMouseLeave={() => setActive(null)}
            />
          );
        })}
        {shown && (
          <>
            <text x="50%" y="48%" textAnchor="middle" className="donut-value">
              {percent(shown.value)}
            </text>
            <text x="50%" y="60%" textAnchor="middle" className="donut-label">
              {shown.label.length > 24 ? `${shown.label.slice(0, 23)}…` : shown.label}
            </text>
          </>
        )}
      </svg>
      <ul className="legend">
        {slices.map((slice) => (
          <li
            key={slice.key}
            onMouseEnter={() => setActive(slice.key)}
            onMouseLeave={() => setActive(null)}
            className={active === slice.key ? "active" : undefined}
          >
            <span className="swatch" style={{ background: slice.color }} />
            <span className="name">{slice.label}</span>
            <span className="value">{percent(slice.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
