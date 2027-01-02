// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Playmat } from "./playmat";

afterEach(cleanup);

describe("Playmat", () => {
  it("is a decorative mat carrying its colour preset", () => {
    render(<Playmat color="oxblood" />);
    const mat = screen.getByTestId("playmat");
    expect(mat.getAttribute("data-playmat")).toBe("oxblood");
    expect(mat.getAttribute("aria-hidden")).toBe("true");
    expect(mat.classList.contains("gb-playmat")).toBe(true);
  });
});
