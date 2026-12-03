import type { Request, Response, NextFunction } from "express";
import type { z } from "zod";
import { ApiError } from "../utils/ApiError.js";

// validate req.body against a zod schema and replace it with the parsed data
// usage: router.post("/", validate(createUserSchema), controller) — schemas go in src/validators/
export const validate =
  (schema: z.ZodType) => (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body ?? {});

    if (!result.success) {
      const errors = toFieldErrors(result.error.issues);
      return next(
        new ApiError(400, errors[0]?.message ?? "Validation failed", errors)
      );
    }

    req.body = result.data;
    next();
  };

const toFieldErrors = (issues: z.core.$ZodIssue[]) =>
  issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));

// parse req.query (or any input) against a zod schema; a failure is a 400 that
// names each bad parameter, in the same shape as validate()
export function parseQuery<T extends z.ZodType>(
  schema: T,
  query: unknown
): z.output<T> {
  const result = schema.safeParse(query ?? {});
  if (!result.success) {
    const errors = toFieldErrors(result.error.issues);
    throw new ApiError(
      400,
      errors[0]
        ? `Invalid query parameter "${errors[0].field}": ${errors[0].message}`
        : "Invalid query parameters",
      errors
    );
  }
  return result.data;
}
