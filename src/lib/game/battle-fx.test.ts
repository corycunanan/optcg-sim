import { describe, expect, it } from "vitest";
import type { GameEvent } from "@shared/game-types";
import {
  CHEVRON_COUNT,
  boxArrow,
  burstLines,
  chevronPose,
  curvePoint,
  fxScale,
  isStrikeAnchor,
  lungeKeyframes,
  lungeProgress,
  pointerArrow,
  slashBox,
  strikeCombatants,
  type ArrowCurve,
} from "./battle-fx";

const attacker = { x: 100, y: 400, w: 63, h: 88 };
const target = { x: 100, y: 100, w: 63, h: 88 };

const event = (value: Omit<GameEvent, "timestamp">): GameEvent =>
  ({ ...value, timestamp: 1 }) as GameEvent;

describe("arrow geometry (OPT-1172)", () => {
  it("bows the arrow between vertically aligned cards instead of drawing a straight line", () => {
    const [sx, , cx, , ex] = boxArrow(attacker, target);
    // Aligned boxes share a center x; `straights: false` still bends the curve.
    expect(sx).toBeCloseTo(ex, 0);
    expect(Math.abs(cx - sx)).toBeGreaterThan(5);
  });

  it("stops short of the target box by the end padding", () => {
    const [, sy, , , , ey] = boxArrow(attacker, target);
    expect(sy).toBeLessThan(attacker.y + 1);
    expect(ey).toBeGreaterThan(target.y + target.h);
  });

  it("aims from the card's top edge to just under the pointer", () => {
    const [sx, sy, , , ex, ey] = pointerArrow(attacker, 400, 200);
    expect(sx).toBeCloseTo(attacker.x + attacker.w / 2, 0);
    expect(sy).toBeCloseTo(attacker.y, 0);
    expect(ex).toBeCloseTo(400, 0);
    expect(ey).toBeCloseTo(200 + attacker.h * 0.2, 0);
  });

  it("grows and fades chevrons along the curve as in the mock", () => {
    const curve: ArrowCurve = [0, 0, 50, 0, 100, 0];
    const first = chevronPose(curve, 0, 0);
    const middle = chevronPose(curve, 6, 0.5);
    const last = chevronPose(curve, CHEVRON_COUNT - 1, 0.99);
    expect(first.opacity).toBe(0);
    expect(first.scale).toBeCloseTo(0.7);
    expect(middle.opacity).toBe(1);
    expect(middle.angle).toBeCloseTo(0);
    expect(last.scale).toBeGreaterThan(1.25);
    expect(last.opacity).toBeLessThan(0.5);
  });

  it("scales pixel sizes by the card's on-screen width against the mock's", () => {
    expect(fxScale({ x: 0, y: 0, w: 63, h: 88 })).toBeCloseTo(0.5);
    // A rested card's portrait width is its height on screen.
    expect(fxScale({ x: 0, y: 0, w: 88, h: 63 })).toBeCloseTo(0.5);
  });
});

describe("strike (OPT-1174)", () => {
  it("lunges 78% of the way at 70% of the time, then comes home", () => {
    expect(lungeProgress(0)).toBe(0);
    expect(lungeProgress(0.7)).toBeCloseTo(0.78);
    expect(lungeProgress(1)).toBeCloseTo(0);
  });

  it("writes the lunge as translate keyframes in board pixels", () => {
    const curve: ArrowCurve = [0, 100, 0, 50, 0, 0];
    const frames = lungeKeyframes(curve, 0.5);
    expect(frames).toHaveLength(11);
    expect(frames[0]).toEqual({ translate: "0px 0px", offset: 0 });
    const [, y] = curvePoint(curve, lungeProgress(0.7));
    expect(frames[7].translate).toBe(`0px ${(y - 100) / 0.5}px`);
    expect(frames[10].translate).toBe("0px 0px");
  });

  it("sizes the slash at 2.4 by 1.5 cards around the defender", () => {
    const box = slashBox({ x: 100, y: 100, w: 50, h: 70 });
    expect(box).toEqual({ x: 65, y: 82.5, w: 120, h: 105 });
  });

  it("radiates 12 burst lines with cycling tones", () => {
    const lines = burstLines(200, 1, 10);
    expect(lines).toHaveLength(12);
    expect(lines[0]).toMatchObject({ angle: 10, r0: 50, len0: 22, len1: 6, width0: 7, tone: 0 });
    expect(lines[0].r1).toBeCloseTo(220);
    expect(lines.map((line) => line.tone).slice(0, 4)).toEqual([0, 1, 2, 0]);
  });

  it("strikes on a battle K.O., a Combat Victory or an attack's first damage", () => {
    expect(isStrikeAnchor(event({ type: "CARD_KO", playerIndex: 1, payload: { cardId: "X", cardInstanceId: "d", cause: "BATTLE", preKO_donCount: 0 } }))).toBe(true);
    expect(isStrikeAnchor(event({ type: "CARD_KO", playerIndex: 1, payload: { cardId: "X", cardInstanceId: "d", cause: "EFFECT", preKO_donCount: 0 } }))).toBe(false);
    expect(isStrikeAnchor(event({ type: "COMBAT_VICTORY", playerIndex: 0, payload: { cardInstanceId: "a", targetInstanceId: "d" } }))).toBe(true);
    expect(isStrikeAnchor(event({ type: "DAMAGE_DEALT", playerIndex: 0, payload: { amount: 1, attackerInstanceId: "a", firstDamageOfAttack: true } }))).toBe(true);
    // A [Double Attack]'s second point and effect damage do not strike.
    expect(isStrikeAnchor(event({ type: "DAMAGE_DEALT", playerIndex: 0, payload: { amount: 1, attackerInstanceId: "a", firstDamageOfAttack: false } }))).toBe(false);
    expect(isStrikeAnchor(event({ type: "DAMAGE_DEALT", playerIndex: 0, payload: { amount: 1, damageSource: "EFFECT", sourceCardInstanceId: "s" } }))).toBe(false);
  });

  it("names the combatants an anchor carries", () => {
    expect(strikeCombatants(event({ type: "COMBAT_VICTORY", playerIndex: 0, payload: { cardInstanceId: "a", targetInstanceId: "d" } }))).toEqual({ attackerInstanceId: "a", targetInstanceId: "d" });
    expect(strikeCombatants(event({ type: "DAMAGE_DEALT", playerIndex: 0, payload: { amount: 1, attackerInstanceId: "a" } }))).toEqual({ attackerInstanceId: "a", targetInstanceId: null });
  });
});
