import { describe, expect, it } from "vitest";
import {
  GIVEN_DON_H,
  GIVEN_DON_MIN_HIT,
  GIVEN_DON_PEEK,
  GIVEN_DON_W,
  displayedGivenDon,
  givenDonGroupRotation,
  givenDonGroupShift,
  givenDonLayout,
  givenDonStep,
} from "./given-don-layout";

const don = (id: string) => ({ instanceId: id, state: "ACTIVE" as const, attachedTo: "host" });

describe("givenDonLayout (Prompt Spec §8)", () => {
  it("peeks each DON!! 14 board px past the card's right edge", () => {
    const { boxes, peek } = givenDonLayout(1);
    expect(boxes[0].left + boxes[0].width).toBe(40 + GIVEN_DON_PEEK);
    expect(boxes[0]).toMatchObject({ width: GIVEN_DON_W, height: GIVEN_DON_H });
    expect(peek).toMatchObject({ left: 40, width: GIVEN_DON_PEEK, top: -22, height: 44 });
  });

  it("stacks down the edge, 16 apart, centered on the card's midline", () => {
    const { boxes } = givenDonLayout(3);
    expect(boxes.map((b) => b.top)).toEqual([-38, -22, -6]);
  });

  it("tightens the step so a big stack never runs past the card", () => {
    expect(givenDonStep(10)).toBeCloseTo((112 - 44) / 9);
    const { boxes } = givenDonLayout(10);
    expect(boxes[0].top).toBeCloseTo(-56);
    expect(boxes[9].top + GIVEN_DON_H).toBeCloseTo(56);
  });

  it("gives each DON!! a click band of its visible slice, at least 42 wide", () => {
    const { hits } = givenDonLayout(3);
    expect(hits.map((h) => h.height)).toEqual([16, 16, 44]);
    for (const hit of hits) expect(hit.width).toBe(GIVEN_DON_MIN_HIT);
  });
});

describe("group rotation and shift", () => {
  it("turns with the card and mirrors on the opponent's side", () => {
    expect(givenDonGroupRotation({ rotated: false, mirrored: false })).toBe(0);
    expect(givenDonGroupRotation({ rotated: true, mirrored: false })).toBe(90);
    expect(givenDonGroupRotation({ rotated: false, mirrored: true })).toBe(180);
    expect(givenDonGroupRotation({ rotated: true, mirrored: true })).toBe(270);
  });

  it("moves the card 7 away from its DON!!, and not at all without any", () => {
    expect(givenDonGroupShift(2, 0)).toEqual({ x: -7, y: 0 });
    expect(givenDonGroupShift(2, 90)).toEqual({ x: 0, y: -7 });
    expect(givenDonGroupShift(2, 180)).toEqual({ x: 7, y: 0 });
    expect(givenDonGroupShift(2, 270)).toEqual({ x: 0, y: 7 });
    expect(givenDonGroupShift(0, 0)).toEqual({ x: 0, y: 0 });
  });
});

describe("displayedGivenDon", () => {
  const attached = [don("a"), don("b"), don("c")];

  it("leaves out DON!! staged to move away", () => {
    expect(displayedGivenDon("host", attached, 0, new Set(["b"])).map((d) => d.instanceId)).toEqual(["a", "c"]);
  });

  it("holds back DON!! still flying in", () => {
    expect(displayedGivenDon("host", attached, -2).map((d) => d.instanceId)).toEqual(["a"]);
  });

  it("keeps DON!! that are still on their way back to the cost area", () => {
    const shown = displayedGivenDon("host", attached, 1);
    expect(shown).toHaveLength(4);
    expect(shown[3].instanceId).toBe("host:held-don:0");
  });
});
