import { describe, expect, it } from "vitest";
import type { GameEvent, UndoCardMove } from "@shared/game-types";
import type { ZonePositionRegistry } from "@/contexts/zone-position-context";
import { undoTransitions } from "./undo-transitions";

function undoEvent(moves: UndoCardMove[]): Extract<GameEvent, { type: "UNDO_APPLIED" }> {
  return {
    type: "UNDO_APPLIED",
    playerIndex: 0,
    timestamp: 5,
    payload: { stepLabel: "played Nami", via: "FREE", moves },
  };
}

const registry = {
  getCardZone: (id: string) => (id === "char-a" ? "p-char-3" : id === "leader" ? "p-leader" : null),
} as unknown as ZonePositionRegistry;

let n = 0;
const ids = () => `t-${++n}`;

describe("undoTransitions (OPT-1179)", () => {
  it("flies a played Character back to its owner's hand face-up", () => {
    const [flight] = undoTransitions(
      undoEvent([
        { owner: 0, fromInstanceId: "char-a", toInstanceId: "hand-a", from: "CHARACTER", to: "HAND", cardId: "OP01-016" },
      ]),
      0,
      registry,
      ids,
    );
    expect(flight).toMatchObject({
      cardId: "OP01-016",
      instanceId: "hand-a",
      fromZoneKey: "p-char-3",
      toZoneKey: "p-hand",
      sourceFaceDown: false,
      destinationFaceDown: false,
    });
    expect(flight.kind).toBeUndefined();
  });

  it("flies an opponent's hidden draw back to the deck face-down, on the top side", () => {
    const [flight] = undoTransitions(
      undoEvent([
        { owner: 1, fromInstanceId: "hidden", toInstanceId: "hidden", from: "HAND", to: "DECK" },
      ]),
      0,
      registry,
      ids,
    );
    expect(flight).toMatchObject({
      cardId: null,
      instanceId: null,
      fromZoneKey: "o-hand",
      toZoneKey: "o-deck",
      sourceFaceDown: true,
      destinationFaceDown: true,
    });
  });

  it("slides a given DON!! back off its card and staggers the moves", () => {
    const flights = undoTransitions(
      undoEvent([
        { owner: 0, fromInstanceId: "don-1", toInstanceId: "don-1", from: "DON_ATTACHED", to: "DON_COST_AREA", fromAttachedTo: "leader" },
        { owner: 0, fromInstanceId: "don-2", toInstanceId: "don-2", from: "DON_COST_AREA", to: "DON_DECK" },
      ]),
      0,
      registry,
      ids,
    );
    expect(flights[0]).toMatchObject({
      kind: "don-return",
      instanceId: "don-1",
      targetInstanceId: "leader",
      fromZoneKey: "p-leader",
      toZoneKey: "p-don",
    });
    expect(flights[1]).toMatchObject({ kind: "don-move", fromZoneKey: "p-don", toZoneKey: "p-don-deck" });
    expect(flights[1].delay).toBeGreaterThan(flights[0].delay ?? 0);
  });
});
