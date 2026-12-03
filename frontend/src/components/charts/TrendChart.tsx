import { useId, useState } from "react";
import { ChartLegend } from "./ChartLegend";
import styles from "./Charts.module.css";

export interface TrendSeries<K extends string> {
  key: K;
  label: string;
  color: string;
}

interface TrendChartProps<K extends string> {
  label: string;
  // one point per day, oldest first
  points: ({ date: string } & Record<K, number>)[];
  series: TrendSeries<K>[];
}

const WIDTH = 560;
const HEIGHT = 200;
const PAD = { top: 12, right: 12, bottom: 24, left: 32 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

// a "nice" axis top so gridlines land on whole numbers
function niceMax(value: number) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  const nice = [1, 2, 2.5, 5, 10].map((m) => m * step).find((m) => m >= value / 4);
  return (nice ?? step * 10) * 4;
}

// Daily line chart (one shared y-axis) with a crosshair tooltip and a table fallback.
export function TrendChart<K extends string>({ label, points, series }: TrendChartProps<K>) {
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  if (points.length === 0) return null;

  const peak = Math.max(0, ...points.flatMap((p) => series.map((s) => p[s.key])));
  const top = niceMax(peak);
  const step = points.length > 1 ? PLOT_W / (points.length - 1) : 0;
  const x = (i: number) => PAD.left + i * step;
  const y = (v: number) => PAD.top + PLOT_H - (v / top) * PLOT_H;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(top * f));
  const labelEvery = Math.ceil(points.length / 7);
  const hovered = active === null ? null : points[active];

  return (
    <figure className={styles.figure}>
      <ChartLegend items={series} />
      <div className={styles.trendWrap} onMouseLeave={() => setActive(null)}>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className={styles.trend}
          role="img"
          aria-labelledby={titleId}
        >
          <title id={titleId}>{label}</title>
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={WIDTH - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? styles.axis : styles.grid}
              />
              <text
                x={PAD.left - 8}
                y={y(tick)}
                className={styles.tick}
                textAnchor="end"
                dy="0.32em"
              >
                {tick}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % labelEvery === 0 || i === points.length - 1 ? (
              <text
                key={p.date}
                x={x(i)}
                y={HEIGHT - 6}
                className={styles.tick}
                textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
              >
                {dayLabel(p.date)}
              </text>
            ) : null
          )}
          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
              className={styles.crosshair}
            />
          )}
          {series.map((s) => (
            <polyline
              key={s.key}
              points={points.map((p, i) => `${x(i)},${y(p[s.key])}`).join(" ")}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {active !== null &&
            series.map((s) => (
              <circle
                key={s.key}
                cx={x(active)}
                cy={y(points[active][s.key])}
                r={4}
                fill={s.color}
                className={styles.marker}
              />
            ))}
          {/* hit targets wider than the marks: one column per day */}
          {points.map((p, i) => (
            <rect
              key={p.date}
              x={x(i) - step / 2}
              y={PAD.top}
              width={Math.max(step, 8)}
              height={PLOT_H}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
            />
          ))}
        </svg>
        {hovered && active !== null && (
          <div
            className={styles.tooltip}
            style={{
              left: `${(x(active) / WIDTH) * 100}%`,
              transform: `translateX(${active > points.length / 2 ? "-105%" : "5%"})`,
            }}
            aria-hidden="true"
          >
            <strong>{dayLabel(hovered.date)}</strong>
            {series.map((s) => (
              <span key={s.key} className={styles.tooltipRow}>
                <span className={styles.swatch} style={{ background: s.color }} />
                {s.label}
                <b>{hovered[s.key]}</b>
              </span>
            ))}
          </div>
        )}
      </div>
      <table className="visually-hidden">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{dayLabel(p.date)}</th>
              {series.map((s) => (
                <td key={s.key}>{p[s.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
