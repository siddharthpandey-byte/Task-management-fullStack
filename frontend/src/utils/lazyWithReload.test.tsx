import { render, screen } from "@testing-library/react";
import { Component, Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isChunkLoadError, lazyWithReload } from "./lazyWithReload";

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? <p role="alert">{this.state.error.message}</p> : this.props.children;
  }
}

function renderLazy(load: () => Promise<{ default: () => ReactNode }>) {
  const Page = lazyWithReload(load);
  render(
    <Boundary>
      <Suspense fallback={<p>Loading…</p>}>
        <Page />
      </Suspense>
    </Boundary>
  );
}

const chunkError = () =>
  new TypeError("Failed to fetch dynamically imported module: https://x/assets/Dashboard-old.js");

describe("isChunkLoadError", () => {
  it.each([
    "Failed to fetch dynamically imported module: /assets/a.js", // Chrome
    "error loading dynamically imported module: /assets/a.js", // Firefox
    "Importing a module script failed.", // Safari
    "Unable to preload CSS for /assets/a.css", // Vite
  ])("recognises %s", (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true);
  });

  it("ignores ordinary errors", () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkLoadError("Failed to fetch dynamically imported module")).toBe(false);
  });
});

describe("lazyWithReload", () => {
  const reload = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal("location", { ...window.location, reload });
    // React logs errors caught by the boundary; keep the output clean
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    reload.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the page when the chunk loads", async () => {
    renderLazy(() => Promise.resolve({ default: () => <h1>Dashboard</h1> }));
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads once when the chunk is gone, keeping the loading state up", async () => {
    renderLazy(() => Promise.reject(chunkError()));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the error instead of looping when it just reloaded", async () => {
    sessionStorage.setItem("chunk-reload-at", String(Date.now()));
    renderLazy(() => Promise.reject(chunkError()));
    expect(await screen.findByRole("alert")).toHaveTextContent("dynamically imported module");
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads again once the cooldown has passed", async () => {
    sessionStorage.setItem("chunk-reload-at", String(Date.now() - 60_000));
    renderLazy(() => Promise.reject(chunkError()));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it("does not reload for errors that aren't chunk failures", async () => {
    renderLazy(() => Promise.reject(new Error("module blew up")));
    expect(await screen.findByRole("alert")).toHaveTextContent("module blew up");
    expect(reload).not.toHaveBeenCalled();
  });
});
