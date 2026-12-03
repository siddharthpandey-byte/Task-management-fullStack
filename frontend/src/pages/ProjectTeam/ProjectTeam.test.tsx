import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../api/api.helper";
import { projectService } from "../../api/services/project.service";
import { makeAuth, makeUser, renderRoutes } from "../../test/auth.test-utils";
import type {
  Person,
  ProjectDetail,
  ProjectMember,
  ProjectMembers,
} from "../../types/project.types";
import ProjectTeamPage from ".";

vi.mock("../../api/services/project.service", () => ({
  projectService: {
    get: vi.fn(),
    members: vi.fn(),
    addMembers: vi.fn(),
    removeMember: vi.fn(),
  },
}));
vi.mock("../../api/services/user.service", () => ({
  userService: { searchActive: vi.fn().mockResolvedValue([]) },
}));

const person = (id: string, name: string, role: Person["role"] = "member"): Person => ({
  id,
  name,
  email: `${id}@example.com`,
  role,
  isActive: true,
});
const lead = person("lead-1", "Grace Hopper", "manager");
const ada = person("u1", "Ada Lovelace");

const project: ProjectDetail = {
  id: "p1",
  name: "Website Revamp",
  key: "WEB",
  description: "",
  lead,
  members: [lead, ada],
  status: "active",
  createdBy: "lead-1",
  archivedAt: null,
  archivedBy: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const member = (p: Person, overrides: Partial<ProjectMember> = {}): ProjectMember => ({
  ...p,
  isLead: p.id === lead.id,
  openTasks: 0,
  ...overrides,
});
const TEAM: ProjectMembers = {
  members: [member(lead), member(ada, { openTasks: 3 })],
  total: 2,
  limit: 100,
};

const routes = [{ path: "/projects/:key/team", element: <ProjectTeamPage /> }];
const asUser = (user: Parameters<typeof makeUser>[0]) => makeAuth({ user: makeUser(user) });

describe("ProjectTeamPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(projectService.get).mockResolvedValue(project);
    vi.mocked(projectService.members).mockResolvedValue(TEAM);
  });

  it("shows the team read-only to members", async () => {
    renderRoutes(routes, "/projects/WEB/team", asUser({ id: "u1", role: "member" }));

    const table = await screen.findByRole("table", { name: "People on Website Revamp" });
    const rows = within(table).getAllByRole("row");
    // header + lead first + member
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText("Grace Hopper")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Lead")).toBeInTheDocument();
    expect(within(rows[2]).getByText("(you)")).toBeInTheDocument();
    expect(within(rows[2]).getByText("3")).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Add people" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Only the project lead or an admin/)).toBeInTheDocument();
  });

  it("lets the lead remove a member after confirming", async () => {
    vi.mocked(projectService.removeMember).mockResolvedValue({
      members: [member(lead)],
      total: 1,
      limit: 100,
    });
    renderRoutes(routes, "/projects/WEB/team", asUser({ id: "lead-1", role: "manager" }));

    expect(await screen.findByRole("button", { name: "Add people" })).toBeEnabled();
    // the lead can't be removed, so only Ada has an actions menu
    expect(screen.queryByRole("button", { name: "Actions for Grace Hopper" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Actions for Ada Lovelace" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove from project" }));

    const dialog = await screen.findByRole("dialog", { name: "Remove Ada Lovelace?" });
    expect(within(dialog).getByText(/3 open tasks will become unassigned/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    await waitFor(() => expect(projectService.removeMember).toHaveBeenCalledWith("WEB", "u1"));
    expect(await screen.findByText("Ada Lovelace was removed from the team.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the dialog open with the error when removal fails", async () => {
    vi.mocked(projectService.removeMember).mockRejectedValue(
      new HttpError(409, "The team changed. Refresh and try again.")
    );
    renderRoutes(routes, "/projects/WEB/team", asUser({ id: "admin-1", role: "admin" }));

    fireEvent.click(await screen.findByRole("button", { name: "Actions for Ada Lovelace" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove from project" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Ada Lovelace?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(await within(dialog).findByText(/The team changed/)).toBeInTheDocument();
  });

  it("hides management on archived projects", async () => {
    vi.mocked(projectService.get).mockResolvedValue({ ...project, status: "archived" });
    renderRoutes(routes, "/projects/WEB/team", asUser({ id: "admin-1", role: "admin" }));

    await screen.findByRole("table", { name: "People on Website Revamp" });
    expect(screen.queryByRole("button", { name: "Add people" })).not.toBeInTheDocument();
  });

  it("validates the add-people form before calling the API", async () => {
    renderRoutes(routes, "/projects/WEB/team", asUser({ id: "lead-1", role: "manager" }));

    fireEvent.click(await screen.findByRole("button", { name: "Add people" }));
    const dialog = await screen.findByRole("dialog", { name: "Add people" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));

    expect(await within(dialog).findByText("Choose at least one person")).toBeInTheDocument();
    expect(projectService.addMembers).not.toHaveBeenCalled();
  });
});
