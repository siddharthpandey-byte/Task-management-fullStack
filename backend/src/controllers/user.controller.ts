import type { Request, Response } from "express";
import { UserModel } from "../models/user.model.js";
import * as userService from "../services/user.service.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { parseQuery } from "../middlewares/validate.js";
import { escapeRegex } from "../utils/regex.js";
import { listUsersQuerySchema } from "../validators/user.validator.js";

export async function listUsers(req: Request, res: Response) {
  const query = parseQuery(listUsersQuerySchema, req.query);
  const { page, limit, search, isActive } = query;

  const filter: Record<string, unknown> = {};
  if (search) {
    filter.$or = [
      { name: { $regex: escapeRegex(search), $options: "i" } },
      { email: { $regex: escapeRegex(search), $options: "i" } },
    ];
  }
  if (isActive !== undefined) filter.isActive = isActive;

  const [users, total] = await Promise.all([
    UserModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    UserModel.countDocuments(filter),
  ]);

  res.status(200).json(
    new ApiResponse(200, {
      users,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  );
}

export async function updateUserRole(req: Request, res: Response) {
  const user = await userService.updateUserRole(
    req.user!,
    String(req.params.id),
    req.body.role
  );
  res.status(200).json(new ApiResponse(200, { user }, "Role updated"));
}

export async function updateUserStatus(req: Request, res: Response) {
  const user = await userService.updateUserStatus(
    req.user!,
    String(req.params.id),
    req.body.isActive
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { user },
        user.isActive ? "User activated" : "User deactivated"
      )
    );
}
