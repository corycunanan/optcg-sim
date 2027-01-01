// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TurnVignette } from "./turn-vignette";

afterEach(cleanup);

const lit = (side: "you" | "opponent" | null) => {
  render(<TurnVignette side={side} />);
  return Array.from(screen.getByTestId("turn-vignette").children, (layer) =>
    layer.classList.contains("opacity-100"),
  );
};

describe("TurnVignette", () => {
  // Layers in order: the opponent's half, then the viewer's.
  it("lights only the half whose turn it is", () => {
    expect(lit("you")).toEqual([false, true]);
    cleanup();
    expect(lit("opponent")).toEqual([true, false]);
  });

  it("is dark outside a turn", () => {
    expect(lit(null)).toEqual([false, false]);
  });
});
