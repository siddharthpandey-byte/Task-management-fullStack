import type { Request, Response } from "express";
import * as breakdownService from "../services/taskBreakdown.service.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { listBreakdownsQuerySchema } from "../validators/taskBreakdown.validator.js";

const breakdownId = (req: Request) => String(req.params.id);

// POST /task-breakdowns
export async function createBreakdown(req: Request, res: Response) {
  const { breakdown, created } = await breakdownService.createBreakdown(
    req.user!,
    req.body
  );
  const status = created ? 201 : 200;
  res
    .status(status)
    .json(
      new ApiResponse(
        status,
        { breakdown },
        created ? "Task breakdown saved" : "Task breakdown already saved"
      )
    );
}

// GET /task-breakdowns
export async function listBreakdowns(req: Request, res: Response) {
  const parsed = listBreakdownsQuerySchema.safeParse(req.query);
  if (!parsed.success) throw new ApiError(400, "Invalid query parameters");
  const result = await breakdownService.listBreakdowns(req.user!, parsed.data);
  res.status(200).json(new ApiResponse(200, result));
}

// GET /task-breakdowns/:id
export async function getBreakdown(req: Request, res: Response) {
  const breakdown = await breakdownService.getBreakdown(
    req.user!,
    breakdownId(req)
  );
  res.status(200).json(new ApiResponse(200, { breakdown }));
}

// PUT /task-breakdowns/:id
export async function updateBreakdown(req: Request, res: Response) {
  const breakdown = await breakdownService.updateBreakdown(
    req.user!,
    breakdownId(req),
    req.body
  );
  res
    .status(200)
    .json(new ApiResponse(200, { breakdown }, "Task breakdown updated"));
}

// DELETE /task-breakdowns/:id
export async function deleteBreakdown(req: Request, res: Response) {
  await breakdownService.deleteBreakdown(req.user!, breakdownId(req));
  res.status(200).json(new ApiResponse(200, null, "Task breakdown deleted"));
}

// POST /task-breakdowns/:id/import
export async function importBreakdown(req: Request, res: Response) {
  const result = await breakdownService.importBreakdown(
    req.user!,
    breakdownId(req),
    req.body
  );
  const count = result.created.length;
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        result,
        count === 0
          ? "These tasks were already added to the project"
          : `Created ${count} ${count === 1 ? "issue" : "issues"}`
      )
    );
}
