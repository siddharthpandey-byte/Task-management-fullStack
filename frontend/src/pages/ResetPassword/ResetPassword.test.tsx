import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../api/api.helper";
import { authService } from "../../api/services/auth.service";
import { makeAuth, renderRoutes } from "../../test/auth.test-utils";
import ResetPasswordPage from ".";

vi.mock("../../api/services/auth.service", () => ({
  authService: { resetPassword: vi.fn() },
}));

function LoginStub() {
  const { state } = useLocation();
  return <p>login page: {(state as { notice?: string } | null)?.notice}</p>;
}

const routes = [
  { path: "/reset-password", element: <ResetPasswordPage /> },
  { path: "/login", element: <LoginStub /> },
];

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("ResetPasswordPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("explains a missing token instead of showing the form", () => {
    renderRoutes(routes, "/reset-password", makeAuth());
    expect(screen.getByText("Invalid reset link")).toBeInTheDocument();
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request a new link" })).toBeInTheDocument();
  });

  it("removes the token from the address bar but still uses it", async () => {
    vi.mocked(authService.resetPassword).mockResolvedValue("Password updated. Please sign in.");
    const auth = makeAuth();
    const router = renderRoutes(routes, "/reset-password?token=abc123", auth);

    await waitFor(() => expect(router.state.location.search).toBe(""));

    fill("New password", "BrandNew123!");
    fill("Confirm new password", "BrandNew123!");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    expect(
      await screen.findByText("login page: Password updated. Please sign in.")
    ).toBeInTheDocument();
    expect(authService.resetPassword).toHaveBeenCalledWith({
      token: "abc123",
      password: "BrandNew123!",
    });
    // every session was revoked server-side, so the local one is dropped too
    expect(auth.clearSession).toHaveBeenCalled();
  });

  it("requires matching passwords", async () => {
    renderRoutes(routes, "/reset-password?token=abc123", makeAuth());
    fill("New password", "BrandNew123!");
    fill("Confirm new password", "Different123!");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByText("Passwords don't match")).toBeInTheDocument();
    expect(authService.resetPassword).not.toHaveBeenCalled();
  });

  it("shows an expired or already-used link as an error", async () => {
    vi.mocked(authService.resetPassword).mockRejectedValue(
      new HttpError(400, "This reset link is invalid or has expired")
    );
    renderRoutes(routes, "/reset-password?token=used", makeAuth());
    fill("New password", "BrandNew123!");
    fill("Confirm new password", "BrandNew123!");
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This reset link is invalid or has expired"
    );
  });
});
