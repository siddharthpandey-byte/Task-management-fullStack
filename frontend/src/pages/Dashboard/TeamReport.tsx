import { Link } from "react-router";
import { ProgressList } from "../../components/charts/ProgressList";
import {
  ChartGrid,
  OverdueCard,
  PriorityCard,
  StatusCard,
  TrendCard,
} from "../../components/reports/ReportSections";
import { Card } from "../../components/ui/Card";
import { ROUTES } from "../../constants/route.constant";
import type { DashboardData } from "../../types/dashboard.types";
import styles from "./Dashboard.module.css";

// Team-wide reporting across every active project the user can see.
export function TeamReport({ report }: { report: DashboardData["report"] }) {
  const { totals } = report;
  return (
    <section className={styles.report} aria-labelledby="team-report-heading">
      <div className={styles.reportHeader}>
        <h2 id="team-report-heading" className={styles.reportTitle}>
          Across your projects
        </h2>
        <p className={styles.metaText}>
          {totals.total} tasks · {totals.open} open · {totals.progress}% done
        </p>
      </div>

      <ChartGrid>
        <StatusCard counts={report.statusCounts} tasksPath={ROUTES.TASKS} />
        <PriorityCard counts={report.priorityCounts} tasksPath={ROUTES.TASKS} />
        <TrendCard trend={report.trend} />
      </ChartGrid>

      <ChartGrid>
        <Card
          title="Project progress"
          actions={
            <Link to={ROUTES.PROJECTS} className={styles.cardLink}>
              All projects
            </Link>
          }
          flush
        >
          {report.projects.length === 0 ? (
            <p className={styles.reportEmpty}>Projects with tasks will show their progress here.</p>
          ) : (
            <ProgressList projects={report.projects} />
          )}
        </Card>
        <OverdueCard overdue={report.overdue} tasksPath={ROUTES.TASKS} showProject />
      </ChartGrid>
    </section>
  );
}
