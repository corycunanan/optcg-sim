import { describe, expect, it } from "vitest";
import {
  AMBIENT_THEMES,
  FRONT_SHARE,
  gustAt,
  isAmbientSetting,
  particleCount,
  spawnParticle,
  stepParticle,
} from "./ambient-drift";

/** A fixed sequence, so spawns are predictable. */
function sequence(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe("ambient drift (OPT-1175)", () => {
  it("enters from an upwind edge, in proportion to the wind across it", () => {
    // depth, front, rot, spin, flip, flipV, color, sway, edge, position
    const spawn = (edge: number, heading?: number) =>
      spawnParticle(1000, 500, false, sequence(0.5, 0.9, 0, 0.5, 0, 0, 0, 0, edge, 0.5), { heading });
    expect(spawn(0.2)).toMatchObject({ x: -20, y: 250 });
    expect(spawn(0.8)).toMatchObject({ x: 500, y: -20 });
    expect(spawn(0.2, 180)).toMatchObject({ x: 1020, y: 250 });
    expect(spawn(0.8, 270)).toMatchObject({ x: 500, y: 520 });
  });

  it("turns and speeds the wind", () => {
    const make = () =>
      spawnParticle(1000, 500, true, sequence(0.5, 0.9, 0, 0.5, 0.5));
    const left = make();
    const from = { x: left.x, y: left.y };
    stepParticle(left, 0.05, 1, 1000, 500, 1, { heading: 215 });
    expect(left.x).toBeLessThan(from.x);
    expect(left.y).toBeLessThan(from.y);
    const slow = make();
    const fast = make();
    stepParticle(slow, 0.05, 1, 1000, 500, 1);
    stepParticle(fast, 0.05, 1, 1000, 500, 1, { speed: 2 });
    expect(fast.x - from.x).toBeCloseTo(2 * (slow.x - from.x));
  });

  it("puts a few particles in front, larger", () => {
    const front = spawnParticle(1000, 500, true, sequence(0.5, FRONT_SHARE / 2, 0.5));
    expect(front.front).toBe(true);
    expect(front.z).toBeGreaterThanOrEqual(1.25);
    const back = spawnParticle(1000, 500, true, sequence(1, 0.9));
    expect(back.front).toBe(false);
    expect(back.z).toBeCloseTo(0.95);
  });

  it("drifts down and to the right, and recycles past the edges", () => {
    const p = spawnParticle(1000, 500, false, sequence(0.5, 0.9, 0, 0.5, 0, 0, 0, 0, 0.2, 0.5));
    const { x, y } = p;
    expect(stepParticle(p, 0.05, 1, 1000, 500, 1)).toBe(true);
    expect(p.x).toBeGreaterThan(x);
    expect(p.y).toBeGreaterThan(y);
    p.x = 1031;
    expect(stepParticle(p, 0.01, 1, 1000, 500, 1)).toBe(false);
  });

  it("gusts between .45 and 1.55 of the base wind", () => {
    for (let t = 0; t < 200; t += 0.5) {
      expect(gustAt(t)).toBeGreaterThanOrEqual(0.45);
      expect(gustAt(t)).toBeLessThanOrEqual(1.55);
    }
  });

  it("keeps the mock's density, within half to one and a half of its count", () => {
    expect(particleCount("leaves", 1200, 675, 1)).toBe(AMBIENT_THEMES.leaves.count);
    expect(particleCount("petals", 600, 675, 1)).toBe(AMBIENT_THEMES.petals.count / 2);
    expect(particleCount("leaves", 4000, 4000, 1)).toBe(51);
  });

  it("recognizes stored settings", () => {
    expect(isAmbientSetting("petals")).toBe(true);
    expect(isAmbientSetting("snow")).toBe(false);
  });
});
