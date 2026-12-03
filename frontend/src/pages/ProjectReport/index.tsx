import { useParams } from "react-router";
import { BarList, type BarRow } from "../../components/charts/BarList";
import { ProjectPageShell } from "../../components/projects/ProjectPageShell";
import {
  ChartGrid,
  OverdueCard,
  PriorityCard,
  StatusCard,
  TrendCard,
} from "../../components/reports/ReportSections";
import { Alert } from "../../components/ui/Alert";
import { Card } from "../../components/ui/Card";
import { Spinner } from "../../components/ui/Spinner";
import { projectTasksPath } from "../../constants/route.constant";
import { useProjectReport } from "../../hooks/useProjects";
import type { ProjectDetail } from "../../types/project.types";
import type { AssigneeWorkload, ReportTotals } from "../../types/report.types";
import styles from "./ProjectReport.module.css";

export default function ProjectReportPage() {
  const { key = "" } = useParams();
  return (
    <ProjectPageShell projectKey={key.toUpperCase()} view="reports">
      {({ project }) => <ReportPanel project={project} />}
    </ProjectPageShell>
  );
}

const WORKLOAD_SERIES = [
  { id: "open", label: "Open", color: "var(--chart-1)" },
  { id: "done", label: "Done", color: "var(--chart-2)" },
];

function ReportPanel({ project }: { project: ProjectDetail }) {
  const { data, error, reload } = useProjectReport(project.key);
  const tasksPath = projectTasksPath(project.key);

  if (!data) {
    return error ? (
      <Alert variant="error" title="Couldn't load the report">
        {error.message}{" "}
        <button type="button" className={styles.inlineLink} onClick={reload}>
          Try again
        </button>
      </Alert>
    ) : (
      <div className={styles.loading}>
        <Spinner size="lg" label="Loading report…" />
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <Totals totals={data.totals} />
      <ChartGrid>
        <StatusCard counts={data.statusCounts} tasksPath={tasksPath} />
        <PriorityCard counts={data.priorityCounts} tasksPath={tasksPath} />
        <TrendCard trend={data.trend} />
      </ChartGrid>
      <ChartGrid>
        <WorkloadCard assignees={data.assignees} />
        <OverdueCard overdue={data.overdue} tasksPath={tasksPath} />
      </ChartGrid>
    </div>
  );
}

// headline numbers: a stat row, not a chart
function Totals({ totals }: { totals: ReportTotals }) {
  const items = [
    { label: "Total tasks", value: totals.total },
    { label: "Open", value: totals.open },
    { label: "Done", value: totals.done },
    { label: "Overdue", value: totals.overdue, danger: totals.overdue > 0 },
  ];
  return (
    <section className={styles.totals} aria-label="Project totals">
      {items.map((item) => (
        <div key={item.label} className={styles.total}>
          <span className={`${styles.totalValue} ${item.danger ? styles.danger : ""}`}>
            {item.value}
          </span>
          <span className={styles.totalLabel}>{item.label}</span>
        </div>
      ))}
      <div className={`${styles.total} ${styles.progress}`}>
        <span className={styles.totalValue}>{totals.progress}%</span>
        <span className={styles.totalLabel}>Complete</span>
        <span
          className={styles.progressBar}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={totals.progress}
          aria-label={`${totals.done} of ${totals.total} tasks done`}
        >
          <span style={{ width: `${totals.progress}%` }} />
        </span>
      </div>
    </section>
  );
}

function WorkloadCard({ assignees }: { assignees: AssigneeWorkload[] }) {
  const rows: BarRow[] = assignees.map((a) => ({
    id: a.id ?? "unassigned",
    label: a.isActive ? a.name : `${a.name} (inactive)`,
    text: a.name,
    segments: [
      { series: "open", value: a.open },
      { series: "done", value: a.done },
    ],
  }));
  return (
    <Card title="Workload by assignee">
      {rows.length === 0 ? (
        <p className={styles.empty}>No tasks yet.</p>
      ) : (
        <BarList label="Open and done tasks per assignee" rows={rows} series={WORKLOAD_SERIES} />
      )}
    </Card>
  );
}
