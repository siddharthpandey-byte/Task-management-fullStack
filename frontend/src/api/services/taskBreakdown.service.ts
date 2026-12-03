import type { ApiResponse } from "../../types/api.types";
import type {
  BreakdownListQuery,
  CreateBreakdownInput,
  ImportBreakdownInput,
  ImportBreakdownResult,
  TaskBreakdown,
  TaskBreakdownListResult,
  UpdateBreakdownInput,
} from "../../types/taskBreakdown.types";
import { API_ENDPOINTS } from "../api.endpoints";
import axiosInstance from "../axios.instance";

type BreakdownPayload = ApiResponse<{ breakdown: TaskBreakdown }>;

// saved (user-approved) task breakdowns; every call is scoped to the signed-in user
export const taskBreakdownService = {
  async saveTaskBreakdown(input: CreateBreakdownInput): Promise<TaskBreakdown> {
    const { data } = await axiosInstance.post<BreakdownPayload>(
      API_ENDPOINTS.TASK_BREAKDOWNS.LIST,
      input
    );
    return data.data.breakdown;
  },

  async getTaskBreakdowns(
    query: BreakdownListQuery = {},
    signal?: AbortSignal
  ): Promise<TaskBreakdownListResult> {
    const { data } = await axiosInstance.get<ApiResponse<TaskBreakdownListResult>>(
      API_ENDPOINTS.TASK_BREAKDOWNS.LIST,
      { params: { ...query, search: query.search || undefined }, signal }
    );
    return data.data;
  },

  async getTaskBreakdownById(id: string, signal?: AbortSignal): Promise<TaskBreakdown> {
    const { data } = await axiosInstance.get<BreakdownPayload>(
      API_ENDPOINTS.TASK_BREAKDOWNS.DETAIL(id),
      { signal }
    );
    return data.data.breakdown;
  },

  async updateTaskBreakdown(id: string, input: UpdateBreakdownInput): Promise<TaskBreakdown> {
    const { data } = await axiosInstance.put<BreakdownPayload>(
      API_ENDPOINTS.TASK_BREAKDOWNS.DETAIL(id),
      input
    );
    return data.data.breakdown;
  },

  async deleteTaskBreakdown(id: string): Promise<void> {
    await axiosInstance.delete(API_ENDPOINTS.TASK_BREAKDOWNS.DETAIL(id));
  },

  async importTaskBreakdown(
    id: string,
    input: ImportBreakdownInput
  ): Promise<ImportBreakdownResult> {
    const { data } = await axiosInstance.post<ApiResponse<ImportBreakdownResult>>(
      API_ENDPOINTS.TASK_BREAKDOWNS.IMPORT(id),
      input
    );
    return data.data;
  },
};
