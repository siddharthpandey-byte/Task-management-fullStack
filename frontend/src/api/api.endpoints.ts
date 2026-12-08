// Relative to ENV.API_BASE_URL (/api/v1)
export const API_ENDPOINTS = {
  SYSTEM: {
    // "" requests the base URL itself (/api/v1). "/" would add a trailing slash,
    // which Vercel's /api/:path* rewrite does not match.
    INFO: "",
    HEALTH: "/health",
  },
  AUTH: {
    SIGNUP: "/auth/signup",
    LOGIN: "/auth/login",
    REFRESH: "/auth/refresh",
    LOGOUT: "/auth/logout",
    ME: "/auth/me",
    FORGOT_PASSWORD: "/auth/forgot-password",
    RESET_PASSWORD: "/auth/reset-password",
  },
  USERS: {
    LIST: "/users",
    ROLE: (id: string) => `/users/${encodeURIComponent(id)}/role`,
    STATUS: (id: string) => `/users/${encodeURIComponent(id)}/status`,
  },
  PROJECTS: {
    LIST: "/projects",
    DETAIL: (key: string) => `/projects/${encodeURIComponent(key)}`,
    ARCHIVE: (key: string) => `/projects/${encodeURIComponent(key)}/archive`,
    RESTORE: (key: string) => `/projects/${encodeURIComponent(key)}/restore`,
    TASKS: (key: string) => `/projects/${encodeURIComponent(key)}/tasks`,
    BOARD: (key: string) => `/projects/${encodeURIComponent(key)}/board`,
    MEMBERS: (key: string) => `/projects/${encodeURIComponent(key)}/members`,
    MEMBER: (key: string, userId: string) =>
      `/projects/${encodeURIComponent(key)}/members/${encodeURIComponent(userId)}`,
    REPORT: (key: string) => `/projects/${encodeURIComponent(key)}/report`,
  },
  DASHBOARD: "/dashboard",
  AI: {
    GENERATE_TASKS: "/ai/generate-tasks",
    REGENERATE_TASK: "/ai/regenerate-task",
  },
  TASK_BREAKDOWNS: {
    LIST: "/task-breakdowns",
    DETAIL: (id: string) => `/task-breakdowns/${encodeURIComponent(id)}`,
    IMPORT: (id: string) => `/task-breakdowns/${encodeURIComponent(id)}/import`,
  },
  TASKS: {
    LIST: "/tasks",
    DETAIL: (taskKey: string) => `/tasks/${encodeURIComponent(taskKey)}`,
    MOVE: (taskKey: string) => `/tasks/${encodeURIComponent(taskKey)}/move`,
  },
} as const;
