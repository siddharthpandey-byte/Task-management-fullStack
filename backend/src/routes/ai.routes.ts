import { Router } from "express";
import { generateTasks, regenerateTask } from "../controllers/ai.controller.js";
import { authenticate } from "../middlewares/auth.js";
import { aiLimiter } from "../middlewares/rateLimit.js";
import { validate } from "../middlewares/validate.js";
import {
  generateTasksSchema,
  regenerateTaskSchema,
} from "../validators/ai.validator.js";

const router = Router();

// signed-in users only; the limiter is keyed by user, so it runs after authenticate
router.use(authenticate, aiLimiter);

router.post("/generate-tasks", validate(generateTasksSchema), generateTasks);
router.post("/regenerate-task", validate(regenerateTaskSchema), regenerateTask);

export default router;
