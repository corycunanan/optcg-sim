import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLAYMAT_COLOR,
  PLAYMAT_COLORS,
  PLAYMAT_COLOR_LABELS,
  isPlaymatColor,
} from "./playmat";

describe("playmat colours", () => {
  it("accepts only the presets", () => {
    for (const color of PLAYMAT_COLORS) expect(isPlaymatColor(color)).toBe(true);
    expect(isPlaymatColor("walnut")).toBe(false);
    expect(isPlaymatColor(null)).toBe(false);
    expect(isPlaymatColor(DEFAULT_PLAYMAT_COLOR)).toBe(true);
  });

  it("labels every preset", () => {
    for (const color of PLAYMAT_COLORS) {
      expect(PLAYMAT_COLOR_LABELS[color]).toBeTruthy();
    }
  });

  it("gives every preset a colour token, mat rule and swatch rule", () => {
    const css = readFileSync(
      join(process.cwd(), "src/app/globals.css"),
      "utf8",
    );
    for (const color of PLAYMAT_COLORS) {
      expect(css).toContain(`--gb-playmat-${color}:`);
      if (color === DEFAULT_PLAYMAT_COLOR) continue;
      expect(css).toContain(`.gb-playmat[data-playmat="${color}"]`);
      expect(css).toContain(`.gb-playmat-swatch[data-playmat="${color}"]`);
    }
  });
});
