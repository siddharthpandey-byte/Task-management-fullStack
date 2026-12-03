import type { CSSProperties } from "react";
import styles from "./Skeleton.module.css";

interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  // "text" rounds like a line of copy, "circle" for avatars, "block" for cards/tiles
  shape?: "text" | "block" | "circle";
  className?: string;
  style?: CSSProperties;
}

const toCss = (value: number | string | undefined) =>
  typeof value === "number" ? `${value}px` : value;

// Decorative placeholder with a shimmer. Hidden from assistive tech: the
// surrounding region should carry aria-busy / a visually hidden "Loading…".
export function Skeleton({ width, height, shape = "text", className, style }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      data-testid="skeleton"
      className={`${styles.skeleton} ${styles[shape]}${className ? ` ${className}` : ""}`}
      style={{ width: toCss(width), height: toCss(height), ...style }}
    />
  );
}
