import styles from "./Charts.module.css";

export interface LegendItem {
  label: string;
  color: string;
}

// legend text wears text colours; the swatch beside it carries the identity
export function ChartLegend({ items }: { items: LegendItem[] }) {
  return (
    <ul className={styles.legend} aria-hidden="true">
      {items.map((item) => (
        <li key={item.label}>
          <span className={styles.swatch} style={{ background: item.color }} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}
