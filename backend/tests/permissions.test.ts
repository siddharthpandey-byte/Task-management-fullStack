import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { API_PREFIX, COOKIES, type Role } from "../src/constants.js";
import { ProjectModel } from "../src/models/project.model.js";
import { UserModel } from "../src/models/user.model.js";
import { signAccessToken } from "../src/utils/tokens.js";
import { useTestDatabase } from "./helpers/db.js";

// The whole permission model in one table: every endpoint × every kind of caller.
//
//   admin       global admin, not on any project
//   lead        manager who leads WEB (and ARC)
//   manager     manager who is not on WEB
//   member      member of WEB, reporter of WEB-1
//   colleague   member of WEB, not the reporter of WEB-1
//   outsider    member who is not on WEB
//   anon        no session
//
// WEB is active, ARC is archived. Each row gets a fresh database, so a row's
// writes can't affect another row. Expected codes: hidden resources are 404
// (never 403) so keys don't leak; archived projects are 409 (read-only).

useTestDatabase();

const ACTORS = [
  "admin",
  "lead",
  "manager",
  "member",
  "colleague",
  "outsider",
  "anon",
] as const;
type Actor = (typeof ACTORS)[number];
type Expected = Record<Actor, number>;

const ROLE_OF: Record<Exclude<Actor, "anon">, Role> = {
  admin: "admin",
  lead: "manager",
  manager: "manager",
  member: "member",
  colleague: "member",
  outsider: "member",
};

let ipCounter = 1;

// a signed-in client without going through signup/login (no argon2 per cell)
function clientFor(id: string | null, role: Role | null) {
  const ip = `10.99.${(ipCounter >> 8) & 255}.${ipCounter++ & 255}`;
  const cookie =
    id && role ? `${COOKIES.ACCESS_TOKEN}=${signAccessToken(id, role)}` : "";
  const withHeaders = (req: request.Test) => {
    req.set("X-Forwarded-For", ip);
    if (cookie) req.set("Cookie", cookie);
    return req;
  };
  return (method: Method, path: string, body?: object) =>
    withHeaders(request(app)[method](`${API_PREFIX}${path}`)).send(body);
}

type Method = "get" | "post" | "patch" | "put" | "delete";
type Fixture = Awaited<ReturnType<typeof setup>>;

async function setup() {
  const ids = {} as Record<Exclude<Actor, "anon">, string>;
  for (const actor of Object.keys(ROLE_OF) as (keyof typeof ROLE_OF)[]) {
    const user = await UserModel.create({
      name: `The ${actor}`,
      email: `${actor}@example.com`,
      password: "not-a-real-hash",
      role: ROLE_OF[actor],
    });
    ids[actor] = String(user._id);
  }

  const base = { lead: ids.lead, createdBy: ids.lead };
  await ProjectModel.create({
    ...base,
    name: "Website",
    key: "WEB",
    members: [ids.lead, ids.member, ids.colleague],
  });
  await ProjectModel.create({
    ...base,
    name: "Archive",
    key: "ARC",
    members: [ids.lead, ids.member],
  });

  const as = Object.fromEntries(
    ACTORS.map((actor) => [
      actor,
      actor === "anon"
        ? clientFor(null, null)
        : clientFor(ids[actor], ROLE_OF[actor]),
    ])
  ) as Record<Actor, ReturnType<typeof clientFor>>;

  // WEB-1 reported by member; ARC-1 created before archiving
  expect(
    (await as.member("post", "/projects/WEB/tasks", { title: "Fix login" }))
      .status
  ).toBe(201);
  expect(
    (await as.member("post", "/projects/ARC/tasks", { title: "Old work" }))
      .status
  ).toBe(201);
  expect((await as.lead("post", "/projects/ARC/archive")).status).toBe(200);

  return { ids, as };
}

interface Row {
  name: string;
  request: (f: Fixture) => [Method, string, object?];
  expected: Expected;
}

const all = (code: number, overrides: Partial<Expected> = {}): Expected => ({
  admin: code,
  lead: code,
  manager: code,
  member: code,
  colleague: code,
  outsider: code,
  anon: 401,
  ...overrides,
});

// visible to admins, managers and members of the project; hidden from others
const readable = all(200, { outsider: 404 });
// project management: admin or the project's lead; members are stopped by the
// global role check (403), a non-lead manager by the project check (403)
const leadOnly = (ok: number) => all(403, { admin: ok, lead: ok });

const ROWS: Row[] = [
  // --- projects ---------------------------------------------------------------
  {
    name: "list projects",
    request: () => ["get", "/projects"],
    expected: all(200),
  },
  {
    name: "create project",
    request: () => ["post", "/projects", { name: "New thing", key: "NEW" }],
    expected: all(201, { member: 403, colleague: 403, outsider: 403 }),
  },
  {
    name: "view project",
    request: () => ["get", "/projects/WEB"],
    expected: readable,
  },
  {
    name: "rename project",
    request: () => ["patch", "/projects/WEB", { name: "Renamed" }],
    expected: leadOnly(200),
  },
  {
    name: "archive project",
    request: () => ["post", "/projects/WEB/archive"],
    expected: leadOnly(200),
  },
  {
    name: "restore archived project",
    request: () => ["post", "/projects/ARC/restore"],
    // ARC's member can see it; the outsider and colleague can't
    expected: all(403, {
      admin: 200,
      lead: 200,
      colleague: 403,
      outsider: 403,
    }),
  },
  {
    name: "rename archived project",
    request: () => ["patch", "/projects/ARC", { name: "Renamed" }],
    expected: all(403, { admin: 409, lead: 409 }),
  },

  // --- team -------------------------------------------------------------------
  {
    name: "list team",
    request: () => ["get", "/projects/WEB/members"],
    expected: readable,
  },
  {
    name: "add team member",
    request: (f) => [
      "post",
      "/projects/WEB/members",
      { userIds: [f.ids.outsider] },
    ],
    expected: leadOnly(200),
  },
  {
    name: "remove team member",
    request: (f) => ["delete", `/projects/WEB/members/${f.ids.colleague}`],
    expected: leadOnly(200),
  },

  // --- project tasks, board, report -------------------------------------------
  {
    name: "list project tasks",
    request: () => ["get", "/projects/WEB/tasks"],
    expected: readable,
  },
  {
    name: "view board",
    request: () => ["get", "/projects/WEB/board"],
    expected: readable,
  },
  {
    name: "view report",
    request: () => ["get", "/projects/WEB/report"],
    expected: readable,
  },
  {
    name: "create task",
    request: () => ["post", "/projects/WEB/tasks", { title: "New task" }],
    // a manager can browse every project but only its people work on it
    expected: all(201, { manager: 403, outsider: 404 }),
  },
  {
    name: "create task in archived project",
    request: () => ["post", "/projects/ARC/tasks", { title: "New task" }],
    expected: all(409, { colleague: 404, outsider: 404 }),
  },

  // --- tasks ------------------------------------------------------------------
  {
    name: "list my tasks",
    request: () => ["get", "/tasks"],
    expected: all(200),
  },
  {
    name: "view task",
    request: () => ["get", "/tasks/WEB-1"],
    expected: readable,
  },
  {
    name: "edit task",
    request: () => ["patch", "/tasks/WEB-1", { title: "Edited" }],
    expected: all(200, { manager: 403, outsider: 404 }),
  },
  {
    name: "move task on board",
    request: () => ["post", "/tasks/WEB-1/move", { status: "in_progress" }],
    expected: all(200, { manager: 403, outsider: 404 }),
  },
  {
    name: "delete task",
    request: () => ["delete", "/tasks/WEB-1"],
    // admin, the lead, or the reporter (member); not another teammate
    expected: all(200, { manager: 403, colleague: 403, outsider: 404 }),
  },
  {
    name: "edit task in archived project",
    request: () => ["patch", "/tasks/ARC-1", { title: "Edited" }],
    expected: all(409, { colleague: 404, outsider: 404 }),
  },

  // --- people & dashboard -----------------------------------------------------
  {
    name: "dashboard",
    request: () => ["get", "/dashboard"],
    expected: all(200),
  },
  {
    name: "list users",
    request: () => ["get", "/users"],
    expected: all(403, { admin: 200, lead: 200, manager: 200 }),
  },
  {
    name: "change a user's role",
    request: (f) => [
      "patch",
      `/users/${f.ids.outsider}/role`,
      { role: "manager" },
    ],
    expected: all(403, { admin: 200, outsider: 403 }),
  },
  {
    name: "deactivate a user",
    request: (f) => [
      "patch",
      `/users/${f.ids.colleague}/status`,
      { isActive: false },
    ],
    expected: all(403, { admin: 200 }),
  },
];

describe("permission matrix", () => {
  for (const row of ROWS) {
    describe(row.name, () => {
      it.each(ACTORS)("%s", async (actor) => {
        const fixture = await setup();
        const [method, path, body] = row.request(fixture);
        const res = await fixture.as[actor](method, path, body);

        // on failure, show who/what/why rather than just two numbers
        expect(
          { status: res.status, message: res.body?.message },
          `${actor} ${method.toUpperCase()} ${path}`
        ).toMatchObject({ status: row.expected[actor] });

        if (res.status >= 400) {
          expect(res.body).toMatchObject({ success: false, errors: [] });
        }
      });
    });
  }
});

describe("permission side effects", () => {
  it("a forbidden write changes nothing", async () => {
    const { as } = await setup();
    await as.manager("patch", "/tasks/WEB-1", { title: "Hijacked" });
    await as.outsider("delete", "/tasks/WEB-1");
    await as.colleague("delete", "/tasks/WEB-1");
    const res = await as.member("get", "/tasks/WEB-1");
    expect(res.body.data.task.title).toBe("Fix login");
  });

  it("hidden projects look exactly like missing ones", async () => {
    const { as } = await setup();
    const hidden = await as.outsider("get", "/projects/WEB");
    const missing = await as.outsider("get", "/projects/NOPE");
    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual(missing.body);

    const hiddenTask = await as.outsider("get", "/tasks/WEB-1");
    const missingTask = await as.outsider("get", "/tasks/WEB-999");
    expect(hiddenTask.body).toEqual(missingTask.body);
  });

  it("task responses tell the UI exactly what the caller may do", async () => {
    const { as } = await setup();
    const permissions = async (actor: Actor) =>
      (await as[actor]("get", "/tasks/WEB-1")).body.data.task.permissions;

    expect(await permissions("member")).toEqual({
      canEdit: true,
      canDelete: true,
    });
    expect(await permissions("colleague")).toEqual({
      canEdit: true,
      canDelete: false,
    });
    expect(await permissions("manager")).toEqual({
      canEdit: false,
      canDelete: false,
    });
    expect(await permissions("lead")).toEqual({
      canEdit: true,
      canDelete: true,
    });
  });

  it("a role change applies on the very next request, without re-login", async () => {
    const { ids, as } = await setup();
    expect((await as.outsider("get", "/projects/WEB")).status).toBe(404);
    await UserModel.updateOne({ _id: ids.outsider }, { role: "manager" });
    // same (stale) token still says "member", but the server re-reads the role
    expect((await as.outsider("get", "/projects/WEB")).status).toBe(200);
  });
});
