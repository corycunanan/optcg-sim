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

describe("interruptDrop: Counter on a card that is not being attacked (Prompt Spec §7.3)", () => {
  const db = {
    ...cardDb,
    "EV-BUFF": {
      id: "EV-BUFF",
      name: "Guard Point",
      type: "Event",
      effectText:
        "[Counter] Up to 1 of your Leader or Character cards gains +3000 power during this battle.",
    },
    "EV-KO": {
      id: "EV-KO",
      name: "Gum-Gum Pistol",
      type: "Event",
      effectText: "[Counter] K.O. up to 1 of your opponent's Characters with a cost of 2 or less.",
    },
  } as unknown as CardDb;
  const battle = {
    battleId: "b1",
    attackerInstanceId: "opp",
    targetInstanceId: "leader",
    attackerPower: 6000,
    defenderPower: 5000,
    counterPowerAdded: 0,
    blockerActivated: false,
  };
  const me = {
    leader: card("leader", "OP01-010", "LEADER"),
    characters: [card("c2", "ST01-006", "CHARACTER"), null, null, null, null],
    hand: [
      { ...card("h-char", "OP01-025", "HAND"), effectiveCounter: 2000 },
      card("h-buff", "EV-BUFF", "HAND"),
      card("h-ko", "EV-KO", "HAND"),
    ],
  } as unknown as PlayerState;

  it("asks before giving a Character Counter to another card", () => {
    const action = {
      type: "USE_COUNTER",
      cardInstanceId: "h-char",
      counterTargetInstanceId: "c2",
    } as const;
    expect(interruptDrop(action, me, db, battle)).toEqual({
      action,
      cardInstanceId: "h-char",
      targetInstanceId: "c2",
      eyebrow: "Battle · Counter Step",
      question: "Give +2000 to Tony Tony.Chopper? Tony Tony.Chopper is not being attacked.",
    });
  });

  it("reads a targeted Counter Event's power from its text", () => {
    const pending = interruptDrop(
      { type: "USE_COUNTER_EVENT", cardInstanceId: "h-buff", counterTargetInstanceId: "c2" },
      me,
      db,
      battle,
    );
    expect(pending?.question).toBe(
      "Give +3000 to Tony Tony.Chopper? Tony Tony.Chopper is not being attacked.",
    );
  });

  it("sends a Counter on the attacked card, and an untargeted Event, straight through", () => {
    expect(
      interruptDrop(
        { type: "USE_COUNTER", cardInstanceId: "h-char", counterTargetInstanceId: "leader" },
        me,
        db,
        battle,
      ),
    ).toBeNull();
    expect(
      interruptDrop(
        { type: "USE_COUNTER_EVENT", cardInstanceId: "h-ko", counterTargetInstanceId: "c2" },
        me,
        db,
        battle,
      ),
    ).toBeNull();
    expect(
      interruptDrop(
        { type: "USE_COUNTER", cardInstanceId: "h-char", counterTargetInstanceId: "c2" },
        me,
        db,
        null,
      ),
    ).toBeNull();
  });
});
