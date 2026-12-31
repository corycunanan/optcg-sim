// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NumberBadge } from "./badge";

afterEach(cleanup);

describe("NumberBadge", () => {
  it("shows a count on the black fill, never gold", () => {
    render(<NumberBadge value={3} label="filters" data-testid="badge" />);

    const badge = screen.getByTestId("badge");
    expect(badge.textContent).toBe("3 filters");
    expect(badge.className).toContain("bg-surface-nav");
    expect(badge.className).not.toMatch(/gold|bg-primary/);
  });

  it("is hidden at 0", () => {
    const { container } = render(<NumberBadge value={0} />);
    expect(container.firstChild).toBeNull();
  });
});
