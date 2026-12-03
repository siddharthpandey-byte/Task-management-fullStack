import { Link } from "react-router";
import { projectReportsPath } from "../../constants/route.constant";
import type { ProjectProgress } from "../../types/report.types";
import { ProjectTile } from "../projects/ProjectTile";
import styles from "./Charts.module.css";

// one row per project: done/total as a progress bar, with open and overdue counts
export function ProgressList({ projects }: { projects: ProjectProgress[] }) {
  return (
    <ul className={styles.progressList} aria-label="Project progress">
      {projects.map((project) => (
        <li key={project.key} className={styles.progressRow}>
          <Link to={projectReportsPath(project.key)} className={styles.progressName}>
            <ProjectTile projectKey={project.key} size="sm" />
            <span className={styles.progressText}>
              <strong>{project.name}</strong>
              <span>
                {project.open} open
                {project.overdue > 0 && (
                  <span className={styles.danger}> · {project.overdue} overdue</span>
                )}
              </span>
            </span>
          </Link>
          <div
            className={styles.progressBar}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={project.progress}
            aria-label={`${project.name}: ${project.done} of ${project.total} tasks done`}
            title={`${project.done} of ${project.total} tasks done`}
          >
            <span style={{ width: `${project.progress}%` }} />
          </div>
          <span className={styles.progressValue}>{project.progress}%</span>
        </li>
      ))}
    </ul>
  );
}
