// Fills the app with realistic demo data through the real REST API, so every
// validation and service rule applies (task keys, board rank, completedAt…).
//
// Usage (backend running, ideally a seed-only instance with raised rate limits):
//   PORT=4100 AUTH_RATE_LIMIT_MAX=1000 RATE_LIMIT_MAX=10000 npx tsx src/index.ts
//   SEED_API_URL=http://localhost:4100/api/v1 npm run seed:demo
//   npm run seed:demo:reset      # remove only the demo records (direct DB access)
//
// Re-runnable: existing demo users sign in instead of signing up, existing demo
// projects are reused, and tasks are only added to a demo project with none.
import type { Types } from "mongoose";
import { env } from "../config/env.js";
import { connectDB, disconnectDB } from "../db/connect.js";
import { ProjectModel } from "../models/project.model.js";
import { SessionModel } from "../models/session.model.js";
import { TaskModel } from "../models/task.model.js";
import { UserModel } from "../models/user.model.js";
import {
  DEMO_EMAIL_DOMAIN,
  DEMO_PASSWORD,
  DEMO_PROJECTS,
  DEMO_USERS,
  demoEmail,
  type DemoProject,
} from "./seedDemo.data.js";

const API_URL = (
  process.env.SEED_API_URL ?? `http://localhost:${env.PORT}/api/v1`
).replace(/\/$/, "");

type Status = "todo" | "in_progress" | "in_review" | "done";
type Priority = "lowest" | "low" | "medium" | "high" | "highest";

interface ApiUser {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

// ---------- tiny HTTP client with a cookie jar per signed-in user ----------

class Session {
  private cookies = new Map<string, string>();

  constructor(public readonly label: string) {}

  private remember(res: Response) {
    for (const raw of res.headers.getSetCookie()) {
      const [pair] = raw.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0)
        this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1));
    }
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(this.cookies.size
          ? {
              Cookie: [...this.cookies]
                .map(([name, value]) => `${name}=${value}`)
                .join("; "),
            }
          : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    this.remember(res);
    const json = (await res.json().catch(() => null)) as {
      data?: T;
      message?: string;
    } | null;
    if (!res.ok) {
      const error = new Error(
        `${method} ${path} → ${res.status}: ${json?.message ?? res.statusText}`
      ) as Error & { status?: number };
      error.status = res.status;
      throw error;
    }
    return json?.data as T;
  }
}

const statusOf = (err: unknown) =>
  (err as { status?: number } | null)?.status ?? 0;

// ---------- deterministic randomness, so re-runs look the same ----------

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261203);
const pick = <T>(items: readonly T[]) =>
  items[Math.floor(rand() * items.length)];
const between = (min: number, max: number) =>
  min + Math.floor(rand() * (max - min + 1));
const weighted = <T extends string>(weights: Partial<Record<T, number>>): T => {
  const entries = Object.entries(weights) as [T, number][];
  let roll = rand() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
};

const dayOffset = (days: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

// due date that makes sense for where the work is
function dueDateFor(status: Status): string | undefined {
  if (rand() < 0.15) return undefined;
  switch (status) {
    case "todo":
      return dayOffset(between(1, 30));
    case "in_progress":
      return dayOffset(between(-6, 14)); // some overdue, some due today
    case "in_review":
      return dayOffset(between(-3, 7));
    case "done":
      return dayOffset(between(-25, 2));
  }
}

const ESTIMATES = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24];

// ---------- steps ----------

async function signInAdmin(): Promise<{ session: Session; user: ApiUser }> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "ADMIN_EMAIL and ADMIN_PASSWORD must be set in backend/.env"
    );
  }
  const session = new Session("admin");
  try {
    const { user } = await session.request<{ user: ApiUser }>(
      "POST",
      "/auth/login",
      {
        email,
        password,
      }
    );
    if (user.role !== "admin") throw new Error(`${email} is not an admin`);
    return { session, user };
  } catch (err) {
    if (statusOf(err) === 401) {
      throw new Error(
        "Admin login failed. Run `npm run seed:admin` first (it uses ADMIN_EMAIL / ADMIN_PASSWORD)."
      );
    }
    throw err;
  }
}

async function ensureUsers(admin: Session) {
  const sessions = new Map<string, Session>();
  const users = new Map<string, ApiUser>();

  for (const demo of DEMO_USERS) {
    const email = demoEmail(demo.name);
    const session = new Session(demo.name);
    let user: ApiUser;
    try {
      ({ user } = await session.request<{ user: ApiUser }>(
        "POST",
        "/auth/signup",
        {
          name: demo.name,
          email,
          password: DEMO_PASSWORD,
        }
      ));
      console.log(`  + ${demo.name} <${email}>`);
    } catch (err) {
      if (statusOf(err) !== 409) throw err;
      // already seeded: reactivate if a previous run deactivated them, then sign in
      const existing = await findUserByEmail(admin, email);
      if (existing && !existing.isActive) {
        await admin.request("PATCH", `/users/${existing.id}/status`, {
          isActive: true,
        });
      }
      ({ user } = await session.request<{ user: ApiUser }>(
        "POST",
        "/auth/login",
        {
          email,
          password: DEMO_PASSWORD,
        }
      ));
      console.log(`  = ${demo.name} (exists)`);
    }
    if (user.role !== demo.role) {
      await admin.request("PATCH", `/users/${user.id}/role`, {
        role: demo.role,
      });
      user = { ...user, role: demo.role };
    }
    sessions.set(demo.name, session);
    users.set(demo.name, user);
  }
  return { sessions, users };
}

async function findUserByEmail(admin: Session, email: string) {
  const data = await admin.request<{ users?: ApiUser[] }>(
    "GET",
    `/users?search=${encodeURIComponent(email)}`
  );
  return data?.users?.find((u) => u.email === email);
}

async function projectTaskCount(admin: Session, key: string) {
  const board = await admin.request<{ columns: { total: number }[] }>(
    "GET",
    `/projects/${key}/board`
  );
  return board.columns.reduce((sum, column) => sum + column.total, 0);
}

async function ensureProject(
  admin: Session,
  adminUser: ApiUser,
  users: Map<string, ApiUser>,
  project: DemoProject
) {
  const idOf = (name: string) => {
    if (name === "admin") return adminUser.id;
    const user = users.get(name);
    if (!user)
      throw new Error(`Unknown demo user "${name}" in project ${project.key}`);
    return user.id;
  };

  try {
    const { project: existing } = await admin.request<{
      project: { key: string; status: string };
    }>("GET", `/projects/${project.key}`);
    console.log(`  = ${project.key} ${project.name} (exists)`);
    return existing;
  } catch (err) {
    if (statusOf(err) !== 404) throw err;
  }

  const { project: created } = await admin.request<{
    project: { key: string; status: string };
  }>("POST", "/projects", {
    name: project.name,
    key: project.key,
    description: project.description,
    leadId: idOf(project.lead),
    memberIds: project.members.map(idOf),
  });
  console.log(`  + ${project.key} ${project.name}`);
  return created;
}

async function seedTasks(
  project: DemoProject,
  users: Map<string, ApiUser>,
  sessions: Map<string, Session>,
  admin: Session
) {
  // reporters/assignees are drawn from the project's people
  const people = [
    ...project.members,
    ...(project.lead === "admin" ? [] : [project.lead]),
  ];
  const counts: Record<Status, number> = {
    todo: 0,
    in_progress: 0,
    in_review: 0,
    done: 0,
  };

  for (const template of project.tasks) {
    const status: Status = project.archive
      ? weighted<Status>({ done: 85, in_review: 5, todo: 10 })
      : weighted<Status>({
          todo: 35,
          in_progress: 25,
          in_review: 15,
          done: 25,
        });
    const priority =
      template.type === "bug"
        ? weighted<Priority>({
            highest: 15,
            high: 40,
            medium: 35,
            low: 10,
            lowest: 0,
          })
        : weighted<Priority>({
            highest: 5,
            high: 20,
            medium: 45,
            low: 20,
            lowest: 10,
          });
    const reporterName = pick(people);
    const reporter =
      project.lead === "admin" && rand() < 0.2
        ? admin
        : sessions.get(reporterName)!;
    const assignee = rand() < 0.1 ? null : users.get(pick(people))!;
    const dueDate = dueDateFor(status);

    await reporter.request("POST", `/projects/${project.key}/tasks`, {
      title: template.title,
      description: template.description,
      type: template.type,
      status,
      priority,
      ...(assignee ? { assigneeId: assignee.id } : {}),
      ...(dueDate ? { dueDate } : {}),
      labels: template.labels,
      ...(rand() < 0.85 ? { estimateHours: pick(ESTIMATES) } : {}),
      ...(template.criteria ? { acceptanceCriteria: template.criteria } : {}),
    });
    counts[status] += 1;
  }
  return counts;
}

async function seed() {
  console.log(`Seeding demo data via ${API_URL}\n`);
  await fetch(`${API_URL}/health`).catch(() => {
    throw new Error(`Backend not reachable at ${API_URL}. Start it first.`);
  });

  const { session: admin, user: adminUser } = await signInAdmin();

  console.log("Users");
  const { sessions, users } = await ensureUsers(admin);

  console.log("\nProjects");
  const summary: { key: string; name: string; tasks: string }[] = [];
  for (const project of DEMO_PROJECTS) {
    const current = await ensureProject(admin, adminUser, users, project);
    if (current.status !== "active") {
      summary.push({
        key: project.key,
        name: project.name,
        tasks: "archived, left as is",
      });
      continue;
    }
    const existingTasks = await projectTaskCount(admin, project.key);
    if (existingTasks > 0) {
      summary.push({
        key: project.key,
        name: project.name,
        tasks: `${existingTasks} already present, skipped`,
      });
    } else {
      const counts = await seedTasks(project, users, sessions, admin);
      summary.push({
        key: project.key,
        name: project.name,
        tasks: Object.entries(counts)
          .map(([status, n]) => `${status} ${n}`)
          .join(", "),
      });
    }
    if (project.archive) {
      await admin.request("POST", `/projects/${project.key}/archive`);
    }
  }

  // deactivate last, so their tasks were created while they were active
  for (const demo of DEMO_USERS.filter((u) => u.inactive)) {
    const user = users.get(demo.name)!;
    await admin.request("PATCH", `/users/${user.id}/status`, {
      isActive: false,
    });
  }

  console.log("\nSummary");
  console.table(summary);
  console.table(
    DEMO_USERS.map((u) => ({
      name: u.name,
      email: demoEmail(u.name),
      role: u.role,
      active: !u.inactive,
    }))
  );
  console.log(`\nDemo password for every demo account: ${DEMO_PASSWORD}`);
}

// The API has no way to delete users or projects, so reset goes to the database,
// touching only demo projects (by key) and demo accounts (by email domain).
async function reset() {
  const keys = DEMO_PROJECTS.map((p) => p.key);
  await connectDB();
  try {
    const projectIds = (await ProjectModel.distinct("_id", {
      key: { $in: keys },
    })) as Types.ObjectId[];
    const userIds = (await UserModel.distinct("_id", {
      email: { $regex: `@${DEMO_EMAIL_DOMAIN.replace(/\./g, "\\.")}$` },
    })) as Types.ObjectId[];

    const tasks = await TaskModel.deleteMany({ project: { $in: projectIds } });
    const removedProjects = await ProjectModel.deleteMany({
      _id: { $in: projectIds },
    });
    // demo users may still be members of non-demo projects someone created by hand
    await ProjectModel.updateMany(
      { members: { $in: userIds } },
      { $pull: { members: { $in: userIds } } }
    );
    await TaskModel.updateMany(
      { assignee: { $in: userIds } },
      { $set: { assignee: null } }
    );
    const sessions = await SessionModel.deleteMany({ user: { $in: userIds } });
    const removedUsers = await UserModel.deleteMany({ _id: { $in: userIds } });

    console.log(
      `Removed ${tasks.deletedCount} tasks, ${removedProjects.deletedCount} projects, ` +
        `${removedUsers.deletedCount} users and ${sessions.deletedCount} sessions.`
    );
  } finally {
    await disconnectDB();
  }
}

async function main() {
  if (env.NODE_ENV === "production") {
    throw new Error("Refusing to seed demo data with NODE_ENV=production");
  }
  if (process.argv.includes("--reset")) await reset();
  else await seed();
}

main().catch((err: unknown) => {
  console.error(
    "\nDemo seed failed:",
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
