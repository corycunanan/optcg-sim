import { describe, expect, it } from "vitest";
import type { PlayerState } from "@shared/game-types";
import {
  INITIAL_DON_MOVE,
  buildDonMoveModel,
  donMoveAction,
  donMoveCopy,
  movableDon,
  toggleDonMove,
  type RedistributeDonPrompt,
} from "./don-move";

const don = (id: string, attachedTo: string) => ({ instanceId: id, state: "ACTIVE", attachedTo });

const me = {
  leader: { instanceId: "leader", attachedDon: [don("l1", "leader"), don("l2", "leader")] },
  characters: [
    { instanceId: "zoro", attachedDon: [don("z1", "zoro")] },
    { instanceId: "nami", attachedDon: [] },
    null,
    null,
    null,
  ],
  donCostArea: [],
} as unknown as PlayerState;

const prompt: RedistributeDonPrompt = {
  promptType: "REDISTRIBUTE_DON",
  validSourceCardIds: ["leader", "zoro"],
  validTargetCardIds: ["zoro", "nami"],
  maxTransfers: 2,
  effectDescription: "Move up to 2 given DON!!",
};

describe("moving given DON!!", () => {
  it("offers every DON!! under a valid source", () => {
    expect([...movableDon(prompt, me).entries()]).toEqual([
      ["l1", "leader"],
      ["l2", "leader"],
      ["z1", "zoro"],
    ]);
  });

  it("stages up to N DON!! in step 1, then caps the rest", () => {
    let state = toggleDonMove(prompt, me, INITIAL_DON_MOVE, "l1");
    state = toggleDonMove(prompt, me, state, "z1");
    const model = buildDonMoveModel(prompt, me, state);
    expect(state.donIds).toEqual(["l1", "z1"]);
    expect(model.canConfirm).toBe(true);
    expect(model.byId.get("l2")?.disabledReason).toBe("Selection limit reached");
    // A third click is refused; clicking a staged one unstages it.
    expect(toggleDonMove(prompt, me, state, "l2")).toBe(state);
    expect(toggleDonMove(prompt, me, state, "l1").donIds).toEqual(["z1"]);
  });

  it("picks one recipient in step 2 with a preview under it", () => {
    const state = { step: "pick-character" as const, donIds: ["l1", "z1"], targetId: null };
    const picked = toggleDonMove(prompt, me, state, "nami");
    const model = buildDonMoveModel(prompt, me, picked);
    expect(picked.targetId).toBe("nami");
    expect(model.canConfirm).toBe(true);
    expect(model.previewByCard.get("nami")).toBe(2);
    // Zoro previews only the DON!! that actually move to it.
    const toZoro = buildDonMoveModel(prompt, me, { ...state, targetId: "zoro" });
    expect(toZoro.previewByCard.get("zoro")).toBe(1);
  });

  it("refuses a recipient that already holds every staged DON!!", () => {
    const state = { step: "pick-character" as const, donIds: ["z1"], targetId: null };
    const model = buildDonMoveModel(prompt, me, state);
    expect(model.byId.get("zoro")?.disabledReason).toBe("These DON!! are already under this card");
    expect(toggleDonMove(prompt, me, state, "zoro")).toBe(state);
  });

  it("sends one transfer per DON!! that moves", () => {
    const action = donMoveAction(prompt, me, {
      step: "pick-character",
      donIds: ["l1", "z1"],
      targetId: "zoro",
    });
    expect(action).toEqual({
      type: "REDISTRIBUTE_DON",
      transfers: [{ fromCardInstanceId: "leader", donInstanceId: "l1", toCardInstanceId: "zoro" }],
    });
    expect(donMoveAction(prompt, me, { ...INITIAL_DON_MOVE, donIds: ["l1"] })).toBeNull();
  });

  it("uses the spec copy for each step", () => {
    expect(donMoveCopy(prompt, "pick-don", "x")).toEqual({
      headline: "Move up to 2 given DON!!",
      helper: "Select up to 2 from your given DON!! cards",
    });
    expect(donMoveCopy(prompt, "pick-character", "Select 1 from your Characters").helper).toBe(
      "Select 1 from your Characters",
    );
  });
});
