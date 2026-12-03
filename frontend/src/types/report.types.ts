import type { ProjectStatus } from "./project.types";
import type { Task, TaskPriority, TaskStatus } from "./task.types";

// Mirrors backend services/report.service.ts

// report tasks are display-only, so they come without permission hints
export type ReportTask = Omit<Task, "permissions">;

export interface ReportTotals {
  total: number;
  open: number;
  done: number;
  overdue: number;
  // whole-number percentage of tasks done
  progress: number;
}

export interface StatusCount {
  status: TaskStatus;
  count: number;
}

// open tasks only, highest priority first
export interface PriorityCount {
  priority: TaskPriority;
  count: number;
}

// one UTC day, oldest first (YYYY-MM-DD)
export interface TrendPoint {
  date: string;
  created: number;
  completed: number;
}

export interface Report {
  totals: ReportTotals;
  statusCounts: StatusCount[];
  priorityCounts: PriorityCount[];
  overdue: { tasks: ReportTask[]; total: number };
  trend: TrendPoint[];
}

export interface ProjectProgress {
  key: string;
  name: string;
  total: number;
  done: number;
  open: number;
  overdue: number;
  progress: number;
}

export interface AssigneeWorkload {
  // null → the unassigned bucket
  id: string | null;
  name: string;
  isActive: boolean;
  open: number;
  done: number;
}

export interface ProjectReport extends Report {
  project: { key: string; name: string; status: ProjectStatus };
  assignees: AssigneeWorkload[];
}
