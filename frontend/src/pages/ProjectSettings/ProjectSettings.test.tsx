import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../api/api.helper";
import { projectService } from "../../api/services/project.service";
import { makeAuth, makeUser, renderRoutes } from "../../test/auth.test-utils";
import type { Person, ProjectDetail } from "../../types/project.types";
import ProjectSettingsPage from ".";

vi.mock("../../api/services/project.service", () => ({
  projectService: { get: vi.fn(), update: vi.fn(), archive: vi.fn(), restore: vi.fn() },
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

const makeProject = (overrides: Partial<ProjectDetail> = {}): ProjectDetail => ({
  id: "p1",
  name: "Website Revamp",
  key: "WEB",
  description: "Marketing site",
  lead,
  members: [lead, ada],
  status: "active",
  createdBy: "lead-1",
  archivedAt: null,
  archivedBy: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  ...overrides,
});

const routes = [{ path: "/projects/:key/settings", element: <ProjectSettingsPage /> }];

const AS = {
  admin: () => makeAuth({ user: makeUser({ id: "admin-1", role: "admin" }) }),
  lead: () => makeAuth({ user: makeUser({ id: "lead-1", role: "manager" }) }),
  otherManager: () => makeAuth({ user: makeUser({ id: "m2", role: "manager" }) }),
  member: () => makeAuth({ user: makeUser({ id: "u1", role: "member" }) }),
};

async function open(as: keyof typeof AS, project = makeProject()) {
  vi.mocked(projectService.get).mockResolvedValue(project);
  renderRoutes(routes, "/projects/web/settings", AS[as]());
  return screen.findByLabelText<HTMLInputElement>(/^Name/);
}

describe("ProjectSettingsPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["member", "otherManager"] as const)(
    "is read-only for a %s who doesn't lead the project",
    async (as) => {
      const name = await open(as);
      expect(name).toBeDisabled();
      expect(
        screen.getByText(/only the project lead or an admin can change them/i)
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /save changes/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /archive project/i })).not.toBeInTheDocument();
    }
  );

  it.each(["lead", "admin"] as const)(
    "lets the %s edit and saves only what changed",
    async (as) => {
      vi.mocked(projectService.update).mockResolvedValue(
        makeProject({ name: "Website 2.0", updatedAt: "2026-01-03T00:00:00.000Z" })
      );
      const name = await open(as);
      expect(name).toBeEnabled();

      const save = screen.getByRole("button", { name: /save changes/i });
      expect(save).toBeDisabled(); // nothing changed yet

      fireEvent.change(name, { target: { value: "Website 2.0" } });
      fireEvent.click(save);

      await waitFor(() =>
        expect(projectService.update).toHaveBeenCalledWith("WEB", { name: "Website 2.0" })
      );
      expect(await screen.findByText("Your changes were saved.")).toBeInTheDocument();
    }
  );

  it("puts server field errors on the matching field", async () => {
    vi.mocked(projectService.update).mockRejectedValue(
      new HttpError(400, "Name is too similar to another project", [
        { field: "name", message: "Name is too similar to another project" },
      ])
    );
    const name = await open("lead");
    fireEvent.change(name, { target: { value: "Website" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    const message = await screen.findByText("Name is too similar to another project");
    expect(message).toBeInTheDocument();
    expect(name).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a general error that isn't about one field", async () => {
    vi.mocked(projectService.update).mockRejectedValue(
      new HttpError(403, "Only the project lead or an admin can change this project")
    );
    const name = await open("lead");
    fireEvent.change(name, { target: { value: "Website X" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(
      await screen.findByText("Only the project lead or an admin can change this project")
    ).toBeInTheDocument();
  });

  it("archives after confirmation and becomes read-only", async () => {
    vi.mocked(projectService.archive).mockResolvedValue(
      makeProject({ status: "archived", updatedAt: "2026-01-03T00:00:00.000Z" })
    );
    await open("lead");

    fireEvent.click(screen.getByRole("button", { name: "Archive project" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Archive" }));

    expect(await screen.findByText("Project archived.")).toBeInTheDocument();
    expect(projectService.archive).toHaveBeenCalledWith("WEB");
    expect(screen.getByLabelText(/^Name/)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Restore project" })).toBeInTheDocument();
  });

  it("tells a non-lead to ask someone to restore an archived project", async () => {
    await open("member", makeProject({ status: "archived" }));
    expect(screen.getByText(/ask the project lead or an admin to restore it/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /restore project/i })).not.toBeInTheDocument();
  });

  it("shows a 404 for a project the caller can't see", async () => {
    vi.mocked(projectService.get).mockRejectedValue(new HttpError(404, "Project not found"));
    renderRoutes(routes, "/projects/SECRET/settings", AS.member());
    expect(await screen.findByText("Project not found")).toBeInTheDocument();
  });
});
