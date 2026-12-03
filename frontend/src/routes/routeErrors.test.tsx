import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../context/auth.context";
import { makeAuth, makeUser } from "../test/auth.test-utils";
import { appRoutes } from ".";

// Pages are swapped for tiny stand-ins: the dashboard always crashes while
// rendering, the projects page works. Everything else is the real route tree.
vi.mock("../pages/Dashboard", () => ({
  default: function CrashingDashboard(): never {
    throw new Error("dashboard exploded");
  },
}));
vi.mock("../pages/Projects", () => ({
  default: () => <h1>Projects page</h1>,
}));

function renderApp(path: string) {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  render(
    <AuthContext value={makeAuth({ user: makeUser({ role: "member" }) })}>
      <RouterProvider router={router} />
    </AuthContext>
  );
  return router;
}

describe("page crash handling", () => {
  // React and the router log caught render errors; keep the test output clean
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("shows the error inside the app shell, keeping navigation usable", async () => {
    renderApp("/dashboard");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong");
    // the inline variant offers a page reload and a way out, not "Reload app"
    expect(screen.getByRole("link", { name: "Reload page" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Reload app" })).not.toBeInTheDocument();

    // the sidebar survived: navigating elsewhere recovers without a reload
    const projectsLink = screen
      .getAllByRole("link", { name: /projects/i })
      .find((link) => link.getAttribute("href") === "/projects")!;
    fireEvent.click(projectsLink);
    expect(await screen.findByRole("heading", { name: "Projects page" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("still renders working pages normally", async () => {
    renderApp("/projects");
    expect(await screen.findByRole("heading", { name: "Projects page" })).toBeInTheDocument();
  });
});
