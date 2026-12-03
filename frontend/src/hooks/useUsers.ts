import { userService, type UserListResult } from "../api/services/user.service";
import type { UserListQuery } from "../types/auth.types";
import { useRemote } from "./useRemote";

export function useUsers(query: UserListQuery) {
  const { page, limit, search, isActive } = query;
  return useRemote<UserListResult>(
    (signal) => userService.list({ page, limit, search, isActive }, signal),
    [page, limit, search, isActive]
  );
}
