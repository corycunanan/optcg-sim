// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CardDb, GameAction, PromptOptions } from "@shared/game-types";
import type { TriggerOrderView } from "@/lib/game/trigger-order";
import { useEffectRow } from "./use-effect-row";

const cardDb = {
  "OP01-001": { name: "Leader", effectText: "", effectSchema: null },
  "OP01-025": { name: "Zoro", effectText: "", effectSchema: null },
  "OP01-030": { name: "Event", effectText: "", effectSchema: null },
} as unknown as CardDb;

const LEADER = "p0-leader:leader_buff:0";
const ZORO = "p0-char-1:zoro_attack:0";
const TRASHED = "p0-trash-1:ko_draw:0";

const view: TriggerOrderView = {
  entries: [
    { choiceId: LEADER, cardId: "OP01-001", instanceId: "p0-leader", effectBlockId: "leader_buff", required: true, hasCost: false, zone: "LEADER" },
    { choiceId: ZORO, cardId: "OP01-025", instanceId: "p0-char-1", effectBlockId: "zoro_attack", required: false, hasCost: true, zone: "CHARACTER" },
    { choiceId: TRASHED, cardId: "OP01-030", effectBlockId: "ko_draw", required: false, hasCost: false, zone: "TRASH" },
  ],
};

function rowPrompt(done = false): PromptOptions {
  return {
    promptType: "PLAYER_CHOICE",
    effectDescription: "Choose which effect to activate first",
    choices: [
      { id: LEADER, label: "Leader: +1000 power." },
      { id: ZORO, label: "Zoro: Rest 1 DON!!: K.O." },
      { id: TRASHED, label: "Event: Draw 1 card." },
      ...(done ? [{ id: "done", label: "Done" }] : []),
    ],
    triggerOrder: view,
  } as PromptOptions;
}

const zoroFollowUp: PromptOptions = {
  promptType: "OPTIONAL_EFFECT",
  effectDescription: "Rest 1 DON!!: K.O.",
  sourceCard: { cardId: "OP01-025", instanceId: "p0-char-1" },
} as PromptOptions;

const leaderYouMay: PromptOptions = {
  promptType: "OPTIONAL_EFFECT",
  effectDescription: "You may add 1 Life card to your hand.",
  sourceCard: { cardId: "OP01-001", instanceId: "p0-leader" },
} as PromptOptions;

const trashedFollowUp: PromptOptions = {
  promptType: "OPTIONAL_EFFECT",
  effectDescription: "Draw 1 card.",
  sourceCard: { cardId: "OP01-030" },
} as PromptOptions;

const zoroCostPick: PromptOptions = {
  promptType: "SELECT_TARGET",
  effectDescription: "Rest 1 DON!!",
  sourceCard: { cardId: "OP01-025", instanceId: "p0-char-1" },
  validTargets: [],
  countMin: 1,
  countMax: 1,
} as unknown as PromptOptions;

const otherFollowUp: PromptOptions = {
  promptType: "OPTIONAL_EFFECT",
  effectDescription: "Draw 1 card.",
  sourceCard: { cardId: "OP09-001", instanceId: "p0-char-9" },
} as PromptOptions;

interface Props {
  prompt: PromptOptions | null;
  promptKey: string | null;
  blocked?: boolean;
}

function setup(initial: Props) {
  const onAction = vi.fn<(action: GameAction) => void>();
  const hook = renderHook(
    ({ prompt, promptKey, blocked = false }: Props) =>
      useEffectRow({ prompt, promptKey, blocked, cardDb, onAction }),
    { initialProps: initial }
  );
  return { ...hook, onAction };
}

describe("useEffectRow (OPT-1096)", () => {
  it("activates an effect with no cost on click", () => {
    const { result, onAction } = setup({ prompt: rowPrompt(), promptKey: "r1" });
    const leader = result.current.choice!.row.tiles[0]!.pending[0]!;
    act(() => result.current.choice!.chooseEffect(leader));
    expect(onAction).toHaveBeenCalledWith({ type: "PLAYER_CHOICE", choiceId: LEADER });
  });

  it("stages an effect with a cost until Confirm, and Reset clears it", () => {
    const { result, onAction } = setup({ prompt: rowPrompt(), promptKey: "r1" });
    const zoro = result.current.choice!.row.tiles[1]!.pending[0]!;
    act(() => result.current.choice!.chooseEffect(zoro));
    expect(onAction).not.toHaveBeenCalled();
    expect(result.current.choice!.selectedChoiceId).toBe(ZORO);
    act(() => result.current.choice!.clear());
    expect(result.current.choice!.selectedChoiceId).toBeNull();
    act(() => result.current.choice!.chooseEffect(zoro));
    act(() => result.current.choice!.confirm());
    expect(onAction).toHaveBeenCalledWith({ type: "PLAYER_CHOICE", choiceId: ZORO });
  });

  it("skips with the decline choice only when the worker offers it", () => {
    const { result, onAction, rerender } = setup({ prompt: rowPrompt(), promptKey: "r1" });
    act(() => result.current.choice!.skip());
    expect(onAction).not.toHaveBeenCalled();
    rerender({ prompt: rowPrompt(true), promptKey: "r2" });
    // The Leader's required effect still waits, so the worker would not send
    // "done"; with every effect optional it does.
    const optionalOnly = {
      ...rowPrompt(true),
      triggerOrder: {
        entries: view.entries.map((entry) => ({ ...entry, required: false })),
      },
    } as unknown as PromptOptions;
    rerender({ prompt: optionalOnly, promptKey: "r3" });
    act(() => result.current.choice!.skip());
    expect(onAction).toHaveBeenCalledWith({ type: "PLAYER_CHOICE", choiceId: "done" });
  });

  it("answers the follow-up ask for the picked card once and hides its modal", () => {
    const { result, onAction, rerender } = setup({ prompt: rowPrompt(), promptKey: "r1" });
    const zoro = result.current.choice!.row.tiles[1]!.pending[0]!;
    act(() => result.current.choice!.chooseEffect(zoro));
    act(() => result.current.choice!.confirm());
    onAction.mockClear();

    // While the pick resolves, the row is held without the picked effect.
    rerender({ prompt: null, promptKey: null, blocked: true });
    expect(result.current.choice?.held).toBe(true);
    expect(result.current.choice!.row.tiles.map((tile) => tile.key)).toEqual([
      "p0-leader",
      "p0-trash-1",
    ]);

    rerender({ prompt: zoroFollowUp, promptKey: "f1" });
    expect(result.current.suppressPrompt).toBe(true);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith({ type: "PLAYER_CHOICE", choiceId: "activate" });

    rerender({ prompt: zoroFollowUp, promptKey: "f1" });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("never answers a yes/no from a required effect picked from the row (OPT-1119)", () => {
    const { result, onAction, rerender } = setup({ prompt: rowPrompt(), promptKey: "r1" });
    const leader = result.current.choice!.row.tiles[0]!.pending[0]!;
    act(() => result.current.choice!.chooseEffect(leader));
    onAction.mockClear();

    rerender({ prompt: null, promptKey: null, blocked: true });
    expect(result.current.choice?.held).toBe(true);

    // "You may add 1 Life card to your hand" from inside the Leader's effect.
    rerender({ prompt: leaderYouMay, promptKey: "f1" });
    expect(result.current.suppressPrompt).toBe(false);
    rerender({ prompt: leaderYouMay, promptKey: "f1" });
    expect(onAction).not.toHaveBeenCalled();
  });

  it("answers only the repeat ask; a later yes/no from the same card is shown (OPT-1119)", () => {
    const { result, onAction, rerender } = setup({ prompt: rowPrompt(), promptKey: "r1" });
    const trashed = result.current.choice!.row.tiles[2]!.pending[0]!;
    act(() => result.current.choice!.chooseEffect(trashed));
    onAction.mockClear();

    rerender({ prompt: trashedFollowUp, promptKey: "f1" });
    expect(result.current.suppressPrompt).toBe(true);
    expect(onAction).toHaveBeenCalledTimes(1);

    // Still hidden until the worker moves on, with the row held.
    rerender({ prompt: trashedFollowUp, promptKey: "f1" });
    expect(result.current.suppressPrompt).toBe(true);
    rerender({ prompt: null, promptKey: null, blocked: true });
    expect(result.current.choice?.held).toBe(true);

    rerender({ prompt: trashedFollowUp, promptKey: "f2" });
    expect(result.current.suppressPrompt).toBe(false);
    rerender({ prompt: trashedFollowUp, promptKey: "f2" });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("leaves a yes/no after an optional effect's cost pick to the player (OPT-1119)", () => {
    const { result, onAction, rerender } = setup({ prompt: rowPrompt(), promptKey: "r1" });
    const zoro = result.current.choice!.row.tiles[1]!.pending[0]!;
    act(() => result.current.choice!.chooseEffect(zoro));
    act(() => result.current.choice!.confirm());
    onAction.mockClear();

    // OPT-1080: the effect opens on its cost pick, with no repeat ask.
    rerender({ prompt: zoroCostPick, promptKey: "c1" });
    expect(result.current.suppressPrompt).toBe(false);
    rerender({ prompt: zoroFollowUp, promptKey: "f1" });
    expect(result.current.suppressPrompt).toBe(false);
    expect(onAction).not.toHaveBeenCalled();
  });

  it("leaves an ask about another card to the player and drops the held row", () => {
    const { result, onAction, rerender } = setup({ prompt: rowPrompt(), promptKey: "r1" });
    const trashed = result.current.choice!.row.tiles[2]!.pending[0]!;
    act(() => result.current.choice!.chooseEffect(trashed));
    onAction.mockClear();

    rerender({ prompt: otherFollowUp, promptKey: "f1" });
    expect(result.current.suppressPrompt).toBe(false);
    expect(result.current.choice).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("shows nothing for a trigger-order prompt without the worker's details", () => {
    const { result } = setup({
      prompt: { ...rowPrompt(), triggerOrder: undefined } as unknown as PromptOptions,
      promptKey: "r1",
    });
    expect(result.current.choice).toBeNull();
    expect(result.current.suppressPrompt).toBe(false);
  });
});
