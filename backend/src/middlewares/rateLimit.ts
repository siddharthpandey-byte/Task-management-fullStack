import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

// applied to all /api routes; health checks are skipped so load balancers never get throttled
export const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: (req) => req.path.endsWith("/health"),
  handler: (_req, _res, next) =>
    next(new ApiError(429, "Too many requests, please try again later")),
});

const authLimiterOptions = {
  windowMs: 15 * 60_000,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(
      new ApiError(429, "Too many attempts. Please try again in a few minutes.")
    ),
} satisfies Parameters<typeof rateLimit>[0];

// brute-force protection for credential endpoints; each limiter keeps its own counter
// login: only failed attempts count, so a user signing in normally is never throttled
export const loginLimiter = rateLimit({
  ...authLimiterOptions,
  skipSuccessfulRequests: true,
});
export const signupLimiter = rateLimit(authLimiterOptions);
export const passwordResetLimiter = rateLimit(authLimiterOptions);

// AI generation costs money per call: a per-user budget (runs after authenticate,
// so the key is the signed-in user rather than an IP shared by an office)
export const aiLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.AI_RATE_LIMIT_MAX,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => `ai:${req.user?.id ?? "anonymous"}`,
  handler: (_req, _res, next) =>
    next(
      new ApiError(
        429,
        "You've generated a lot of tasks in a short time. Please wait a few minutes and try again."
      )
    ),
});
