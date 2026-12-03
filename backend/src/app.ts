import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { API_PREFIX, TASK_BREAKDOWN_BODY_LIMIT } from "./constants.js";
import routes from "./routes/index.js";
import { apiLimiter } from "./middlewares/rateLimit.js";
import { originCheck } from "./middlewares/originCheck.js";
import { notFound } from "./middlewares/notFound.js";
import { errorHandler } from "./middlewares/errorHandler.js";

const app = express();

// trust exactly TRUST_PROXY hops so req.ip is the real client ip behind a proxy
// (needed for rate limiting); never "true", which would trust a spoofed header
app.set("trust proxy", env.TRUST_PROXY);
app.disable("x-powered-by");

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
// a saved breakdown (up to 20 tasks with criteria) is larger than any other body;
// this parser runs first for that path and the global one then skips the parsed body
app.use(
  `${API_PREFIX}/task-breakdowns`,
  express.json({ limit: TASK_BREAKDOWN_BODY_LIMIT })
);
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(express.static("public"));
app.use(cookieParser());
if (env.NODE_ENV !== "test") {
  app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));
}

app.use("/api", apiLimiter, originCheck);
app.use(API_PREFIX, routes);

app.use(notFound);
app.use(errorHandler);

export default app;
