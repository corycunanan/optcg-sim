import { describe, expect, it } from "vitest";
import type { CardDb, PlayerChoicePrompt, PromptOptions } from "@shared/game-types";
import {
  buildEffectRow,
  effectRowHelper,
  pileZoneOf,
  triggerOrderOf,
  type TriggerOrderView,
} from "./trigger-order";

const cardDb = {
  "OP01-001": { name: "Roronoa Zoro", effectText: "", effectSchema: null },
  "OP01-025": { name: "Roronoa Zoro", effectText: "", effectSchema: null },
  "OP01-030": { name: "In Two Years!!", effectText: "", effectSchema: null },
} as unknown as CardDb;

const LEADER = "p0-leader:leader_buff:0";
const ZORO_A = "p0-char-1:zoro_attack:0";
const ZORO_B = "p0-char-1:zoro_draw:0";
const TRASHED = "p0-trash-1:ko_draw:0";

const view: TriggerOrderView = {
  eventLabel: "Your opponent attacked",
  entries: [
    { choiceId: LEADER, cardId: "OP01-001", instanceId: "p0-leader", effectBlockId: "leader_buff", required: true, hasCost: false, zone: "LEADER" },
    { choiceId: ZORO_A, cardId: "OP01-025", instanceId: "p0-char-1", effectBlockId: "zoro_attack", required: false, hasCost: true, zone: "CHARACTER" },
    { choiceId: ZORO_B, cardId: "OP01-025", instanceId: "p0-char-1", effectBlockId: "zoro_draw", required: false, hasCost: false, zone: "CHARACTER" },
    { choiceId: TRASHED, cardId: "OP01-030", effectBlockId: "ko_draw", required: false, hasCost: false, zone: "TRASH" },
  ],
};

function prompt(
  choices: PlayerChoicePrompt["choices"],
  triggerOrder: TriggerOrderView | null = view
): PromptOptions {
  return {
    promptType: "PLAYER_CHOICE",
    effectDescription: "Choose which effect to activate first",
    choices,
    ...(triggerOrder ? { triggerOrder } : {}),
  } as PromptOptions;
}

const allChoices = [
  { id: LEADER, label: "Roronoa Zoro: Your Leader gains +1000 power." },
  { id: ZORO_A, label: "Roronoa Zoro: Rest 1 DON!!: K.O. up to 1 Character." },
  { id: ZORO_B, label: "Roronoa Zoro: Draw 1 card." },
  { id: TRASHED, label: "In Two Years!!: You may draw 1 card." },
];

describe("triggerOrderOf (OPT-1096)", () => {
  it("reads the worker's details only on a trigger-order prompt", () => {
    expect(triggerOrderOf(prompt(allChoices))).toBe(view);
    expect(triggerOrderOf(prompt(allChoices, null))).toBeNull();
    expect(
      triggerOrderOf({
        promptType: "PLAYER_CHOICE",
        effectDescription: "Choose a cost to pay",
        choices: [{ id: "0", label: "Rest this Leader" }],
        triggerOrder: view,
      } as PromptOptions)
    ).toBeNull();
    expect(triggerOrderOf(null)).toBeNull();
  });

  it("keeps the list dialog when a choice has no entry (a hidden source)", () => {
    expect(
      triggerOrderOf(
        prompt([...allChoices, { id: "p1-hand-3:x:0", label: "Hidden" }])
      )
    ).toBeNull();
    expect(
      triggerOrderOf(prompt([...allChoices, { id: "done", label: "Done" }]))
    ).toBe(view);
  });
});

describe("buildEffectRow (OPT-1096)", () => {
  it("makes one tile per source card, in the worker's order", () => {
    const row = buildEffectRow(prompt(allChoices) as PlayerChoicePrompt, view, cardDb);
    expect(row.eventLabel).toBe("Your opponent attacked");
    expect(row.tiles.map((tile) => tile.key)).toEqual([
      "p0-leader",
      "p0-char-1",
      "p0-trash-1",
    ]);
    const zoro = row.tiles[1]!;
    expect(zoro.pending.map((effect) => effect.choiceId)).toEqual([ZORO_A, ZORO_B]);
    expect(zoro.pending[0]!.text).toBe("Rest 1 DON!!: K.O. up to 1 Character.");
    expect(zoro.lines.map((line) => line.pending?.choiceId)).toEqual([ZORO_A, ZORO_B]);
  });

  it("tags required effects, counts them and holds Skip back until none is left", () => {
    const row = buildEffectRow(
      prompt([...allChoices, { id: "done", label: "Done" }]) as PlayerChoicePrompt,
      view,
      cardDb
    );
    expect(row.tiles[0]!.required).toBe(true);
    expect(row.tiles[1]!.required).toBe(false);
    expect(row.requiredLeft).toBe(1);
    expect(row.canSkip).toBe(false);
    expect(effectRowHelper(row)).toBe(
      "Activate the required effects first: 1 left"
    );

    const leaderDone = buildEffectRow(
      prompt([
        { ...allChoices[0]!, disabled: true },
        ...allChoices.slice(1),
        { id: "done", label: "Done" },
      ]) as PlayerChoicePrompt,
      view,
      cardDb
    );
    expect(leaderDone.tiles.map((tile) => tile.key)).toEqual([
      "p0-char-1",
      "p0-trash-1",
    ]);
    expect(leaderDone.requiredLeft).toBe(0);
    expect(leaderDone.canSkip).toBe(true);
    expect(effectRowHelper(leaderDone)).toBeUndefined();
  });

  it("offers no Skip when the worker sends no decline choice", () => {
    const row = buildEffectRow(
      prompt(allChoices.slice(1)) as PlayerChoicePrompt,
      view,
      cardDb
    );
    expect(row.requiredLeft).toBe(0);
    expect(row.canSkip).toBe(false);
  });

  it("badges a source that has left the field", () => {
    const row = buildEffectRow(prompt(allChoices) as PlayerChoicePrompt, view, cardDb);
    expect(row.tiles[0]!.zoneBadge).toBeUndefined();
    expect(row.tiles[1]!.zoneBadge).toBeUndefined();
    expect(row.tiles[2]!.zoneBadge).toBe("In trash");
    expect(row.tiles[2]!.instanceId).toBeUndefined();
  });

  it("drops entries whose choice the worker did not send", () => {
    const row = buildEffectRow(
      prompt(allChoices.slice(0, 1)) as PlayerChoicePrompt,
      view,
      cardDb
    );
    expect(row.tiles.map((tile) => tile.key)).toEqual(["p0-leader"]);
  });
});

describe("pileZoneOf", () => {
  it("maps off-field zones to their pile and field zones to none", () => {
    expect(pileZoneOf("TRASH")).toBe("trash");
    expect(pileZoneOf("LIFE")).toBe("life");
    expect(pileZoneOf("CHARACTER")).toBeNull();
  });
});
