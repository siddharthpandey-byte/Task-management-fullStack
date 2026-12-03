import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useSearchParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useUrlSearch } from "./useUrlSearch";

// A search box + "Clear" button wired to ?q= exactly like the list pages do
function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const { input, setInput, clear } = useUrlSearch(q, (next) =>
    setParams(next ? { q: next } : {}, { replace: true })
  );
  return (
    <>
      <input aria-label="Search" value={input} onChange={(e) => setInput(e.target.value)} />
      <button
        onClick={() => {
          clear();
          setParams({}, { replace: true });
        }}
      >
        Clear
      </button>
      <output data-testid="url">{q}</output>
    </>
  );
}

function setup(initial = "/list") {
  const router = createMemoryRouter([{ path: "/list", element: <SearchPage /> }], {
    initialEntries: [initial],
  });
  render(<RouterProvider router={router} />);
  return {
    router,
    box: () => screen.getByLabelText<HTMLInputElement>("Search"),
    url: () => screen.getByTestId("url").textContent,
    type: (value: string) =>
      fireEvent.change(screen.getByLabelText("Search"), { target: { value } }),
    wait: (ms: number) => act(() => vi.advanceTimersByTime(ms)),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useUrlSearch", () => {
  it("starts from the URL", () => {
    const page = setup("/list?q=login");
    expect(page.box().value).toBe("login");
  });

  it("writes to the URL only after the debounce, trimmed", () => {
    const page = setup();
    page.type("  bug ");
    page.wait(200);
    expect(page.url()).toBe("");
    page.wait(100);
    expect(page.url()).toBe("bug");
    expect(page.box().value).toBe("  bug "); // what the user typed stays as typed
  });

  it("collapses fast typing into one URL write", () => {
    const page = setup();
    const writes: string[] = [];
    page.router.subscribe((state) => writes.push(state.location.search));
    page.type("b");
    page.wait(100);
    page.type("bu");
    page.wait(100);
    page.type("bug");
    page.wait(300);
    expect(writes).toEqual(["?q=bug"]);
  });

  // regression: the old effect compared a stale debounced value with the URL and
  // wrote the previous search back right after "Clear filters"
  it("clearing never brings the old search back", () => {
    const page = setup("/list?q=old");
    fireEvent.click(screen.getByText("Clear"));
    expect(page.box().value).toBe("");
    expect(page.url()).toBe("");
    page.wait(1000);
    expect(page.url()).toBe("");
    expect(page.box().value).toBe("");
  });

  it("clearing cancels a search that was still being typed", () => {
    const page = setup();
    page.type("half-typed");
    page.wait(100);
    fireEvent.click(screen.getByText("Clear"));
    page.wait(1000);
    expect(page.url()).toBe("");
    expect(page.box().value).toBe("");
  });

  it("a navigation during the debounce wins over the half-typed search", async () => {
    const page = setup("/list?q=first");
    await act(() => page.router.navigate("/list?q=second"));
    page.type("seconds");
    page.wait(100);
    await act(() => page.router.navigate(-1)); // Back, before the debounce fires
    expect(page.box().value).toBe("first");
    page.wait(1000);
    expect(page.url()).toBe("first");
    expect(page.box().value).toBe("first");
  });

  it("follows the URL on back/forward navigation", async () => {
    const page = setup("/list?q=first");
    await act(() => page.router.navigate("/list?q=second"));
    expect(page.box().value).toBe("second");
    await act(() => page.router.navigate(-1));
    expect(page.box().value).toBe("first");
    await act(() => page.router.navigate(1));
    expect(page.box().value).toBe("second");
  });
});
