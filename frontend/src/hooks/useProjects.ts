import { projectService } from "../api/services/project.service";
import type {
  ProjectDetail,
  ProjectListQuery,
  ProjectListResult,
  ProjectMembers,
} from "../types/project.types";
import type { ProjectReport } from "../types/report.types";
import { useRemote } from "./useRemote";

export function useProjects(query: ProjectListQuery) {
  const { page, limit, search, status, sort, order } = query;
  return useRemote<ProjectListResult>(
    (signal) => projectService.list({ page, limit, search, status, sort, order }, signal),
    [page, limit, search, status, sort, order]
  );
}

// key "" → nothing is loaded
export function useProject(key: string) {
  return useRemote<ProjectDetail>((signal) => projectService.get(key, signal), [key], key !== "");
}

export function useProjectMembers(key: string) {
  return useRemote<ProjectMembers>(
    (signal) => projectService.members(key, signal),
    [key],
    key !== ""
  );
}

export function useProjectReport(key: string) {
  return useRemote<ProjectReport>(
    (signal) => projectService.report(key, signal),
    [key],
    key !== ""
  );
}
