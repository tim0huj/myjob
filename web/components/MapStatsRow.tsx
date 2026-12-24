import type { CSSProperties } from "react";
import { t, type Lang } from "@/app/text";
import { AI_COLOR } from "@/components/AiImpactCard";
import { AI_TYPES } from "@/lib/aiImpact";
import type { MapStats } from "@/lib/stats";
import { AI_BUCKETS, type AiBucket, type AiSplit } from "@/lib/statsAi";

const PARTS = ["occupations", "skills", "aliases", "links"] as const;
const SIZE = 64;
const RADIUS = 24;
const WIDTH = 9;
const GAP = 0.015; // share of the ring left open between slices

const COLOR: Record<AiBucket, string> = { ...AI_COLOR, none: "var(--line)" };

function arc(start: number, end: number) {
  const point = (turn: number) => {
    const angle = turn * 2 * Math.PI - Math.PI / 2;
    return `${(SIZE / 2 + RADIUS * Math.cos(angle)).toFixed(2)} ${(SIZE / 2 + RADIUS * Math.sin(angle)).toFixed(2)}`;
  };
  return `M ${point(start)} A ${RADIUS} ${RADIUS} 0 ${end - start > 0.5 ? 1 : 0} 1 ${point(end)}`;
}

const pct = (value: number, total: number) => `${Math.round((value / total) * 100)}%`;

// A small ring of how one count splits by AI impact; each slice names itself on hover.
function MiniDonut({ split, names, label }: { split: AiSplit; names: Record<AiBucket, string>; label: (parts: string) => string }) {
  const total = AI_BUCKETS.reduce((sum, bucket) => sum + split[bucket], 0);
  if (total === 0) return null;
  const shown = AI_BUCKETS.filter((bucket) => split[bucket] > 0);
  const starts = shown.map((_, i) => shown.slice(0, i).reduce((sum, bucket) => sum + split[bucket], 0) / total);
  const parts = shown.map((bucket) => `${names[bucket]} ${pct(split[bucket], total)}`).join(", ");
  return (
    <svg className="stat-donut" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label(parts)}>
      {shown.map((bucket, i) => {
        const start = starts[i];
        const span = split[bucket] / total;
        const gap = shown.length > 1 && span > GAP * 2 ? GAP / 2 : 0;
        const d = arc(start + gap, start + span - gap - (span >= 1 ? 0.0001 : 0));
        return (
          <path key={bucket} d={d} fill="none" stroke={COLOR[bucket]} strokeWidth={WIDTH}>
            <title>{`${names[bucket]}: ${split[bucket].toLocaleString("en-US")} (${pct(split[bucket], total)})`}</title>
          </path>
        );
      })}
    </svg>
  );
}

// The map's four counts, each with a ring of how it splits by the four AI types.
export function MapStatsRow({ stats, lang }: { stats: MapStats; lang: Lang }) {
  const text = t(lang);
  const labels = text.home.stats;
  const ai = text.home.statsAi;
  const typeNames = { ...Object.fromEntries(AI_TYPES.map((type) => [type, text.ai.types[type].name])), none: ai.none } as Record<AiBucket, string>;
  const skillNames = { ...ai.skillTypes, none: ai.none };
  return (
    <section className="map-stats" aria-label={labels.occupations}>
      <ul>
        {PARTS.map((part) => (
          <li key={part} className="card">
            <div>
              <strong>{stats[part].toLocaleString("en-US")}</strong>
              <span>{labels[part]}</span>
            </div>
            <MiniDonut
              split={stats.ai[part]}
              names={part === "skills" ? skillNames : typeNames}
              label={(parts) => ai.ring(labels[part], parts)}
            />
          </li>
        ))}
      </ul>
      <ul className="map-stats-legend">
        {AI_TYPES.map((type) => (
          <li key={type} style={{ "--ai": AI_COLOR[type] } as CSSProperties}>
            {typeNames[type]} <span className="muted">· {ai.skillTypes[type]}</span>
          </li>
        ))}
      </ul>
      <p className="muted small">{ai.note}</p>
    </section>
  );
}
