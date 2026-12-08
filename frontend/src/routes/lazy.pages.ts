import { lazyWithReload } from "../utils/lazyWithReload";

// Each page is its own chunk, loaded on first visit. A chunk gone after a
// redeploy reloads the page once instead of failing (see lazyWithReload).
export const LoginPage = lazyWithReload(() => import("../pages/Login"));
export const SignupPage = lazyWithReload(() => import("../pages/Signup"));
export const ForgotPasswordPage = lazyWithReload(() => import("../pages/ForgotPassword"));
export const ResetPasswordPage = lazyWithReload(() => import("../pages/ResetPassword"));
export const DashboardPage = lazyWithReload(() => import("../pages/Dashboard"));
export const ProjectsPage = lazyWithReload(() => import("../pages/Projects"));
export const ProjectSettingsPage = lazyWithReload(() => import("../pages/ProjectSettings"));
export const ProjectTasksPage = lazyWithReload(() => import("../pages/ProjectTasks"));
export const ProjectBoardPage = lazyWithReload(() => import("../pages/ProjectBoard"));
export const ProjectTeamPage = lazyWithReload(() => import("../pages/ProjectTeam"));
export const ProjectReportPage = lazyWithReload(() => import("../pages/ProjectReport"));
export const BoardHomePage = lazyWithReload(() => import("../pages/BoardHome"));
export const TasksPage = lazyWithReload(() => import("../pages/Tasks"));
export const TaskDetailPage = lazyWithReload(() => import("../pages/TaskDetail"));
export const AiPlannerPage = lazyWithReload(() => import("../pages/AiPlanner"));
export const AdminPage = lazyWithReload(() => import("../pages/Admin"));
export const NotFoundPage = lazyWithReload(() => import("../pages/NotFound"));
