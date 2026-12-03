import { isValidObjectId } from "mongoose";
import { PROJECT_STATUS, TASK_TYPE } from "../constants.js";
import {
  TaskBreakdownModel,
  type TaskBreakdownDocument,
} from "../models/taskBreakdown.model.js";
import type { AuthUser } from "../types/express.js";
import { ApiError } from "../utils/ApiError.js";
import { escapeRegex } from "../utils/regex.js";
import type {
  BreakdownTaskInput,
  CreateBreakdownInput,
  ImportBreakdownInput,
  ListBreakdownsQuery,
  UpdateBreakdownInput,
} from "../validators/taskBreakdown.validator.js";
import { READ_ONLY_MESSAGE, findVisibleProject } from "./project.service.js";
import { canEditTasks, createTask } from "./task.service.js";

const NOT_FOUND = "Breakdown not found";
const PROJECT_POPULATE = { path: "importedProject", select: "name key status" };
// an import that crashed mid-way frees its lease after this long
const IMPORT_LEASE_MS = 2 * 60_000;

// Breakdowns are private to their author: every lookup is scoped by owner, and
// someone else's id looks exactly like a missing one (404, nothing leaks).
async function findOwned(user: AuthUser, id: string) {
  if (!isValidObjectId(id)) throw new ApiError(404, NOT_FOUND);
  const breakdown = await TaskBreakdownModel.findOne({
    _id: id,
    user: user.id,
  });
  if (!breakdown) throw new ApiError(404, NOT_FOUND);
  return breakdown;
}

const present = async (breakdown: TaskBreakdownDocument) => {
  await breakdown.populate(PROJECT_POPULATE);
  return breakdown.toJSON();
};

const toTaskFields = (task: BreakdownTaskInput) => ({
  title: task.title,
  description: task.description,
  priority: task.priority,
  estimatedHours: task.estimatedHours,
  acceptanceCriteria: task.acceptanceCriteria,
  status: task.status,
});

// Saves the user-approved breakdown. Repeating a save with the same draftId
// (double click, retry after a dropped response) returns the first record.
export async function createBreakdown(
  user: AuthUser,
  input: CreateBreakdownInput
): Promise<{ breakdown: unknown; created: boolean }> {
  const existing = await TaskBreakdownModel.findOne({
    user: user.id,
    draftId: input.draftId,
  });
  if (existing) return { breakdown: await present(existing), created: false };

  try {
    const breakdown = await TaskBreakdownModel.create({
      user: user.id,
      draftId: input.draftId,
      title: input.title,
      requirement: input.requirement,
      tasks: input.tasks.map(toTaskFields),
    });
    return { breakdown: await present(breakdown), created: true };
  } catch (error) {
    // two identical saves raced past the lookup: the unique index let one through
    if ((error as { code?: number }).code === 11000) {
      const winner = await TaskBreakdownModel.findOne({
        user: user.id,
        draftId: input.draftId,
      });
      if (winner) return { breakdown: await present(winner), created: false };
    }
    throw error;
  }
}

export async function listBreakdowns(
  user: AuthUser,
  query: ListBreakdownsQuery
) {
  const { page, limit, search } = query;
  const filter: Record<string, unknown> = { user: user.id };
  if (search) filter.title = { $regex: escapeRegex(search), $options: "i" };

  const [docs, total] = await Promise.all([
    TaskBreakdownModel.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select(
        "title requirement tasks.estimatedHours tasks.taskKey importedProject createdAt updatedAt"
      )
      .populate(PROJECT_POPULATE)
      .lean(),
    TaskBreakdownModel.countDocuments(filter),
  ]);

  const items = docs.map((doc) => ({
    id: String(doc._id),
    title: doc.title,
    requirement: doc.requirement,
    taskCount: doc.tasks.length,
    importedCount: doc.tasks.filter((t) => t.taskKey).length,
    totalHours: doc.tasks.reduce((sum, t) => sum + (t.estimatedHours ?? 0), 0),
    importedProject: doc.importedProject,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }));

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getBreakdown(user: AuthUser, id: string) {
  return present(await findOwned(user, id));
}

// Full replace of the editable content. Tasks sent back with their id keep their
// identity (and their link to an imported issue); the rest are new.
export async function updateBreakdown(
  user: AuthUser,
  id: string,
  input: UpdateBreakdownInput
) {
  const breakdown = await findOwned(user, id);
  const current = new Map(breakdown.tasks.map((t) => [String(t._id), t]));

  breakdown.title = input.title;
  breakdown.requirement = input.requirement;
  breakdown.set(
    "tasks",
    input.tasks.map((task) => {
      const previous = task.id ? current.get(task.id) : undefined;
      return previous
        ? {
            _id: previous._id,
            taskKey: previous.taskKey,
            ...toTaskFields(task),
          }
        : toTaskFields(task);
    })
  );
  await breakdown.save();
  return present(breakdown);
}

export async function deleteBreakdown(user: AuthUser, id: string) {
  const breakdown = await findOwned(user, id);
  await breakdown.deleteOne();
}

// Turns the chosen tasks into real issues in a project. The project's own rules
// apply (visibility, membership, archived = read-only). Tasks that were already
// imported are skipped, so running it twice never creates duplicates.
export async function importBreakdown(
  user: AuthUser,
  id: string,
  input: ImportBreakdownInput
) {
  const breakdown = await findOwned(user, id);
  const project = await findVisibleProject(user, input.projectKey);
  if (project.status === PROJECT_STATUS.ARCHIVED) {
    throw new ApiError(409, READ_ONLY_MESSAGE);
  }
  if (!canEditTasks(user, project)) {
    throw new ApiError(403, "Only members of this project can add tasks to it");
  }

  const wanted = input.taskIds ? new Set(input.taskIds) : null;
  if (wanted) {
    const known = new Set(breakdown.tasks.map((t) => String(t._id)));
    const unknown = [...wanted].find((taskId) => !known.has(taskId));
    if (unknown) {
      throw new ApiError(
        400,
        "Some selected tasks are no longer in this breakdown",
        [
          {
            field: "taskIds",
            message: "Refresh the breakdown and choose again",
          },
        ]
      );
    }
  }

  // take the lease atomically; a stale lease (crashed import) can be taken over
  const now = new Date();
  const leased = await TaskBreakdownModel.findOneAndUpdate(
    {
      _id: breakdown._id,
      user: user.id,
      $or: [
        { importLockedAt: null },
        { importLockedAt: { $lt: new Date(now.getTime() - IMPORT_LEASE_MS) } },
      ],
    },
    { $set: { importLockedAt: now } },
    { returnDocument: "after" }
  );
  if (!leased) {
    throw new ApiError(
      409,
      "These tasks are already being added. Wait a moment and refresh."
    );
  }

  const created: string[] = [];
  let skipped = 0;
  try {
    for (const task of leased.tasks) {
      if (wanted && !wanted.has(String(task._id))) continue;
      if (task.taskKey) {
        skipped += 1;
        continue;
      }
      const issue = await createTask(user, project.key, {
        title: task.title,
        description: task.description,
        type: TASK_TYPE.TASK,
        status: task.status,
        priority: task.priority,
        estimateHours: task.estimatedHours,
        acceptanceCriteria: [...task.acceptanceCriteria],
      });
      // record each link as soon as it exists, so a failure part-way loses nothing
      await TaskBreakdownModel.updateOne(
        { _id: leased._id, "tasks._id": task._id },
        { $set: { "tasks.$.taskKey": issue.key, importedProject: project._id } }
      );
      created.push(issue.key);
    }
  } finally {
    await TaskBreakdownModel.updateOne(
      { _id: leased._id },
      { $set: { importLockedAt: null } }
    );
  }

  return {
    created,
    skipped,
    breakdown: await present(await findOwned(user, id)),
  };
}
