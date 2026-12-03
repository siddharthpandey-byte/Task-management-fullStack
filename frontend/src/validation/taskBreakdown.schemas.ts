import { z } from "zod";
import { AI_LIMITS } from "../constants/ai.constant";
import { TASK_PRIORITIES, TASK_STATUSES } from "../constants/task.constant";

// Same rules as backend validators/taskBreakdown.validator.ts; the backend remains the authority.

export const requirementSchema = z
  .string()
  .trim()
  .min(1, "Describe the feature you want broken down")
  .min(
    AI_LIMITS.REQUIREMENT_MIN,
    `Describe the feature in at least ${AI_LIMITS.REQUIREMENT_MIN} characters`
  )
  .max(
    AI_LIMITS.REQUIREMENT_MAX,
    `Keep the requirement under ${AI_LIMITS.REQUIREMENT_MAX} characters`
  );

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

// the inline task editor; hours arrive as text from the input
export const draftTaskSchema = z.object({
  title: text("Title", AI_LIMITS.TASK_TITLE_MAX),
  description: text("Description", AI_LIMITS.TASK_DESCRIPTION_MAX),
  priority: z.enum(TASK_PRIORITIES),
  status: z.enum(TASK_STATUSES),
  estimatedHours: z.coerce
    .number({ error: "Enter the estimate in hours" })
    .refine(Number.isFinite, "Enter the estimate in hours")
    .min(AI_LIMITS.HOURS_MIN, `Estimate must be at least ${AI_LIMITS.HOURS_MIN} hours`)
    .max(AI_LIMITS.HOURS_MAX, `Estimate must be at most ${AI_LIMITS.HOURS_MAX} hours`)
    .transform((hours) => Math.round(hours * 4) / 4),
  acceptanceCriteria: z
    .array(
      z
        .string()
        .trim()
        .max(
          AI_LIMITS.CRITERION_MAX,
          `Keep each criterion under ${AI_LIMITS.CRITERION_MAX} characters`
        )
    )
    .transform((list) => list.filter(Boolean))
    .pipe(
      z
        .array(z.string())
        .max(
          AI_LIMITS.CRITERIA_MAX,
          `A task can have at most ${AI_LIMITS.CRITERIA_MAX} acceptance criteria`
        )
    ),
});

export type DraftTaskForm = z.input<typeof draftTaskSchema>;
export type DraftTaskValues = z.output<typeof draftTaskSchema>;

export const breakdownTitleSchema = text("Title", AI_LIMITS.BREAKDOWN_TITLE_MAX);

// field path → first message, e.g. { title: "Title is required" }
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    errors[key] ??= issue.message;
  }
  return errors;
}
