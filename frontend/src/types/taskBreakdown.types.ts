import type { TaskPriority, TaskStatus } from "../constants/task.constant";
import type { Pagination, ProjectStatus } from "./project.types";

// one task as the AI returns it (POST /ai/generate-tasks) and as the editor sends it
export interface BreakdownTaskFields {
  title: string;
  description: string;
  priority: TaskPriority;
  estimatedHours: number;
  acceptanceCriteria: string[];
  status: TaskStatus;
}

export interface GeneratedBreakdown {
  title: string;
  tasks: BreakdownTaskFields[];
}

export interface BreakdownProjectRef {
  id: string;
  name: string;
  key: string;
  status: ProjectStatus;
}

// Mirrors backend TaskBreakdown.toJSON
export interface SavedBreakdownTask extends BreakdownTaskFields {
  id: string;
  // set once the task was created as a real issue
  taskKey: string | null;
}

export interface TaskBreakdown {
  id: string;
  draftId: string;
  title: string;
  requirement: string;
  tasks: SavedBreakdownTask[];
  importedProject: BreakdownProjectRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskBreakdownSummary {
  id: string;
  title: string;
  requirement: string;
  taskCount: number;
  importedCount: number;
  totalHours: number;
  importedProject: BreakdownProjectRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskBreakdownListResult {
  items: TaskBreakdownSummary[];
  pagination: Pagination;
}

export interface BreakdownListQuery {
  page?: number;
  limit?: number;
  search?: string;
}

export interface SaveBreakdownTaskInput extends BreakdownTaskFields {
  // existing saved task; keeps its link to an imported issue
  id?: string;
}

export interface CreateBreakdownInput {
  draftId: string;
  title: string;
  requirement: string;
  tasks: SaveBreakdownTaskInput[];
}

export type UpdateBreakdownInput = Omit<CreateBreakdownInput, "draftId">;

export interface RegenerateTaskInput {
  requirement: string;
  otherTaskTitles: string[];
  task?: { title: string; description: string };
}

export interface ImportBreakdownInput {
  projectKey: string;
  taskIds?: string[];
}

export interface ImportBreakdownResult {
  created: string[];
  skipped: number;
  breakdown: TaskBreakdown;
}
