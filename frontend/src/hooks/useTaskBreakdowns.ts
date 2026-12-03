import { taskBreakdownService } from "../api/services/taskBreakdown.service";
import type {
  BreakdownListQuery,
  TaskBreakdown,
  TaskBreakdownListResult,
} from "../types/taskBreakdown.types";
import { useRemote } from "./useRemote";

// bump `refreshKey` to refetch after a save or delete elsewhere on the page
export function useTaskBreakdowns(query: BreakdownListQuery, refreshKey = 0) {
  return useRemote<TaskBreakdownListResult>(
    (signal) => taskBreakdownService.getTaskBreakdowns(query, signal),
    [query.page ?? 1, query.limit ?? null, query.search ?? "", refreshKey]
  );
}

// id "" → nothing is loaded
export function useTaskBreakdown(id: string) {
  return useRemote<TaskBreakdown>(
    (signal) => taskBreakdownService.getTaskBreakdownById(id, signal),
    [id],
    id !== ""
  );
}
