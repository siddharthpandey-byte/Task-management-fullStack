import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChartLegend, type LegendItem } from "./ChartLegend";
import styles from "./Charts.module.css";

export interface BarSegment {
  // series id, matches a legend item
  series: string;
  value: number;
}

export interface BarRow {
  id: string;
  label: ReactNode;
  // plain-text label for tooltips and the screen-reader table
  text: string;
  segments: BarSegment[];
  to?: string;
}

interface BarListProps {
  // names the chart for assistive tech
  label: string;
  rows: BarRow[];
  // one entry per series; colour follows the series, never the row's rank
  series: (LegendItem & { id: string })[];
  // the noun for the value column ("tasks")
  unit?: string;
  // rows split into several series (legend + per-series table columns).
  // Off when each row is simply coloured by its own category.
  stacked?: boolean;
}

// Horizontal bars, one row per category, optionally stacked by series.
// Rows are labelled in text, so colour is never the only way to tell them apart.
export function BarList({
  label,
  rows,
  series,
  unit = "tasks",
  stacked = series.length > 1,
}: BarListProps) {
  const totalOf = (row: BarRow) => row.segments.reduce((sum, s) => sum + s.value, 0);
  const max = Math.max(1, ...rows.map(totalOf));
  const colorOf = new Map(series.map((s) => [s.id, s.color]));
  const nameOf = new Map(series.map((s) => [s.id, s.label]));

  return (
    <figure className={styles.figure}>
      {stacked && <ChartLegend items={series} />}
      <ul className={styles.bars} aria-hidden="true">
        {rows.map((row) => {
          const total = totalOf(row);
          const tooltip = [
            `${row.text}: ${total} ${unit}`,
            ...(stacked ? row.segments.map((s) => `${nameOf.get(s.series)}: ${s.value}`) : []),
          ].join("\n");
          const content = (
            <>
              <span className={styles.barLabel}>{row.label}</span>
              <span className={styles.barTrack}>
                {row.segments.map((segment) =>
                  segment.value > 0 ? (
                    <span
                      key={segment.series}
                      className={styles.barFill}
                      style={{
                        width: `${(segment.value / max) * 100}%`,
                        background: colorOf.get(segment.series),
                      }}
                    />
                  ) : null
                )}
              </span>
              <span className={styles.barValue}>{total}</span>
            </>
          );
          return (
            <li key={row.id} title={tooltip}>
              {row.to ? (
                <Link to={row.to} className={`${styles.barRow} ${styles.barLink}`} tabIndex={-1}>
                  {content}
                </Link>
              ) : (
                <span className={styles.barRow}>{content}</span>
              )}
            </li>
          );
        })}
      </ul>
      <table className="visually-hidden">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Category</th>
            {stacked ? (
              series.map((s) => (
                <th key={s.id} scope="col">
                  {s.label}
                </th>
              ))
            ) : (
              <th scope="col">{unit}</th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">{row.to ? <Link to={row.to}>{row.text}</Link> : row.text}</th>
              {stacked ? (
                series.map((s) => (
                  <td key={s.id}>{row.segments.find((seg) => seg.series === s.id)?.value ?? 0}</td>
                ))
              ) : (
                <td>{totalOf(row)}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
