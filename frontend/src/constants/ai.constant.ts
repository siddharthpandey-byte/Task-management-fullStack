// Mirrors backend constants.ts (AI_LIMITS, AI_PRIORITY_VALUES)
export const AI_LIMITS = {
  REQUIREMENT_MIN: 10,
  REQUIREMENT_MAX: 4000,
  BREAKDOWN_TITLE_MAX: 120,
  TASKS_MAX: 20,
  TASK_TITLE_MAX: 200,
  TASK_DESCRIPTION_MAX: 2000,
  CRITERIA_MAX: 10,
  CRITERION_MAX: 300,
  HOURS_MIN: 0.25,
  HOURS_MAX: 80,
} as const;

// a generation can take a while (the model reasons before answering)
export const AI_REQUEST_TIMEOUT_MS = 120_000;

export const AI_REQUIREMENT_EXAMPLE =
  "Build a user authentication system with signup, login, JWT authentication, password hashing, and protected routes.";

export const BREAKDOWN_PAGE_SIZE = 10;
