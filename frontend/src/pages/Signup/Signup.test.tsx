import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HttpError } from "../../api/api.helper";
import { GuestRoute } from "../../routes/guards/GuestRoute";
import { makeAuth, makeUser, renderRoutes } from "../../test/auth.test-utils";
import SignupPage from ".";

const routes = [
  { element: <GuestRoute />, children: [{ path: "/signup", element: <SignupPage /> }] },
  { path: "/dashboard", element: <p>dashboard page</p> },
];

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillValid() {
  fill("Full name", "Ada Lovelace");
  fill("Work email", "ada@example.com");
  fill("Password", "Sup3rSecret!");
  fill("Confirm password", "Sup3rSecret!");
}

describe("SignupPage", () => {
  it("validates every field before calling the API", async () => {
    const auth = makeAuth();
    renderRoutes(routes, "/signup", auth);

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Full name")).toHaveAttribute("aria-invalid", "true")
    );
    expect(screen.getByLabelText("Work email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(auth.signup).not.toHaveBeenCalled();
  });

  it("requires the passwords to match", async () => {
    const auth = makeAuth();
    renderRoutes(routes, "/signup", auth);
    fillValid();
    fill("Confirm password", "Sup3rSecret?");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Passwords don't match")).toBeInTheDocument();
    expect(auth.signup).not.toHaveBeenCalled();
  });

  it("never sends confirmPassword to the API", async () => {
    const auth = makeAuth({ signup: vi.fn().mockResolvedValue(makeUser()) });
    renderRoutes(routes, "/signup", auth);
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(auth.signup).toHaveBeenCalledWith({
        name: "Ada Lovelace",
        email: "ada@example.com",
        password: "Sup3rSecret!",
      })
    );
  });

  it("puts a server field error (e.g. email taken) on the field", async () => {
    const auth = makeAuth({
      signup: vi
        .fn()
        .mockRejectedValue(
          new HttpError(409, "An account with this email already exists", [
            { field: "email", message: "An account with this email already exists" },
          ])
        ),
    });
    renderRoutes(routes, "/signup", auth);
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText("An account with this email already exists")
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Work email")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a general error for rate limiting", async () => {
    const auth = makeAuth({
      signup: vi
        .fn()
        .mockRejectedValue(
          new HttpError(429, "Too many attempts. Please try again in a few minutes.")
        ),
    });
    renderRoutes(routes, "/signup", auth);
    fillValid();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/too many attempts/i);
  });

  it("sends a signed-in user away from the signup page", async () => {
    renderRoutes(routes, "/signup", makeAuth({ user: makeUser() }));
    expect(await screen.findByText("dashboard page")).toBeInTheDocument();
  });
});
