import { isValidObjectId, type Types } from "mongoose";
import { PROJECT_STATUS, ROLES, TASK_STATUS, type Role } from "../constants.js";
import { ProjectModel } from "../models/project.model.js";
import { TaskModel } from "../models/task.model.js";
import { UserModel } from "../models/user.model.js";
import type { AuthUser } from "../types/express.js";
import { ApiError } from "../utils/ApiError.js";
import { revokeAllSessions } from "./auth.service.js";

// Admin-only user management. The caller is always an active admin who can't
// change themselves, so there is always at least one admin left.

function assertTarget(actor: AuthUser, id: string) {
  if (!isValidObjectId(id)) throw new ApiError(400, "Invalid user id");
  if (id === actor.id) {
    throw new ApiError(400, "You can't change your own role or status");
  }
}

// A project lead must be an active admin or manager (see assertLead in the
// project service). Refuse a change that would leave an active project with a
// lead who can't run it; the admin reassigns the lead first.
async function assertNotLeadingActiveProjects(
  user: { _id: Types.ObjectId; name: string },
  before: string
) {
  const led = await ProjectModel.find({
    lead: user._id,
    status: PROJECT_STATUS.ACTIVE,
  })
    .select("key")
    .sort({ key: 1 })
    .lean();
  if (led.length === 0) return;

  const keys = led.map((p) => p.key);
  const shown =
    keys.length > 3
      ? `${keys.slice(0, 3).join(", ")} and ${keys.length - 3} more`
      : keys.join(", ");
  throw new ApiError(
    409,
    `${user.name} leads ${keys.length === 1 ? "project" : "projects"} ${shown}. Assign a new lead before ${before}.`
  );
}

export async function updateUserRole(actor: AuthUser, id: string, role: Role) {
  assertTarget(actor, id);
  const user = await UserModel.findById(id);
  if (!user) throw new ApiError(404, "User not found");

  if (role === ROLES.MEMBER && user.role !== ROLES.MEMBER) {
    await assertNotLeadingActiveProjects(user, "making them a member");
  }

  user.role = role;
  await user.save();
  return user;
}

export async function updateUserStatus(
  actor: AuthUser,
  id: string,
  isActive: boolean
) {
  assertTarget(actor, id);
  const user = await UserModel.findById(id);
  if (!user) throw new ApiError(404, "User not found");
  if (user.isActive === isActive) return user;

  if (!isActive)
    await assertNotLeadingActiveProjects(user, "deactivating them");

  user.isActive = isActive;
  await user.save();

  if (!isActive) {
    await revokeAllSessions(user._id);
    await unassignOpenTasksEverywhere(user._id);
  }
  return user;
}

// a deactivated person can't work on anything: free their open tasks so they
// show up as unassigned instead of silently stuck
async function unassignOpenTasksEverywhere(userId: Types.ObjectId) {
  await TaskModel.updateMany(
    { assignee: userId, status: { $ne: TASK_STATUS.DONE } },
    { $set: { assignee: null } }
  );
}
