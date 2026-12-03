import { Types } from "mongoose";
import {
  TASK_PRIORITY_VALUES,
  TASK_STATUS,
  TASK_STATUS_VALUES,
  type TaskPriority,
  type TaskStatus,
} from "../constants.js";
import { ProjectModel } from "../models/project.model.js";
import { TaskModel } from "../models/task.model.js";
import { UserModel } from "../models/user.model.js";
import type { AuthUser } from "../types/express.js";
import { findVisibleProject, PERSON_FIELDS } from "./project.service.js";
import { startOfTodayUtc, TASK_POPULATE } from "./task.service.js";

export const REPORT_TREND_DAYS = 14;
export const REPORT_OVERDUE_LIMIT = 10;
export const REPORT_PROJECTS_LIMIT = 8;
export const REPORT_ASSIGNEES_LIMIT = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

type Match = Record<string, unknown>;
const open = { status: { $ne: TASK_STATUS.DONE } };

// --- shared building blocks ------------------------------------------------
// Every report (global dashboard or a single project) is computed from the same
// pieces over a task `match`, so the numbers always agree with each other.

export async function buildReport(match: Match) {
  const today = startOfTodayUtc();
  const overdueMatch = {
    ...match,
    ...open,
    dueDate: { $ne: null, $lt: today },
  };

  const [statusRows, priorityRows, overdueTasks, overdueTotal, trend] =
    await Promise.all([
      TaskModel.aggregate<{ _id: TaskStatus; count: number }>([
        { $match: match },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      TaskModel.aggregate<{ _id: TaskPriority; count: number }>([
        { $match: { ...match, ...open } },
        { $group: { _id: "$priority", count: { $sum: 1 } } },
      ]),
      // oldest due first: the most overdue work is the most urgent
      TaskModel.find(overdueMatch)
        .sort({ dueDate: 1, priorityRank: -1, _id: 1 })
        .limit(REPORT_OVERDUE_LIMIT)
        .populate(TASK_POPULATE),
      TaskModel.countDocuments(overdueMatch),
      buildTrend(match, today),
    ]);

  const statusOf = new Map(statusRows.map((row) => [row._id, row.count]));
  const priorityOf = new Map(priorityRows.map((row) => [row._id, row.count]));
  const total = statusRows.reduce((sum, row) => sum + row.count, 0);
  const done = statusOf.get(TASK_STATUS.DONE) ?? 0;

  return {
    totals: {
      total,
      open: total - done,
      done,
      overdue: overdueTotal,
      progress: progressOf(done, total),
    },
    statusCounts: TASK_STATUS_VALUES.map((status) => ({
      status,
      count: statusOf.get(status) ?? 0,
    })),
    // open work only: finished tasks don't need prioritising
    priorityCounts: [...TASK_PRIORITY_VALUES].reverse().map((priority) => ({
      priority,
      count: priorityOf.get(priority) ?? 0,
    })),
    overdue: { tasks: overdueTasks, total: overdueTotal },
    trend,
  };
}

// whole-number percentage; an empty project is 0% rather than NaN
const progressOf = (done: number, total: number) =>
  total === 0 ? 0 : Math.round((done / total) * 100);

// created vs completed per UTC day, oldest first, zero-filled
async function buildTrend(match: Match, today: Date) {
  const since = new Date(today.getTime() - (REPORT_TREND_DAYS - 1) * DAY_MS);
  const perDay = (field: string) =>
    TaskModel.aggregate<{ _id: Date; count: number }>([
      { $match: { ...match, [field]: { $gte: since } } },
      {
        $group: {
          _id: {
            $dateTrunc: { date: `$${field}`, unit: "day", timezone: "UTC" },
          },
          count: { $sum: 1 },
        },
      },
    ]);

  const [created, completed] = await Promise.all([
    perDay("createdAt"),
    perDay("completedAt"),
  ]);
  const byDay = (rows: { _id: Date; count: number }[]) =>
    new Map(rows.map((row) => [row._id.toISOString().slice(0, 10), row.count]));
  const createdOf = byDay(created);
  const completedOf = byDay(completed);

  return Array.from({ length: REPORT_TREND_DAYS }, (_, i) => {
    const date = new Date(since.getTime() + i * DAY_MS)
      .toISOString()
      .slice(0, 10);
    return {
      date,
      created: createdOf.get(date) ?? 0,
      completed: completedOf.get(date) ?? 0,
    };
  });
}

// progress per project, busiest (most open work) first
export async function projectProgress(projectIds: Types.ObjectId[]) {
  if (projectIds.length === 0) return [];
  const today = startOfTodayUtc();
  const rows = await TaskModel.aggregate<{
    _id: Types.ObjectId;
    total: number;
    done: number;
    overdue: number;
  }>([
    { $match: { project: { $in: projectIds } } },
    {
      $group: {
        _id: "$project",
        total: { $sum: 1 },
        done: {
          $sum: { $cond: [{ $eq: ["$status", TASK_STATUS.DONE] }, 1, 0] },
        },
        overdue: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ["$status", TASK_STATUS.DONE] },
                  { $ne: ["$dueDate", null] },
                  { $lt: ["$dueDate", today] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
    { $addFields: { open: { $subtract: ["$total", "$done"] } } },
    { $sort: { open: -1, overdue: -1, _id: 1 } },
    { $limit: REPORT_PROJECTS_LIMIT },
  ]);

  const projects = await ProjectModel.find({
    _id: { $in: rows.map((row) => row._id) },
  })
    .select("key name")
    .lean();
  const projectOf = new Map(projects.map((p) => [String(p._id), p]));

  return rows.flatMap((row) => {
    const project = projectOf.get(String(row._id));
    if (!project) return [];
    return [
      {
        key: project.key,
        name: project.name,
        total: row.total,
        done: row.done,
        open: row.total - row.done,
        overdue: row.overdue,
        progress: progressOf(row.done, row.total),
      },
    ];
  });
}

// open/done per assignee for one project; unassigned work is its own row
async function assigneeWorkload(projectId: Types.ObjectId) {
  const rows = await TaskModel.aggregate<{
    _id: Types.ObjectId | null;
    open: number;
    done: number;
  }>([
    { $match: { project: projectId } },
    {
      $group: {
        _id: "$assignee",
        open: {
          $sum: { $cond: [{ $ne: ["$status", TASK_STATUS.DONE] }, 1, 0] },
        },
        done: {
          $sum: { $cond: [{ $eq: ["$status", TASK_STATUS.DONE] }, 1, 0] },
        },
      },
    },
    // on ties, real people before the "Unassigned" bucket
    { $addFields: { unassigned: { $cond: [{ $eq: ["$_id", null] }, 1, 0] } } },
    { $sort: { open: -1, done: -1, unassigned: 1, _id: 1 } },
    { $limit: REPORT_ASSIGNEES_LIMIT },
  ]);

  const ids = rows.flatMap((row) => (row._id ? [row._id] : []));
  const people = await UserModel.find({ _id: { $in: ids } })
    .select(PERSON_FIELDS)
    .lean();
  const personOf = new Map(people.map((p) => [String(p._id), p]));

  return rows.map((row) => {
    const person = row._id ? personOf.get(String(row._id)) : undefined;
    return {
      id: row._id ? String(row._id) : null,
      name: person?.name ?? (row._id ? "Former user" : "Unassigned"),
      isActive: person?.isActive ?? true,
      open: row.open,
      done: row.done,
    };
  });
}

// --- per-project report ----------------------------------------------------

export async function getProjectReport(user: AuthUser, key: string) {
  const project = await findVisibleProject(user, key);
  const [report, assignees] = await Promise.all([
    buildReport({ project: project._id }),
    assigneeWorkload(project._id),
  ]);
  return {
    project: { key: project.key, name: project.name, status: project.status },
    ...report,
    assignees,
  };
}
