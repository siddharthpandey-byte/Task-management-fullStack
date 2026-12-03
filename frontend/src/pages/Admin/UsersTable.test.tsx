import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../api/api.helper";
import { userService } from "../../api/services/user.service";
import { makeAuth, makeUser, renderRoutes } from "../../test/auth.test-utils";
import type { User } from "../../types/auth.types";
import { UsersTable } from "./UsersTable";

vi.mock("../../api/services/user.service", () => ({
  userService: { list: vi.fn(), updateRole: vi.fn(), updateStatus: vi.fn() },
}));

const admin = makeUser({ id: "admin-1", name: "Root Admin", role: "admin" });
const grace = makeUser({ id: "u2", name: "Grace Hopper", email: "grace@example.com" });

const page = (users: User[]) => ({
  users,
  pagination: { page: 1, limit: 20, total: users.length, totalPages: 1 },
});

const routes = [{ path: "/admin", element: <UsersTable /> }];

describe("UsersTable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(userService.list).mockResolvedValue(page([admin, grace]));
  });

  it("lists people and never offers changes to your own account", async () => {
    renderRoutes(routes, "/admin", makeAuth({ user: admin }));

    const table = await screen.findByRole("table", { name: "Workspace people" });
    const self = within(table).getByText("Root Admin").closest("tr")!;
    expect(within(self).queryByRole("combobox")).toBeNull();
    expect(within(self).queryByRole("button")).toBeNull();
    expect(screen.getByLabelText("Role for Grace Hopper")).toHaveValue("member");
  });

  it("changes a role only after confirming", async () => {
    vi.mocked(userService.updateRole).mockResolvedValue({ ...grace, role: "manager" });
    renderRoutes(routes, "/admin", makeAuth({ user: admin }));

    fireEvent.change(await screen.findByLabelText("Role for Grace Hopper"), {
      target: { value: "manager" },
    });
    const dialog = await screen.findByRole("dialog", {
      name: "Change Grace Hopper's role to Manager?",
    });
    expect(userService.updateRole).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Change role" }));

    await waitFor(() => expect(userService.updateRole).toHaveBeenCalledWith("u2", "manager"));
    expect(await screen.findByText("Grace Hopper's role is now Manager.")).toBeInTheDocument();
    expect(screen.getByLabelText("Role for Grace Hopper")).toHaveValue("manager");
  });

  it("deactivates a person", async () => {
    vi.mocked(userService.updateStatus).mockResolvedValue({ ...grace, isActive: false });
    renderRoutes(routes, "/admin", makeAuth({ user: admin }));

    fireEvent.click(await screen.findByRole("button", { name: "Deactivate" }));
    const dialog = await screen.findByRole("dialog", { name: "Deactivate Grace Hopper?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    await waitFor(() => expect(userService.updateStatus).toHaveBeenCalledWith("u2", false));
    expect(await screen.findByRole("button", { name: "Reactivate" })).toBeInTheDocument();
  });

  it("explains why a project lead can't be demoted, and changes nothing", async () => {
    const lead = makeUser({ id: "u3", name: "Alan Turing", role: "manager" });
    vi.mocked(userService.list).mockResolvedValue(page([admin, lead]));
    vi.mocked(userService.updateRole).mockRejectedValue(
      new HttpError(
        409,
        "Alan Turing leads project WEB. Assign a new lead before making them a member."
      )
    );
    renderRoutes(routes, "/admin", makeAuth({ user: admin }));

    fireEvent.change(await screen.findByLabelText("Role for Alan Turing"), {
      target: { value: "member" },
    });
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Change role" }));

    // the dialog stays open with the server's reason
    expect(
      await within(dialog).findByText(/assign a new lead before making them a member/i)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Role for Alan Turing")).toHaveValue("manager");
  });

  it("filters by status and search", async () => {
    renderRoutes(routes, "/admin", makeAuth({ user: admin }));
    await screen.findByRole("table", { name: "Workspace people" });

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "inactive" } });
    await waitFor(() =>
      expect(userService.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ isActive: false, page: 1 }),
        expect.anything()
      )
    );

    fireEvent.change(screen.getByLabelText("Search people"), { target: { value: " grace " } });
    await waitFor(() =>
      expect(userService.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "grace" }),
        expect.anything()
      )
    );
  });
});
