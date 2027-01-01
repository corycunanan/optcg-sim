import { describe, expect, it } from "vitest";
import { ATTACKER_MAX_TILT_DEG, nextAttackerTilt } from "./use-attacker-drag-pose";

describe("attacker drag lean (OPT-1173)", () => {
  it("eases a quarter of the way to .9deg per pixel of sideways motion", () => {
    expect(nextAttackerTilt(0, 4)).toBeCloseTo(0.9);
    expect(nextAttackerTilt(0.9, 4)).toBeCloseTo(0.9 + (3.6 - 0.9) * 0.25);
  });

  it("caps the lean at 9deg either way", () => {
    let tilt = 0;
    for (let i = 0; i < 60; i++) tilt = nextAttackerTilt(tilt, -100);
    expect(tilt).toBeCloseTo(-ATTACKER_MAX_TILT_DEG);
  });
});
