import { Types } from "mongoose";
import { PROJECT_LIMITS, PROJECT_STATUS, TASK_STATUS } from "../constants.js";
import { ProjectModel, type ProjectDocument } from "../models/project.model.js";
import { TaskModel } from "../models/task.model.js";
import type { AuthUser } from "../types/express.js";
import { ApiError } from "../utils/ApiError.js";
import {
  assertActiveUsers,
  findManageableProject,
  findVisibleProject,
  idOf,
  PERSON_FIELDS,
  READ_ONLY_MESSAGE,
  unassignOpenTasks,
} from "./project.service.js";

interface PersonView {
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

// The team view: every member with their open workload, lead first, then by name.
export async function listMembers(user: AuthUser, key: string) {
  const project = await findVisibleProject(user, key);
  return presentMembers(project);
}

async function presentMembers(project: ProjectDocument) {
  await project.populate({ path: "members", select: PERSON_FIELDS });
  const people = project.members as unknown as PersonView[];
  const leadId = idOf(project.lead);

  const workload = await TaskModel.aggregate<{
    _id: Types.ObjectId;
    open: number;
  }>([
    {
      $match: {
        project: project._id,
        assignee: { $in: people.map((p) => p._id) },
        status: { $ne: TASK_STATUS.DONE },
      },
    },
    { $group: { _id: "$assignee", open: { $sum: 1 } } },
  ]);
  const openOf = new Map(workload.map((row) => [String(row._id), row.open]));

  const members = people
    .map((person) => ({
      id: String(person._id),
      name: person.name,
      email: person.email,
      role: person.role,
      isActive: person.isActive,
      isLead: String(person._id) === leadId,
      openTasks: openOf.get(String(person._id)) ?? 0,
    }))
    .sort(
      (a, b) =>
        Number(b.isLead) - Number(a.isLead) || a.name.localeCompare(b.name)
    );

  return { members, total: members.length, limit: PROJECT_LIMITS.MEMBERS_MAX };
}

function assertWritable(project: ProjectDocument) {
  if (project.status === PROJECT_STATUS.ARCHIVED) {
    throw new ApiError(409, READ_ONLY_MESSAGE);
  }
}

export async function addMembers(
  user: AuthUser,
  key: string,
  userIds: string[]
) {
  const project = await findManageableProject(user, key);
  assertWritable(project);

  const current = new Set(project.members.map(idOf));
  const incoming = userIds.filter((id) => !current.has(id));
  // adding people who are already on the team is a no-op, not an error
  if (incoming.length === 0) return presentMembers(project);

  await assertActiveUsers(incoming, "userIds");

  // one conditional write: still active and still room for everyone, so two
  // concurrent adds can never push the team past the limit
  const updated = await ProjectModel.findOneAndUpdate(
    {
      _id: project._id,
      status: PROJECT_STATUS.ACTIVE,
      $expr: {
        $lte: [
          { $size: { $setUnion: ["$members", incoming.map(toObjectId)] } },
          PROJECT_LIMITS.MEMBERS_MAX,
        ],
      },
    },
    { $addToSet: { members: { $each: incoming.map(toObjectId) } } },
    { returnDocument: "after" }
  );

  if (!updated) {
    const fresh = await ProjectModel.findById(project._id).select("status");
    if (fresh?.status === PROJECT_STATUS.ARCHIVED) {
      throw new ApiError(409, READ_ONLY_MESSAGE);
    }
    const message = `A project can have at most ${PROJECT_LIMITS.MEMBERS_MAX} members`;
    throw new ApiError(400, message, [{ field: "userIds", message }]);
  }
  return presentMembers(updated);
}

export async function removeMember(
  user: AuthUser,
  key: string,
  memberId: string
) {
  const project = await findManageableProject(user, key);
  assertWritable(project);

  if (idOf(project.lead) === memberId) {
    throw new ApiError(
      400,
      "The project lead can't be removed. Choose a new lead first."
    );
  }
  if (!project.members.some((m) => idOf(m) === memberId)) {
    throw new ApiError(404, "This person isn't a member of the project");
  }

  const updated = await ProjectModel.findOneAndUpdate(
    {
      _id: project._id,
      status: PROJECT_STATUS.ACTIVE,
      members: memberId,
      lead: { $ne: memberId },
    },
    { $pull: { members: toObjectId(memberId) } },
    { returnDocument: "after" }
  );
  // someone else changed the team in between; let the client refresh
  if (!updated) {
    throw new ApiError(409, "The team changed. Refresh and try again.");
  }

  await unassignOpenTasks(project._id, [memberId]);
  return presentMembers(updated);
}

const toObjectId = (id: string) => new Types.ObjectId(id);
