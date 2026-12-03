import type { Request, Response } from "express";
import * as memberService from "../services/member.service.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import {
  memberIdParamSchema,
  projectKeyParamSchema,
} from "../validators/project.validator.js";

function getKey(req: Request): string {
  const parsed = projectKeyParamSchema.safeParse(req.params.key);
  if (!parsed.success) throw new ApiError(404, "Project not found");
  return parsed.data;
}

function getMemberId(req: Request): string {
  const parsed = memberIdParamSchema.safeParse(req.params.userId);
  if (!parsed.success) {
    throw new ApiError(404, "This person isn't a member of the project");
  }
  return parsed.data;
}

export async function listMembers(req: Request, res: Response) {
  const data = await memberService.listMembers(req.user!, getKey(req));
  res.status(200).json(new ApiResponse(200, data));
}

export async function addMembers(req: Request, res: Response) {
  const data = await memberService.addMembers(
    req.user!,
    getKey(req),
    req.body.userIds
  );
  res.status(200).json(new ApiResponse(200, data, "Team updated"));
}

export async function removeMember(req: Request, res: Response) {
  const data = await memberService.removeMember(
    req.user!,
    getKey(req),
    getMemberId(req)
  );
  res.status(200).json(new ApiResponse(200, data, "Member removed"));
}
