import { afterEach, describe, expect, it } from "vitest";
import type { GameEvent } from "@shared/game-types";
import {
  getAnimationSpeed,
  motionTime,
  resolveAnimationSpeed,
  setAnimationSpeed,
  speedScaled,
} from "./animation-speed";
import {
  cardBlockerHighlight,
  cardFlip,
  cardHover,
  cardStagger,
  cardTravel,
  handCardHover,
  promptModalMotion,
} from "./motion";
import { flightDurationMs, flipSeconds } from "./game/card-motion";
import { buildEventTimeline } from "./game/event-timeline";

afterEach(() => setAnimationSpeed(1));

function draw(timestamp: number, playerIndex: 0 | 1): GameEvent {
  return {
    type: "CARD_DRAWN",
    playerIndex,
    timestamp,
    payload: { cardId: "X", cardInstanceId: `x${timestamp}` },
  } as GameEvent;
}

describe("animation speed (OPT-1126)", () => {
  it("defaults to Normal and accepts only the offered steps", () => {
    expect(getAnimationSpeed()).toBe(1);
    expect(resolveAnimationSpeed(1.5)).toBe(1.5);
    expect(resolveAnimationSpeed(3)).toBe(1);
    expect(resolveAnimationSpeed("2")).toBe(1);
  });

  it("scales durations, delays and staggers of the game tokens", () => {
    setAnimationSpeed(2);
    expect(cardFlip.duration).toBeCloseTo(0.13);
    expect(flipSeconds()).toBeCloseTo(0.13);
    expect(cardTravel.maxMs).toBe(210);
    expect(cardStagger.fanMs).toBe(22.5);
    expect(flightDurationMs(10_000)).toBe(210);
    expect(promptModalMotion.standard.transition.y.duration).toBeCloseTo(0.12);
    expect(motionTime(300)).toBe(150);
    // Distances and eases are untouched.
    expect(cardTravel.arcMaxPx).toBe(35);
    expect(cardTravel.ease).toEqual([0.2, 0.8, 0.2, 1]);
  });

  it("plays springs faster without changing their shape", () => {
    const base = { stiffness: 360, damping: 22 };
    setAnimationSpeed(2);
    expect(cardBlockerHighlight.transition.stiffness).toBe(base.stiffness * 4);
    expect(cardBlockerHighlight.transition.damping).toBe(base.damping * 2);
  });

  it("keeps hover feedback and reduced-motion fallbacks at 1×", () => {
    setAnimationSpeed(2);
    expect(promptModalMotion.reduced.transition.duration).toBe(0.15);
    expect(cardHover.transition.duration).toBe(0.15);
    expect(handCardHover.transition.duration).toBe(0.15);
  });

  it("scales the playback timeline so steps keep their order and overlap", () => {
    const events = [draw(1, 0), draw(2, 1)];
    const normal = buildEventTimeline(events);
    setAnimationSpeed(2);
    const fast = buildEventTimeline(events);
    expect(fast.durationMs).toBeCloseTo(normal.durationMs / 2, -1);
    expect(fast.offsets.get(2)).toBeCloseTo((normal.offsets.get(2) ?? 0) / 2, -1);
    setAnimationSpeed(0.75);
    const slow = buildEventTimeline(events);
    expect(slow.durationMs).toBeCloseTo(normal.durationMs / 0.75, -1);
  });

  it("copies keyframes and leaves non-time numbers alone", () => {
    const token = speedScaled({ scale: [1, 1.1], x: 4, delay: 0.2 });
    setAnimationSpeed(2);
    expect(token).toEqual({ scale: [1, 1.1], x: 4, delay: 0.1 });
  });
});
