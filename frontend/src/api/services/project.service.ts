import type { ApiResponse } from "../../types/api.types";
import type { ProjectReport } from "../../types/report.types";
import type {
  CreateProjectInput,
  ProjectDetail,
  ProjectMembers,
  ProjectListQuery,
  ProjectListResult,
  UpdateProjectInput,
} from "../../types/project.types";
import { API_ENDPOINTS } from "../api.endpoints";
import axiosInstance from "../axios.instance";

type ProjectPayload = ApiResponse<{ project: ProjectDetail }>;

export const projectService = {
  async list(query: ProjectListQuery, signal?: AbortSignal): Promise<ProjectListResult> {
    const { data } = await axiosInstance.get<ApiResponse<ProjectListResult>>(
      API_ENDPOINTS.PROJECTS.LIST,
      { params: query, signal }
    );
    return data.data;
  },

  async get(key: string, signal?: AbortSignal): Promise<ProjectDetail> {
    const { data } = await axiosInstance.get<ProjectPayload>(API_ENDPOINTS.PROJECTS.DETAIL(key), {
      signal,
    });
    return data.data.project;
  },

  async create(input: CreateProjectInput): Promise<ProjectDetail> {
    const { data } = await axiosInstance.post<ProjectPayload>(API_ENDPOINTS.PROJECTS.LIST, input);
    return data.data.project;
  },

  async update(key: string, input: UpdateProjectInput): Promise<ProjectDetail> {
    const { data } = await axiosInstance.patch<ProjectPayload>(
      API_ENDPOINTS.PROJECTS.DETAIL(key),
      input
    );
    return data.data.project;
  },

  async archive(key: string): Promise<ProjectDetail> {
    const { data } = await axiosInstance.post<ProjectPayload>(API_ENDPOINTS.PROJECTS.ARCHIVE(key));
    return data.data.project;
  },

  async restore(key: string): Promise<ProjectDetail> {
    const { data } = await axiosInstance.post<ProjectPayload>(API_ENDPOINTS.PROJECTS.RESTORE(key));
    return data.data.project;
  },

  // --- team ---------------------------------------------------------------

  async members(key: string, signal?: AbortSignal): Promise<ProjectMembers> {
    const { data } = await axiosInstance.get<ApiResponse<ProjectMembers>>(
      API_ENDPOINTS.PROJECTS.MEMBERS(key),
      { signal }
    );
    return data.data;
  },

  async addMembers(key: string, userIds: string[]): Promise<ProjectMembers> {
    const { data } = await axiosInstance.post<ApiResponse<ProjectMembers>>(
      API_ENDPOINTS.PROJECTS.MEMBERS(key),
      { userIds }
    );
    return data.data;
  },

  async removeMember(key: string, userId: string): Promise<ProjectMembers> {
    const { data } = await axiosInstance.delete<ApiResponse<ProjectMembers>>(
      API_ENDPOINTS.PROJECTS.MEMBER(key, userId)
    );
    return data.data;
  },

  // --- reporting ----------------------------------------------------------

  async report(key: string, signal?: AbortSignal): Promise<ProjectReport> {
    const { data } = await axiosInstance.get<ApiResponse<ProjectReport>>(
      API_ENDPOINTS.PROJECTS.REPORT(key),
      { signal }
    );
    return data.data;
  },
};
