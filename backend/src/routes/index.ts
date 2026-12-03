import { Router } from "express";
import rootRoutes from "./root.routes.js";
import healthRoutes from "./health.routes.js";
import authRoutes from "./auth.routes.js";
import userRoutes from "./user.routes.js";
import projectRoutes from "./project.routes.js";
import taskRoutes from "./task.routes.js";
import dashboardRoutes from "./dashboard.routes.js";
import aiRoutes from "./ai.routes.js";
import taskBreakdownRoutes from "./taskBreakdown.routes.js";

// mounted at API_PREFIX (/api/v1)
const router = Router();

router.use("/", rootRoutes);
router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/projects", projectRoutes);
router.use("/tasks", taskRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/ai", aiRoutes);
router.use("/task-breakdowns", taskBreakdownRoutes);

export default router;
