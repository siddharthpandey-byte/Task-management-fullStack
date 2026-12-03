import { z } from "zod";
import {
  AI_LIMITS,
  AI_PRIORITY_VALUES,
  TASK_STATUS,
  roundHours,
} from "../constants.js";

// --- requests ----------------------------------------------------------------

export const requirementSchema = z
  .string({ error: "Describe the feature you want broken down" })
  .trim()
  .min(
    AI_LIMITS.REQUIREMENT_MIN,
    `Describe the feature in at least ${AI_LIMITS.REQUIREMENT_MIN} characters`
  )
  .max(
    AI_LIMITS.REQUIREMENT_MAX,
    `The requirement must be at most ${AI_LIMITS.REQUIREMENT_MAX} characters`
  );

export const generateTasksSchema = z.strictObject({
  requirement: requirementSchema,
});

// context for regenerating one task: the other tasks' titles keep it from duplicating them
export const regenerateTaskSchema = z.strictObject({
  requirement: requirementSchema,
  otherTaskTitles: z
    .array(z.string().trim().max(AI_LIMITS.TASK_TITLE_MAX))
    .max(AI_LIMITS.TASKS_MAX)
    .default([]),
  task: z
    .strictObject({
      title: z.string().trim().max(AI_LIMITS.TASK_TITLE_MAX),
      description: z
        .string()
        .trim()
        .max(AI_LIMITS.TASK_DESCRIPTION_MAX)
        .default(""),
    })
    .optional(),
});

export type GenerateTasksInput = z.infer<typeof generateTasksSchema>;
export type RegenerateTaskInput = z.infer<typeof regenerateTaskSchema>;

// --- model output ------------------------------------------------------------

// What the model is constrained to (sent as JSON Schema). Shapes and enums only:
// length and count limits are enforced afterwards by the strict schemas below,
// so a long-winded answer gets a clear 502 instead of a rejected request.
const wireTask = z.object({
  title: z.string(),
  description: z.string(),
  priority: z.enum(AI_PRIORITY_VALUES),
  estimatedHours: z.number(),
  acceptanceCriteria: z.array(z.string()),
});

export const wireBreakdownSchema = z.object({
  title: z.string(),
  tasks: z.array(wireTask),
});
export const wireTaskSchema = z.object({ task: wireTask });

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is empty`)
    .max(max, `${label} is longer than ${max} characters`);

// The model's answer must pass this before anything is returned to the client.
export const generatedTaskSchema = z
  .object({
    title: text("Task title", AI_LIMITS.TASK_TITLE_MAX),
    description: text("Task description", AI_LIMITS.TASK_DESCRIPTION_MAX),
    priority: z.enum(AI_PRIORITY_VALUES),
    estimatedHours: z
      .number()
      .finite()
      .positive("Estimated hours must be positive")
      .max(
        AI_LIMITS.HOURS_MAX,
        `Estimated hours exceed ${AI_LIMITS.HOURS_MAX}`
      ),
    acceptanceCriteria: z.array(z.string()).max(AI_LIMITS.CRITERIA_MAX * 2),
  })
  .transform((task) => {
    // trim, drop blanks and duplicates, then cap
    const seen = new Set<string>();
    const criteria: string[] = [];
    for (const raw of task.acceptanceCriteria) {
      const item = raw.trim().slice(0, AI_LIMITS.CRITERION_MAX);
      const dedupeKey = item.toLowerCase();
      if (!item || seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      criteria.push(item);
    }
    return {
      title: task.title,
      description: task.description,
      priority: task.priority,
      estimatedHours: roundHours(task.estimatedHours),
      acceptanceCriteria: criteria.slice(0, AI_LIMITS.CRITERIA_MAX),
      // generated work always starts in To Do, whatever the model says
      status: TASK_STATUS.TODO,
    };
  })
  .refine((task) => task.acceptanceCriteria.length > 0, {
    message: "Task has no acceptance criteria",
    path: ["acceptanceCriteria"],
  });

export const generatedBreakdownSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Breakdown title is empty")
    .transform((title) => title.slice(0, AI_LIMITS.BREAKDOWN_TITLE_MAX)),
  tasks: z
    .array(generatedTaskSchema)
    .min(1, "No tasks were generated")
    .max(
      AI_LIMITS.TASKS_MAX,
      `More than ${AI_LIMITS.TASKS_MAX} tasks were generated`
    ),
});

export const generatedSingleTaskSchema = z.object({
  task: generatedTaskSchema,
});

export type GeneratedTask = z.infer<typeof generatedTaskSchema>;
export type GeneratedBreakdown = z.infer<typeof generatedBreakdownSchema>;
