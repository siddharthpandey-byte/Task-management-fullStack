import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../api/api.helper";
import { projectService } from "../../api/services/project.service";
import { makeAuth, makeUser, renderRoutes } from "../../test/auth.test-utils";
import type { Person, ProjectDetail } from "../../types/project.types";
import type { ProjectReport } from "../../types/report.types";
import ProjectReportPage from ".";

vi.mock("../../api/services/project.service", () => ({
  projectService: { get: vi.fn(), report: vi.fn() },
}));

const lead: Person = {
  id: "lead-1",
  name: "Grace Hopper",
  email: "grace@example.com",
  role: "manager",
  isActive: true,
};

const project: ProjectDetail = {
  id: "p1",
  name: "Website Revamp",
  key: "WEB",
  description: "",
  lead,
  members: [lead],
  status: "active",
  createdBy: "lead-1",
  archivedAt: null,
  archivedBy: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const REPORT: ProjectReport = {
  project: { key: "WEB", name: "Website Revamp", status: "active" },
  totals: { total: 4, open: 3, done: 1, overdue: 0, progress: 25 },
  statusCounts: [
    { status: "todo", count: 2 },
    { status: "in_progress", count: 1 },
    { status: "in_review", count: 0 },
    { status: "done", count: 1 },
  ],
  priorityCounts: [
    { priority: "highest", count: 0 },
    { priority: "high", count: 1 },
    { priority: "medium", count: 2 },
    { priority: "low", count: 0 },
    { priority: "lowest", count: 0 },
  ],
  overdue: { tasks: [], total: 0 },
  trend: Array.from({ length: 14 }, (_, i) => ({
    date: `2026-01-${String(i + 1).padStart(2, "0")}`,
    created: 0,
    completed: 0,
  })),
  assignees: [
    { id: "lead-1", name: "Grace Hopper", isActive: true, open: 2, done: 1 },
    { id: null, name: "Unassigned", isActive: true, open: 1, done: 0 },
  ],
};

const routes = [{ path: "/projects/:key/reports", element: <ProjectReportPage /> }];
const auth = () => makeAuth({ user: makeUser({ id: "lead-1", role: "manager" }) });

describe("ProjectReportPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(projectService.get).mockResolvedValue(project);
  });

  it("shows totals, charts scoped to the project and workload", async () => {
    vi.mocked(projectService.report).mockResolvedValue(REPORT);
    renderRoutes(routes, "/projects/WEB/reports", auth());

    const totals = await screen.findByRole("region", { name: "Project totals" });
    expect(within(totals).getByText("25%")).toBeInTheDocument();

    const status = screen.getByRole("table", { name: "Tasks by status" });
    expect(within(status).getByRole("link", { name: "To Do" })).toHaveAttribute(
      "href",
      "/projects/WEB/tasks?status=todo"
    );

    const workload = screen.getByRole("table", { name: "Open and done tasks per assignee" });
    const unassigned = within(workload).getByRole("row", { name: /Unassigned/ });
    expect(
      within(unassigned)
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["1", "0"]);
    expect(screen.getByText("Nothing is overdue. Nice work.")).toBeInTheDocument();
  });

  it("reports load errors", async () => {
    vi.mocked(projectService.report).mockRejectedValue(new HttpError(500, "Boom"));
    renderRoutes(routes, "/projects/WEB/reports", auth());
    expect(await screen.findByText(/Boom/)).toBeInTheDocument();
  });
});
