import { z } from "zod";
import {
  AI_LIMITS,
  PROJECT_KEY_REGEX,
  TASK_PRIORITY_VALUES,
  TASK_STATUS,
  TASK_STATUS_VALUES,
} from "../constants.js";
import { requirementSchema } from "./ai.validator.js";
import { limitSchema, objectId, pageSchema } from "./common.js";

const text = (label: string, max: number) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

// a task the user reviewed (and maybe edited) in the breakdown editor
const breakdownTask = z.strictObject({
  // set when the task already exists in the saved breakdown; keeps its import link
  id: objectId("Task id").optional(),
  title: text("Task title", AI_LIMITS.TASK_TITLE_MAX),
  description: text("Task description", AI_LIMITS.TASK_DESCRIPTION_MAX),
  priority: z.enum(TASK_PRIORITY_VALUES, {
    error: `Priority must be one of: ${TASK_PRIORITY_VALUES.join(", ")}`,
  }),
  estimatedHours: z
    .number({ error: "Estimated hours must be a number" })
    .min(
      AI_LIMITS.HOURS_MIN,
      `Estimated hours must be at least ${AI_LIMITS.HOURS_MIN}`
    )
    .max(
      AI_LIMITS.HOURS_MAX,
      `Estimated hours must be at most ${AI_LIMITS.HOURS_MAX}`
    )
    .transform((hours) => Math.round(hours * 4) / 4),
  acceptanceCriteria: z
    .array(text("Acceptance criterion", AI_LIMITS.CRITERION_MAX), {
      error: "Acceptance criteria must be a list",
    })
    .max(
      AI_LIMITS.CRITERIA_MAX,
      `A task can have at most ${AI_LIMITS.CRITERIA_MAX} acceptance criteria`
    )
    .default([]),
  status: z
    .enum(TASK_STATUS_VALUES, {
      error: `Status must be one of: ${TASK_STATUS_VALUES.join(", ")}`,
    })
    .default(TASK_STATUS.TODO),
});

const tasks = z
  .array(breakdownTask, { error: "Tasks must be a list" })
  .min(1, "Add at least one task before saving")
  .max(
    AI_LIMITS.TASKS_MAX,
    `A breakdown can have at most ${AI_LIMITS.TASKS_MAX} tasks`
  );

const title = text("Title", AI_LIMITS.BREAKDOWN_TITLE_MAX);

// strictObject: user, taskKey and importedProject can never be mass-assigned
export const createBreakdownSchema = z.strictObject({
  // generated once per draft in the browser; a repeated save returns the same record
  draftId: z.uuid({ error: "Draft id is invalid" }),
  title,
  requirement: requirementSchema,
  tasks,
});

// PUT replaces the editable content in full
export const updateBreakdownSchema = z.strictObject({
  title,
  requirement: requirementSchema,
  tasks,
});

export const importBreakdownSchema = z.strictObject({
  projectKey: z
    .string({ error: "Choose a project" })
    .trim()
    .toUpperCase()
    .regex(PROJECT_KEY_REGEX, "Choose a project"),
  // omitted → every task not yet imported
  taskIds: z
    .array(objectId("Task id"))
    .min(1, "Choose at least one task")
    .max(AI_LIMITS.TASKS_MAX)
    .optional(),
});

export const listBreakdownsQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
  search: z.string().trim().max(100).optional(),
});

export type BreakdownTaskInput = z.infer<typeof breakdownTask>;
export type CreateBreakdownInput = z.infer<typeof createBreakdownSchema>;
export type UpdateBreakdownInput = z.infer<typeof updateBreakdownSchema>;
export type ImportBreakdownInput = z.infer<typeof importBreakdownSchema>;
export type ListBreakdownsQuery = z.infer<typeof listBreakdownsQuerySchema>;
