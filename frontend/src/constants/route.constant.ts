export const ROUTES = {
  HOME: "/",
  LOGIN: "/login",
  SIGNUP: "/signup",
  FORGOT_PASSWORD: "/forgot-password",
  RESET_PASSWORD: "/reset-password",
  DASHBOARD: "/dashboard",
  ADMIN: "/admin",
  PROJECTS: "/projects",
  PROJECT_SETTINGS: "/projects/:key/settings",
  PROJECT_TASKS: "/projects/:key/tasks",
  PROJECT_BOARD: "/projects/:key/board",
  PROJECT_TEAM: "/projects/:key/team",
  PROJECT_REPORTS: "/projects/:key/reports",
  BOARD: "/board",
  TASKS: "/tasks",
  TASK_DETAIL: "/browse/:taskKey",
  AI_PLANNER: "/ai-planner",
  AI_BREAKDOWN: "/ai-planner/:id",
} as const;

export const projectSettingsPath = (key: string) => `/projects/${encodeURIComponent(key)}/settings`;
export const projectTasksPath = (key: string) => `/projects/${encodeURIComponent(key)}/tasks`;
export const taskPath = (taskKey: string) => `/browse/${encodeURIComponent(taskKey)}`;
export const projectBoardPath = (key: string) => `/projects/${encodeURIComponent(key)}/board`;
export const projectTeamPath = (key: string) => `/projects/${encodeURIComponent(key)}/team`;
export const projectReportsPath = (key: string) => `/projects/${encodeURIComponent(key)}/reports`;
export const aiBreakdownPath = (id: string) => `/ai-planner/${encodeURIComponent(id)}`;
