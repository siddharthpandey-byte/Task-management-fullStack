import type { Request, Response } from "express";
import { getDashboard } from "../services/dashboard.service.js";
import { getProjectReport } from "../services/report.service.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { projectKeyParamSchema } from "../validators/project.validator.js";

export async function dashboard(req: Request, res: Response) {
  const data = await getDashboard(req.user!);
  res.set("Cache-Control", "no-store");
  res.status(200).json(new ApiResponse(200, data));
}

export async function projectReport(req: Request, res: Response) {
  const parsed = projectKeyParamSchema.safeParse(req.params.key);
  if (!parsed.success) throw new ApiError(404, "Project not found");
  const report = await getProjectReport(req.user!, parsed.data);
  res.set("Cache-Control", "no-store");
  res.status(200).json(new ApiResponse(200, report));
}
