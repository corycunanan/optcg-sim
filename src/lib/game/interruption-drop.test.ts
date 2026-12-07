import { describe, expect, it } from "vitest";
import type { CardDb, CardInstance, PlayerState } from "@shared/game-types";
import { interruptDrop } from "./interruption-drop";

const cardDb = {
  "OP01-025": { id: "OP01-025", name: "Roronoa Zoro", type: "Character" },
  "OP01-010": { id: "OP01-010", name: "Komachiyo", type: "Character" },
  "ST01-006": { id: "ST01-006", name: "Tony Tony.Chopper", type: "Character" },
} as unknown as CardDb;

function card(instanceId: string, cardId: string, zone: CardInstance["zone"]): CardInstance {
  return { instanceId, cardId, zone } as CardInstance;
}

function player(characters: (CardInstance | null)[]): PlayerState {
  return {
    hand: [card("hand-zoro", "OP01-025", "HAND")],
    characters,
  } as unknown as PlayerState;
}

const full = [
  card("c1", "OP01-010", "CHARACTER"),
  card("c2", "ST01-006", "CHARACTER"),
  card("c3", "OP01-010", "CHARACTER"),
  card("c4", "OP01-010", "CHARACTER"),
  card("c5", "OP01-010", "CHARACTER"),
];

describe("interruptDrop: full Character area (Prompt Spec §6.7)", () => {
  it("holds a Character dropped on one of five Characters and names that one card", () => {
    const action = { type: "PLAY_CARD", cardInstanceId: "hand-zoro", position: 1 } as const;
    expect(interruptDrop(action, player(full), cardDb)).toEqual({
      action,
      cardInstanceId: "hand-zoro",
      targetInstanceId: "c2",
      eyebrow: "Game rule · Character area full",
      question: "Trash Tony Tony.Chopper to play Roronoa Zoro?",
    });
  });

  it("sends a play into an open slot straight through", () => {
    const action = { type: "PLAY_CARD", cardInstanceId: "hand-zoro", position: 4 } as const;
    expect(interruptDrop(action, player([...full.slice(0, 4), null]), cardDb)).toBeNull();
  });

  it("leaves other actions alone", () => {
    expect(
      interruptDrop({ type: "PLAY_CARD", cardInstanceId: "hand-zoro" }, player(full), cardDb),
    ).toBeNull();
    expect(
      interruptDrop({ type: "ATTACH_DON", targetInstanceId: "c1", count: 1 }, player(full), cardDb),
    ).toBeNull();
    expect(interruptDrop({ type: "PASS" }, null, cardDb)).toBeNull();
  });
});
