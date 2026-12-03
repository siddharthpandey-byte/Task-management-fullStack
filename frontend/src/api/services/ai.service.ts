import { AI_REQUEST_TIMEOUT_MS } from "../../constants/ai.constant";
import type { ApiResponse } from "../../types/api.types";
import type {
  BreakdownTaskFields,
  GeneratedBreakdown,
  RegenerateTaskInput,
} from "../../types/taskBreakdown.types";
import { API_ENDPOINTS } from "../api.endpoints";
import axiosInstance from "../axios.instance";

// The backend calls the LLM and validates its answer; the browser never sees a key.
// Results are drafts: nothing is saved until the user saves the breakdown.
export const aiService = {
  async generateTasks(requirement: string, signal?: AbortSignal): Promise<GeneratedBreakdown> {
    const { data } = await axiosInstance.post<ApiResponse<GeneratedBreakdown>>(
      API_ENDPOINTS.AI.GENERATE_TASKS,
      { requirement },
      { signal, timeout: AI_REQUEST_TIMEOUT_MS }
    );
    return data.data;
  },

  async regenerateTask(
    input: RegenerateTaskInput,
    signal?: AbortSignal
  ): Promise<BreakdownTaskFields> {
    const { data } = await axiosInstance.post<ApiResponse<{ task: BreakdownTaskFields }>>(
      API_ENDPOINTS.AI.REGENERATE_TASK,
      input,
      { signal, timeout: AI_REQUEST_TIMEOUT_MS }
    );
    return data.data.task;
  },
};
