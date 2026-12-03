import { useState } from "react";
import { Link, useParams } from "react-router";
import { BREAKDOWN_PAGE_SIZE } from "../../constants/ai.constant";
import { aiBreakdownPath } from "../../constants/route.constant";
import { useTaskBreakdowns } from "../../hooks/useTaskBreakdowns";
import { Alert } from "../ui/Alert";
import { Spinner } from "../ui/Spinner";
import { formatHours } from "../../utils/breakdown.helper";
import styles from "./AiPlanner.module.css";

// the signed-in user's saved breakdowns, newest first
export function SavedBreakdownList({ refreshKey }: { refreshKey: number }) {
  const { id: activeId } = useParams();
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useTaskBreakdowns(
    { page, limit: BREAKDOWN_PAGE_SIZE },
    refreshKey
  );

  return (
    <section className={styles.saved} aria-labelledby="saved-breakdowns">
      <h2 id="saved-breakdowns" className={styles.savedTitle}>
        Saved breakdowns
      </h2>
      {error && !data && (
        <Alert variant="error">
          {error.message}{" "}
          <button type="button" className={styles.inlineLink} onClick={reload}>
            Try again
          </button>
        </Alert>
      )}
      {loading && !data && <Spinner size="sm" label="Loading saved breakdowns…" />}
      {data && data.items.length === 0 && (
        <p className={styles.muted}>Breakdowns you save appear here.</p>
      )}
      {data && data.items.length > 0 && (
        <ul className={styles.savedList}>
          {data.items.map((item) => (
            <li key={item.id}>
              <Link
                to={aiBreakdownPath(item.id)}
                className={`${styles.savedItem} ${item.id === activeId ? styles.savedItemActive : ""}`}
                aria-current={item.id === activeId ? "page" : undefined}
              >
                <span className={styles.savedName}>{item.title}</span>
                <span className={styles.savedMeta}>
                  {item.taskCount} {item.taskCount === 1 ? "task" : "tasks"} ·{" "}
                  {formatHours(item.totalHours)}
                  {item.importedProject && ` · ${item.importedProject.key}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data && data.pagination.totalPages > 1 && (
        <div className={styles.savedPager}>
          <button
            type="button"
            className={styles.inlineLink}
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Newer
          </button>
          <span className={styles.muted}>
            {page} / {data.pagination.totalPages}
          </span>
          <button
            type="button"
            className={styles.inlineLink}
            disabled={page >= data.pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Older
          </button>
        </div>
      )}
    </section>
  );
}
