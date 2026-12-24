import { gapPoints } from "@/lib/aiGap";
import { t, type Lang } from "@/app/text";

// "Could do" against "already does" per occupational group, as a radar chart.
// Drawn on the server; no data is loaded.

const SIZE = 640;
const HEIGHT = 520;
const CX = SIZE / 2;
const CY = HEIGHT / 2;
const R = 180;
const RINGS = [0.25, 0.5, 0.75, 1];

export function AiGapChart({ lang }: { lang: Lang }) {
  const text = t(lang).ai.gap;
  const points = gapPoints();
  const angle = (index: number) => (index / points.length) * Math.PI * 2 - Math.PI / 2;
  const at = (index: number, value: number) => [CX + Math.cos(angle(index)) * R * value, CY + Math.sin(angle(index)) * R * value] as const;
  const shape = (pick: (index: number) => number) => points.map((_, index) => at(index, pick(index)).map((n) => n.toFixed(1)).join(",")).join(" ");
  const summary = points
    .map((point) => `${text.groups[point.code]}: ${text.estimate} ${Math.round(point.estimate * 100)}%, ${text.observed} ${Math.round(point.observed * 100)}%`)
    .join("; ");
  const widest = points.reduce((best, point) => (point.estimate - point.observed > best.estimate - best.observed ? point : best), points[0]);

  return (
    <section className="card ai-gap">
      <h2>{text.title}</h2>
      <p className="muted">{text.lead}</p>
      <svg viewBox={`0 0 ${SIZE} ${HEIGHT}`} role="img" aria-label={`${text.title}. ${summary}`}>
        {RINGS.map((ring) => (
          <polygon key={ring} className="ring" points={shape(() => ring)} />
        ))}
        {points.map((point, index) => {
          const [x, y] = at(index, 1);
          return <line key={point.code} className="ring" x1={CX} y1={CY} x2={x} y2={y} />;
        })}
        {RINGS.slice(0, -1).map((ring) => (
          <text key={ring} className="scale" x={CX + 4} y={CY - R * ring - 3}>
            {Math.round(ring * 100)}%
          </text>
        ))}
        <polygon className="estimate" points={shape((index) => points[index].estimate)} />
        <polygon className="observed" points={shape((index) => points[index].observed)} />
        {points.map((point, index) => {
          const [ex, ey] = at(index, point.estimate);
          const [ox, oy] = at(index, point.observed);
          const [lx, ly] = at(index, 1.09);
          const cos = Math.cos(angle(index));
          return (
            <g key={point.code}>
              <circle className="estimate-dot" cx={ex} cy={ey} r={3.5} />
              <circle className="observed-dot" cx={ox} cy={oy} r={3.5} />
              <text className="axis" x={lx} y={ly} textAnchor={Math.abs(cos) < 0.15 ? "middle" : cos > 0 ? "start" : "end"} dominantBaseline="middle">
                {text.groups[point.code]}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="ai-gap-legend">
        <li>
          <span className="swatch estimate" /> {text.estimateLong}
        </li>
        <li>
          <span className="swatch observed" /> {text.observedLong}
        </li>
      </ul>
      <p className="why">{text.reading(text.groups[widest.code], Math.round(widest.estimate * 100), Math.round(widest.observed * 100))}</p>
      <p className="muted small">
        {text.basis}{" "}
        <a href="https://huggingface.co/datasets/Anthropic/EconomicIndex" data-stay target="_blank" rel="noreferrer">
          Anthropic Economic Index
        </a>
      </p>
    </section>
  );
}
