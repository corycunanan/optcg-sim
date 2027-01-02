import { describe, expect, it } from "vitest";
import type { CardDb, GameEvent } from "@shared/game-types";
import { formatEvent } from "./event-log";

const cardDb = {
  "OP01-029": { name: "Radical Beam!!" },
  "OP01-030": { name: "In Two Years!! At the Sabaody Archipelago!!" },
} as unknown as CardDb;

describe("formatEvent public reveals", () => {
  it("records every public card name in the durable game log", () => {
    const gameEvent: GameEvent = {
      type: "CARDS_REVEALED",
      playerIndex: 1,
      timestamp: 1,
      payload: {
        cards: [
          { cardId: "OP01-029", instanceId: "a" },
          { cardId: "OP01-030", instanceId: "b" },
        ],
        visibility: "BOTH",
      },
    };

    expect(formatEvent(gameEvent, cardDb, 0)?.text).toBe(
      "Opponent revealed Radical Beam!!, In Two Years!! At the Sabaody Archipelago!!"
    );
  });

  it("keeps controller-only look details generic", () => {
    const gameEvent: GameEvent = {
      type: "CARDS_REVEALED",
      playerIndex: 0,
      timestamp: 2,
      payload: {
        cards: [{ cardId: "OP01-029", instanceId: "a" }],
        visibility: "CONTROLLER_ONLY",
        visibleTo: 0,
      },
    };

    expect(formatEvent(gameEvent, cardDb, 0)?.text).toBe(
      "You looked at 1 card"
    );
  });

  it("does not log a Trigger identity before activation is accepted", () => {
    const gameEvent: GameEvent = {
      type: "TRIGGER_ACTIVATED",
      playerIndex: 1,
      timestamp: 3,
      payload: { cardId: "OP01-029" },
    };

    expect(formatEvent(gameEvent, cardDb, 0)).toBeNull();
  });
});

describe("formatEvent damage direction (OPT-887)", () => {
  const battle = (attacker: 0 | 1): GameEvent => ({
    type: "DAMAGE_DEALT",
    playerIndex: attacker,
    timestamp: 1,
    payload: { amount: 1, attackerInstanceId: "a", attackerType: "LEADER", firstDamageOfAttack: true },
  });

  it("names the defender, not the attacker, for battle damage", () => {
    expect(formatEvent(battle(0), cardDb, 0)?.text).toBe("Opponent took damage");
    expect(formatEvent(battle(1), cardDb, 0)?.text).toBe("You took damage");
  });

  it("names the damaged player for effect damage, including self-inflicted", () => {
    const self: GameEvent = {
      type: "DAMAGE_DEALT",
      playerIndex: 0,
      timestamp: 1,
      payload: { amount: 1, damageSource: "EFFECT", damagedPlayerIndex: 0, sourceCardInstanceId: "s", firstDamageOfEffect: true },
    };
    expect(formatEvent(self, cardDb, 0)?.text).toBe("You took damage");
  });
});

describe("formatEvent auto-resolved prompts", () => {
  it("names the source card and what the engine decided", () => {
    const gameEvent: GameEvent = {
      type: "PROMPT_AUTO_RESOLVED",
      playerIndex: 0,
      timestamp: 1,
      payload: { detail: "Trashed the other 4 cards", cardId: "OP01-029" },
    };
    expect(formatEvent(gameEvent, cardDb, 0)?.text).toBe(
      "Auto-resolved Radical Beam!!: Trashed the other 4 cards"
    );
  });

  it("omits the source when none is known", () => {
    const gameEvent: GameEvent = {
      type: "PROMPT_AUTO_RESOLVED",
      playerIndex: 1,
      timestamp: 1,
      payload: { detail: "Chose 2, the only legal value" },
    };
    expect(formatEvent(gameEvent, cardDb, 0)?.text).toBe(
      "Auto-resolved Chose 2, the only legal value"
    );
  });
});

describe("formatEvent line parts (OPT-1087)", () => {
  const allTypes: GameEvent[] = [
    { type: "CARD_PLAYED", playerIndex: 0, timestamp: 1, payload: { cardId: "OP01-029", zone: "TRASH" } },
    { type: "CARD_DRAWN", playerIndex: 0, timestamp: 1, payload: {} },
    { type: "CARD_KO", playerIndex: 0, timestamp: 1, payload: { cardId: "OP01-029" } },
    { type: "ATTACK_DECLARED", playerIndex: 0, timestamp: 1, payload: { attackerInstanceId: "i1", targetInstanceId: "i2", attackerPower: 5000 } },
    { type: "BLOCK_DECLARED", playerIndex: 1, timestamp: 1, payload: { blockerInstanceId: "i2" } },
    { type: "COUNTER_USED", playerIndex: 1, timestamp: 1, payload: { cardId: "OP01-030", counterValue: 2000 } },
    { type: "TRIGGER_ACTIVATED", playerIndex: 1, timestamp: 1, payload: { cardId: "OP01-029", activated: true } },
    { type: "TURN_STARTED", playerIndex: 0, timestamp: 1, payload: {} },
    { type: "DECK_SHUFFLED", playerIndex: 0, timestamp: 1, payload: {} },
    { type: "POWER_MODIFIED", playerIndex: 0, timestamp: 1, payload: { targetInstanceId: "i1", amount: 1000 } },
  ] as unknown as GameEvent[];
  const lookup = (id: string) => ({ i1: "OP01-029", i2: "OP01-030" })[id];

  it("never puts an emoji in a line", () => {
    for (const event of allTypes) {
      const line = formatEvent(event, cardDb, 0, lookup);
      expect(line, event.type).not.toBeNull();
      expect(line!.text, event.type).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("names cards as card parts, including ones found by instance id", () => {
    const attack = formatEvent(allTypes[3], cardDb, 0, lookup)!;
    expect(attack.text).toBe("Radical Beam!! attacked In Two Years!! At the Sabaody Archipelago!!");
    expect(attack.parts.filter((p) => p.kind === "card").map((p) => p.kind === "card" && p.cardId)).toEqual([
      "OP01-029",
      "OP01-030",
    ]);
  });

  it("keeps keyword notation in text parts so it renders as a chip", () => {
    const block = formatEvent(allTypes[4], cardDb, 0, lookup)!;
    expect(block.parts[0]).toEqual({ kind: "text", text: "[Blocker] " });
  });

  it("marks Auto-resolved as a tag and keeps the action it names", () => {
    const line = formatEvent(
      {
        type: "PROMPT_AUTO_RESOLVED",
        playerIndex: 0,
        timestamp: 1,
        payload: { detail: "Block Step skipped: no Blocker" },
      } as GameEvent,
      cardDb,
      0,
    )!;
    expect(line.parts).toEqual([
      { kind: "tag", text: "Auto-resolved" },
      { kind: "text", text: "Block Step skipped: no Blocker" },
    ]);
  });
});

describe("formatEvent draw source", () => {
  const db = { "OP18-001": { name: "Karoo" } } as unknown as CardDb;
  const drawn = (playerIndex: 0 | 1, effectSourceCardId?: string): GameEvent => ({
    type: "CARD_DRAWN",
    playerIndex,
    timestamp: 1,
    payload: { cardId: "hidden", ...(effectSourceCardId ? { effectSourceCardId } : {}) },
  });

  it("names the card whose effect drew", () => {
    expect(formatEvent(drawn(0, "OP18-001"), db, 0)?.text).toBe("Karoo: you drew a card");
    expect(formatEvent(drawn(1, "OP18-001"), db, 0)?.text).toBe("Karoo: your opponent drew a card");
  });

  it("keeps the plain line for a Draw Phase draw", () => {
    expect(formatEvent(drawn(0), db, 0)?.text).toBe("You drew a card");
  });
});

describe("formatEvent undo lines (OPT-1179)", () => {
  const applied = (via: "FREE" | "ACCEPTED"): GameEvent => ({
    type: "UNDO_APPLIED",
    playerIndex: 0,
    timestamp: 10,
    payload: { stepLabel: "played Nami", via, moves: [] },
  });
  const declined: GameEvent = {
    type: "UNDO_DECLINED",
    playerIndex: 0,
    timestamp: 11,
    payload: { stepLabel: "attacked with Zoro" },
  };

  it("names who undid the step and who accepted", () => {
    expect(formatEvent(applied("FREE"), cardDb, 0)?.text).toBe("You undid: played Nami");
    expect(formatEvent(applied("FREE"), cardDb, 1)?.text).toBe("Opponent undid: played Nami");
    expect(formatEvent(applied("ACCEPTED"), cardDb, 0)?.text).toBe(
      "You undid: played Nami (Opponent accepted)",
    );
    expect(formatEvent(applied("ACCEPTED"), cardDb, 1)?.text).toBe(
      "Opponent undid: played Nami (You accepted)",
    );
  });

  it("credits the decline to the player who was asked", () => {
    expect(formatEvent(declined, cardDb, 0)?.text).toBe(
      "Opponent declined to undo: attacked with Zoro",
    );
    expect(formatEvent(declined, cardDb, 1)?.text).toBe(
      "You declined to undo: attacked with Zoro",
    );
    expect(formatEvent(declined, cardDb, null)?.text).toBe(
      "Player 2 declined to undo: attacked with Zoro",
    );
  });
});
