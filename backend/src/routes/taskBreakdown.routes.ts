import { Router } from "express";
import {
  createBreakdown,
  deleteBreakdown,
  getBreakdown,
  importBreakdown,
  listBreakdowns,
  updateBreakdown,
} from "../controllers/taskBreakdown.controller.js";
import { authenticate } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";
import {
  createBreakdownSchema,
  importBreakdownSchema,
  updateBreakdownSchema,
} from "../validators/taskBreakdown.validator.js";

const router = Router();

// every breakdown belongs to its author; ownership is enforced in the service
router.use(authenticate);

router.get("/", listBreakdowns);
router.post("/", validate(createBreakdownSchema), createBreakdown);
router.get("/:id", getBreakdown);
router.put("/:id", validate(updateBreakdownSchema), updateBreakdown);
router.delete("/:id", deleteBreakdown);
router.post("/:id/import", validate(importBreakdownSchema), importBreakdown);

export default router;
