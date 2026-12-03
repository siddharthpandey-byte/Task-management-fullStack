import type { ApiResponse } from "../../types/api.types";
import type { Role, User, UserListQuery } from "../../types/auth.types";
import type { Pagination } from "../../types/project.types";
import { API_ENDPOINTS } from "../api.endpoints";
import axiosInstance from "../axios.instance";

export interface UserListResult {
  users: User[];
  pagination: Pagination;
}

type UserPayload = ApiResponse<{ user: User }>;

// listing is admin/manager only, role and status changes admin only (enforced by the API)
export const userService = {
  async list(query: UserListQuery, signal?: AbortSignal): Promise<UserListResult> {
    const { data } = await axiosInstance.get<ApiResponse<UserListResult>>(
      API_ENDPOINTS.USERS.LIST,
      { params: { ...query, search: query.search || undefined }, signal }
    );
    return data.data;
  },

  async searchActive(search: string, signal?: AbortSignal): Promise<User[]> {
    const result = await userService.list({ search, isActive: true, limit: 20 }, signal);
    return result.users;
  },

  async updateRole(id: string, role: Role): Promise<User> {
    const { data } = await axiosInstance.patch<UserPayload>(API_ENDPOINTS.USERS.ROLE(id), { role });
    return data.data.user;
  },

  async updateStatus(id: string, isActive: boolean): Promise<User> {
    const { data } = await axiosInstance.patch<UserPayload>(API_ENDPOINTS.USERS.STATUS(id), {
      isActive,
    });
    return data.data.user;
  },
};
