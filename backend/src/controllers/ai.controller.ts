import type { Request, Response } from "express";
import * as aiService from "../services/ai.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";

// POST /ai/generate-tasks — returns a draft only; nothing is saved
export async function generateTasks(req: Request, res: Response) {
  const breakdown = await aiService.generateBreakdown(req.body.requirement);
  res.set("Cache-Control", "no-store");
  res
    .status(200)
    .json(new ApiResponse(200, breakdown, "Tasks generated successfully"));
}

// POST /ai/regenerate-task — one replacement task for the current draft
export async function regenerateTask(req: Request, res: Response) {
  const task = await aiService.regenerateTask(req.body);
  res.set("Cache-Control", "no-store");
  res.status(200).json(new ApiResponse(200, { task }, "Task regenerated"));
}
