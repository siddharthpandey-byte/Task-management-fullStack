import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Skeleton } from ".";

describe("Skeleton", () => {
  it("is decorative and hidden from assistive tech", () => {
    render(<Skeleton />);
    expect(screen.getByTestId("skeleton")).toHaveAttribute("aria-hidden", "true");
  });

  it("applies numeric sizes as pixels and keeps string sizes", () => {
    render(<Skeleton width={120} height="2rem" shape="circle" />);
    const el = screen.getByTestId("skeleton");
    expect(el.style.width).toBe("120px");
    expect(el.style.height).toBe("2rem");
    expect(el.className).toContain("circle");
  });
});
