import type { ReactNode } from "react";
import { Link } from "react-router";
import { taskPath } from "../../constants/route.constant";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "../../constants/task.constant";
import type { TaskStatus } from "../../types/task.types";
import type { PriorityCount, Report, ReportTask, StatusCount } from "../../types/report.types";
import { BarList, type BarRow } from "../charts/BarList";
import { TrendChart, type TrendSeries } from "../charts/TrendChart";
import { DueDate, PriorityIcon, StatusLozenge, TaskTypeIcon } from "../tasks/TaskMeta";
import { Card } from "../ui/Card";
import { Lozenge } from "../ui/Lozenge";
import styles from "./ReportSections.module.css";

// Shared report cards used by the dashboard (all projects) and a project's Reports tab.
// `tasksPath` is the task list the bars and links filter (global or one project's).

// each status has its own hue; bars are labelled, so colour isn't the only cue
const STATUS_COLORS: Record<TaskStatus, string> = {
  todo: "var(--chart-neutral)",
  in_progress: "var(--chart-1)",
  in_review: "var(--chart-purple)",
  done: "var(--chart-2)",
};

const TREND_SERIES: TrendSeries<"created" | "completed">[] = [
  { key: "created", label: "Created", color: "var(--chart-1)" },
  { key: "completed", label: "Completed", color: "var(--chart-2)" },
];

const withQuery = (path: string, query: string) =>
  `${path}${path.includes("?") ? "&" : "?"}${query}`;

export function StatusCard({ counts, tasksPath }: { counts: StatusCount[]; tasksPath: string }) {
  const rows: BarRow[] = counts.map(({ status, count }) => ({
    id: status,
    label: TASK_STATUS_LABELS[status],
    text: TASK_STATUS_LABELS[status],
    segments: [{ series: status, value: count }],
    to: withQuery(tasksPath, `status=${status}`),
  }));
  const total = counts.reduce((sum, c) => sum + c.count, 0);
  return (
    <Card title="Tasks by status" meta={<Lozenge>{total}</Lozenge>}>
      {total === 0 ? (
        <Empty text="No tasks yet." />
      ) : (
        <BarList
          label="Tasks by status"
          rows={rows}
          // one series per status: the colour follows the status everywhere
          series={counts.map(({ status }) => ({
            id: status,
            label: TASK_STATUS_LABELS[status],
            color: STATUS_COLORS[status],
          }))}
          stacked={false}
        />
      )}
    </Card>
  );
}

export function PriorityCard({
  counts,
  tasksPath,
}: {
  counts: PriorityCount[];
  tasksPath: string;
}) {
  const open = counts.reduce((sum, c) => sum + c.count, 0);
  const rows: BarRow[] = counts.map(({ priority, count }) => ({
    id: priority,
    label: (
      <>
        <PriorityIcon priority={priority} /> {TASK_PRIORITY_LABELS[priority]}
      </>
    ),
    text: TASK_PRIORITY_LABELS[priority],
    segments: [{ series: "open", value: count }],
    to: withQuery(tasksPath, `priority=${priority}&status=todo%2Cin_progress%2Cin_review`),
  }));
  return (
    <Card title="Open work by priority" meta={<Lozenge>{open}</Lozenge>}>
      {open === 0 ? (
        <Empty text="No open work." />
      ) : (
        <BarList
          label="Open tasks by priority"
          rows={rows}
          series={[{ id: "open", label: "Open tasks", color: "var(--chart-1)" }]}
        />
      )}
    </Card>
  );
}

export function TrendCard({ trend }: { trend: Report["trend"] }) {
  const created = trend.reduce((sum, d) => sum + d.created, 0);
  const completed = trend.reduce((sum, d) => sum + d.completed, 0);
  return (
    <Card
      title="Last 14 days"
      meta={
        <span className={styles.meta}>
          {created} created · {completed} completed
        </span>
      }
    >
      <TrendChart
        label="Tasks created and completed per day"
        points={trend}
        series={TREND_SERIES}
      />
    </Card>
  );
}

export function OverdueCard({
  overdue,
  tasksPath,
  showProject,
}: {
  overdue: Report["overdue"];
  tasksPath: string;
  showProject?: boolean;
}) {
  const more = overdue.total - overdue.tasks.length;
  return (
    <Card
      title="Overdue"
      meta={
        <Lozenge appearance={overdue.total > 0 ? "removed" : "default"}>{overdue.total}</Lozenge>
      }
      actions={
        overdue.total > 0 ? (
          <Link to={withQuery(tasksPath, "due=overdue")} className={styles.cardLink}>
            View all
          </Link>
        ) : undefined
      }
      flush
    >
      {overdue.tasks.length === 0 ? (
        <Empty text="Nothing is overdue. Nice work." padded />
      ) : (
        <ul className={styles.rows} aria-label="Overdue tasks, most overdue first">
          {overdue.tasks.map((task) => (
            <OverdueRow key={task.id} task={task} showProject={showProject} />
          ))}
          {more > 0 && (
            <li className={styles.more}>
              <Link to={withQuery(tasksPath, "due=overdue")}>
                +{more} more overdue task{more === 1 ? "" : "s"}
              </Link>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}

function OverdueRow({ task, showProject }: { task: ReportTask; showProject?: boolean }) {
  return (
    <li className={styles.row}>
      <span className={styles.summary}>
        <TaskTypeIcon type={task.type} />
        <Link to={taskPath(task.key)} className={styles.summaryLink}>
          <span className={styles.taskKey}>{task.key}</span>
          <span className={styles.taskTitle}>{task.title}</span>
        </Link>
      </span>
      {showProject && <span className={styles.cell}>{task.project.name}</span>}
      <span className={styles.cell}>{task.assignee?.name ?? "Unassigned"}</span>
      <StatusLozenge status={task.status} />
      <span className={styles.due}>
        <DueDate task={task} />
      </span>
    </li>
  );
}

function Empty({ text, padded }: { text: string; padded?: boolean }) {
  return <p className={`${styles.empty} ${padded ? styles.padded : ""}`}>{text}</p>;
}

export function ChartGrid({ children }: { children: ReactNode }) {
  return <div className={styles.chartGrid}>{children}</div>;
}
