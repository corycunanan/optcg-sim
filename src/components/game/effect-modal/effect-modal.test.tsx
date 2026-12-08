// @vitest-environment jsdom
import React, {
  type ButtonHTMLAttributes,
  type PropsWithChildren,
} from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { CardDb, GameAction } from "@shared/game-types";

vi.mock("../use-card-tooltip", () => ({
  CardTooltip: ({ children }: PropsWithChildren) => <>{children}</>,
}));

vi.mock("../game-button", () => ({
  GameButton: ({
    children,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...props}>{children}</button>
  ),
}));

import { EffectModal } from "./effect-modal";
import { BoardEffectModal, effectModalActions } from "./board-effect-modal";

const cardDb = {
  "OP01-016": {
    id: "OP01-016",
    name: "Nami",
    type: "Character",
    imageUrl: null,
  },
} as unknown as CardDb;

const render = (element: React.ReactElement) => {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  return renderer;
};

const text = (renderer: ReactTestRenderer) => JSON.stringify(renderer.toJSON());

describe("EffectModal", () => {
  const base = {
    cardDb,
    source: { cardId: "OP01-016" },
    origin: { label: "Character effect", opponent: false, cost: false },
    headline: "Activate this effect?",
    effectText: "[On Play] You may draw 1 card.",
    actions: [
      {
        word: "Skip" as const,
        primary: false,
        disabled: false,
        onSelect: vi.fn(),
      },
      {
        word: "Activate" as const,
        primary: true,
        disabled: false,
        onSelect: vi.fn(),
      },
    ],
    hidden: false,
    onToggleHidden: vi.fn(),
  };

  it("shows the source, eyebrow and headline at rest with the effect text closed", () => {
    const renderer = render(<EffectModal {...base} />);
    const root = renderer.root.findByProps({ "data-testid": "effect-modal" });
    expect(root.props["data-expanded"]).toBe("false");
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-source" })
    ).toHaveLength(1);
    const json = text(renderer);
    expect(json).toContain("Nami");
    expect(json).toContain("OP01-016");
    expect(json).toContain("Character effect");
    expect(json).toContain("Activate this effect?");
    const effect = renderer.root.findByProps({
      "data-testid": "effect-modal-effect-text",
    });
    expect(effect.props.className).toContain("hidden");
  });

  it("opens the effect text on hover and on focus", () => {
    const renderer = render(<EffectModal {...base} />);
    const root = () =>
      renderer.root.findByProps({ "data-testid": "effect-modal" });
    act(() => root().props.onPointerEnter());
    expect(root().props["data-expanded"]).toBe("true");
    act(() => root().props.onPointerLeave());
    expect(root().props["data-expanded"]).toBe("false");
    // Focus from a click (no focus ring) leaves it compact (OPT-1118).
    const mouseTarget = { id: "button", matches: () => false };
    act(() => root().props.onFocus({ target: mouseTarget }));
    expect(root().props["data-expanded"]).toBe("false");
    const keyboardTarget = { id: "button", matches: () => true };
    act(() => root().props.onFocus({ target: keyboardTarget }));
    expect(root().props["data-expanded"]).toBe("true");
    act(() =>
      root().props.onBlur({
        currentTarget: { contains: () => false },
        relatedTarget: null,
      })
    );
    expect(root().props["data-expanded"]).toBe("false");
  });

  it("renders the actions left to right with the primary last", () => {
    const renderer = render(<EffectModal {...base} />);
    const buttons = renderer.root
      .findByProps({ "data-testid": "effect-modal-actions" })
      .findAllByType("button")
      .filter((b) => b.props["data-action"]);
    expect(buttons.map((b) => b.props["data-action"])).toEqual([
      "skip",
      "activate",
    ]);
    expect(buttons[0].props.style.height).toBe(73);
  });

  it("marks an opponent's card and a cost step", () => {
    const renderer = render(
      <EffectModal
        {...base}
        origin={{
          label: "Opponent's Leader effect",
          opponent: true,
          cost: true,
        }}
      />
    );
    const json = text(renderer);
    expect(json).toContain("Opponent's Leader effect");
    expect(json).toContain(" · Cost");
  });

  it("drops the source preview when there is no source card", () => {
    const renderer = render(<EffectModal {...base} source={null} />);
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-source" })
    ).toHaveLength(0);
  });
});

describe("Look at board and Reset (OPT-1089)", () => {
  const base = {
    cardDb,
    source: { cardId: "OP01-016" },
    origin: { label: "Character effect", opponent: false, cost: false },
    headline: "Select up to 1 Character",
    effectText: "[On Play] K.O. up to 1 Character.",
    helper: "Select up to 1 from your opponent's Characters",
    actions: [
      {
        word: "Confirm" as const,
        primary: true,
        disabled: false,
        onSelect: vi.fn(),
      },
    ],
  };
  const side = (renderer: ReactTestRenderer, id: string) =>
    renderer.root.findAll(
      (node) => node.type === "button" && node.props["data-action"] === id
    );

  it("shows Look at board on every modal and toggles it", () => {
    const onToggleHidden = vi.fn();
    const renderer = render(
      <EffectModal {...base} hidden={false} onToggleHidden={onToggleHidden} />
    );
    const [look] = side(renderer, "look-at-board");
    expect(look.props["aria-pressed"]).toBe(false);
    expect(text(renderer)).toContain("Look at board");
    act(() => look.props.onClick());
    expect(onToggleHidden).toHaveBeenCalledTimes(1);
    expect(side(renderer, "reset")).toHaveLength(0);
  });

  it("shrinks to the headline when hidden and offers Show prompt", () => {
    const renderer = render(
      <EffectModal
        {...base}
        hidden
        onToggleHidden={vi.fn()}
        reset={{ onReset: vi.fn() }}
      />
    );
    const json = text(renderer);
    expect(json).toContain("Select up to 1 Character");
    expect(json).toContain("Show prompt");
    expect(json).not.toContain("Select up to 1 from your opponent");
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-source" })
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-actions" })
    ).toHaveLength(0);
    expect(side(renderer, "reset")).toHaveLength(0);
    const frame = renderer.root.findByProps({
      "data-testid": "effect-modal-frame",
    });
    expect(frame.props.style.width).toBe("max-content");
    const modal = renderer.root.findByProps({ "data-testid": "effect-modal" });
    act(() => modal.props.onPointerEnter());
    expect(modal.props["data-expanded"]).toBe("false");
  });

  it("puts Reset under Look at board on staging prompts", () => {
    const onReset = vi.fn();
    const renderer = render(
      <EffectModal
        {...base}
        hidden={false}
        onToggleHidden={vi.fn()}
        reset={{ onReset, disabled: false }}
      />
    );
    const actions = renderer.root
      .findByProps({ "data-testid": "effect-modal-side" })
      .findAllByType("button")
      .map((button) => button.props["data-action"]);
    expect(actions).toEqual(["look-at-board", "reset"]);
    act(() => side(renderer, "reset")[0].props.onClick());
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe("BoardEffectModal for OPTIONAL_EFFECT", () => {
  const prompt = {
    promptType: "OPTIONAL_EFFECT" as const,
    effectDescription: "[On Play] You may draw 1 card.",
    sourceCard: { cardId: "OP01-016", instanceId: "i-nami" },
  };

  it("activates with PLAYER_CHOICE and skips with PASS", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const renderer = render(
      <BoardEffectModal
        prompt={prompt}
        cardDb={cardDb}
        myIndex={0}
        me={null}
        opp={null}
        onAction={onAction}
        hidden={false}
        onToggleHidden={vi.fn()}
      />
    );
    const button = (id: string) =>
      renderer.root.findAll(
        (node) => node.type === "button" && node.props["data-action"] === id
      )[0];
    act(() => button("activate").props.onClick());
    act(() => button("skip").props.onClick());
    expect(onAction.mock.calls.map(([action]) => action)).toEqual([
      { type: "PLAYER_CHOICE", choiceId: "activate" },
      { type: "PASS" },
    ]);
  });

  it("uses Activate and Skip, never Cancel or Confirm", () => {
    const labels = effectModalActions(prompt, vi.fn()).map((a) => a.word);
    expect(labels).toEqual(["Skip", "Activate"]);
  });
});

describe("Enter confirms (OPT-1090)", () => {
  const base = {
    cardDb,
    source: null,
    origin: { label: "Battle", opponent: false, cost: false },
    headline: "Select 1 Character",
    hidden: false,
    onToggleHidden: vi.fn(),
  };

  const press = () => {
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      cancelable: true,
    });
    document.dispatchEvent(event);
    return event;
  };

  it("fires Confirm when it is enabled", () => {
    const onConfirm = vi.fn();
    const renderer = render(
      <EffectModal
        {...base}
        actions={[
          {
            word: "Confirm",
            primary: true,
            disabled: false,
            onSelect: onConfirm,
          },
        ]}
      />
    );
    const event = press();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    act(() => renderer.unmount());
    press();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("does nothing while Confirm is disabled or the modal is hidden", () => {
    const onConfirm = vi.fn();
    const renderer = render(
      <EffectModal
        {...base}
        actions={[
          {
            word: "Confirm",
            primary: true,
            disabled: true,
            onSelect: onConfirm,
          },
        ]}
      />
    );
    press();
    act(() =>
      renderer.update(
        <EffectModal
          {...base}
          hidden
          actions={[
            {
              word: "Confirm",
              primary: true,
              disabled: false,
              onSelect: onConfirm,
            },
          ]}
        />
      )
    );
    press();
    expect(onConfirm).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });
});

describe("BoardEffectModal for an on-board pick (OPT-1091)", () => {
  const prompt = {
    promptType: "SELECT_TARGET" as const,
    effectDescription: "[On Play] K.O. up to 1 of your opponent's Characters.",
    cards: [],
    validTargets: ["opp-char"],
    countMin: 0,
    countMax: 1,
    ctaLabel: "Confirm",
  };
  const pick = (selectedCount: number) => ({
    selectedCount,
    canConfirm: true,
    confirm: vi.fn(),
    skip: vi.fn(),
    clear: vi.fn(),
  });

  it("holds Skip and Confirm, enabling Confirm once a card is staged", () => {
    const empty = effectModalActions(prompt, vi.fn(), pick(0));
    expect(empty.map((a) => [a.word, a.disabled])).toEqual([
      ["Skip", false],
      ["Confirm", true],
    ]);
    const staged = pick(1);
    const actions = effectModalActions(prompt, vi.fn(), staged);
    expect(actions[1].disabled).toBe(false);
    actions[1].onSelect();
    actions[0].onSelect();
    expect(staged.confirm).toHaveBeenCalledTimes(1);
    expect(staged.skip).toHaveBeenCalledTimes(1);
  });

  it("shows Confirm only on a mandatory exact pick", () => {
    expect(
      effectModalActions({ ...prompt, countMin: 1 }, vi.fn(), pick(0)).map(
        (a) => a.word
      )
    ).toEqual(["Confirm"]);
  });

  it("shows Skip on an exact pick that opened an optional effect (OPT-1080)", () => {
    const staged = pick(0);
    const actions = effectModalActions(
      { ...prompt, countMin: 1, skipDeclinesEffect: true },
      vi.fn(),
      staged
    );
    expect(actions.map((a) => a.word)).toEqual(["Skip", "Confirm"]);
    actions[0].onSelect();
    expect(staged.skip).toHaveBeenCalledTimes(1);
  });

  it("shows Skip on a cost choice that opened an optional effect (OPT-1080)", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const actions = effectModalActions(
      {
        promptType: "PLAYER_CHOICE",
        effectDescription: "Rest any number of your DON!! cards",
        choices: [
          { id: "1", label: "1" },
          { id: "2", label: "2" },
        ],
        skipDeclinesEffect: true,
      },
      onAction
    );
    expect(actions.map((a) => a.word)).toEqual(["Skip"]);
    actions[0].onSelect();
    expect(onAction).toHaveBeenCalledWith({
      type: "PLAYER_CHOICE",
      choiceId: "skip",
    });
  });

  it("offers Reset, disabled until something is staged", () => {
    const staged = pick(1);
    const renderer = render(
      <BoardEffectModal
        prompt={prompt}
        cardDb={cardDb}
        myIndex={0}
        me={null}
        opp={null}
        onAction={vi.fn()}
        hidden={false}
        onToggleHidden={vi.fn()}
        pick={staged}
      />
    );
    const reset = renderer.root.findAll(
      (node) => node.type === "button" && node.props["data-action"] === "reset"
    )[0];
    expect(reset.props.disabled).toBe(false);
    act(() => reset.props.onClick());
    expect(staged.clear).toHaveBeenCalledTimes(1);
  });
});

describe("EffectModal running total (OPT-1113)", () => {
  const props = (met: boolean) => ({
    cardDb,
    origin: { label: "Character effect", opponent: false, cost: false },
    headline: "Select Characters",
    helper: "Select up to 2 from your opponent's Characters",
    helperTotal: { text: "Total power: 3,000/4,000", met },
    actions: [],
    hidden: false,
    onToggleHidden: vi.fn(),
  });

  it("shows the total after the helper line and marks it while unmet", () => {
    const unmet = render(<EffectModal {...props(false)} />);
    const node = unmet.root.findByProps({ "data-testid": "effect-modal-total" });
    expect(node.props["data-met"]).toBe("false");
    expect(node.props.className).toContain("text-gb-accent-amber");
    expect(text(unmet)).toContain("not yet met");

    const met = render(<EffectModal {...props(true)} />);
    const metNode = met.root.findByProps({ "data-testid": "effect-modal-total" });
    expect(metNode.props["data-met"]).toBe("true");
    expect(text(met)).not.toContain("not yet met");
  });

  it("adds nothing when the pick has no total limit", () => {
    const plain = render(
      <EffectModal {...props(true)} helperTotal={undefined} />
    );
    expect(
      plain.root.findAllByProps({ "data-testid": "effect-modal-total" })
    ).toHaveLength(0);
    expect(text(plain)).not.toMatch(/chosen/);
  });
});

describe("DON!! pick in the modal (Prompt Spec §8, OPT-1045)", () => {
  const prompt = {
    promptType: "PLAYER_CHOICE" as const,
    effectDescription: "Choose which DON!! to return",
    choices: [{ id: "don-return-ids:[\"d1\"]", label: "Return 1" }],
  };
  const donPick = (overrides: Partial<Parameters<typeof effectModalActions>[3] & object> = {}) => ({
    selectedCount: 0,
    canConfirm: false,
    confirm: vi.fn(),
    skip: vi.fn(),
    clear: vi.fn(),
    headline: "Return 1 DON!! to your DON!! deck",
    helper: "Select 1 from your DON!! cards",
    countMin: 1,
    countMax: 1,
    skippable: false,
    ...overrides,
  });

  it("shows Confirm only for a mandatory return, enabled once the pick is legal", () => {
    const empty = effectModalActions(prompt, vi.fn(), null, donPick());
    expect(empty.map((a) => [a.word, a.disabled])).toEqual([["Confirm", true]]);
    const staged = donPick({ selectedCount: 1, canConfirm: true });
    const actions = effectModalActions(prompt, vi.fn(), null, staged);
    expect(actions[0].disabled).toBe(false);
    actions[0].onSelect();
    expect(staged.confirm).toHaveBeenCalled();
  });

  it("adds Skip when the prompt accepts it", () => {
    const actions = effectModalActions(prompt, vi.fn(), null, donPick({ skippable: true }));
    expect(actions.map((a) => a.word)).toEqual(["Skip", "Confirm"]);
  });
});

describe("moving given DON!! in the modal (Prompt Spec §8, OPT-1106)", () => {
  const prompt = {
    promptType: "REDISTRIBUTE_DON" as const,
    effectDescription: "Move up to 2 given DON!!",
    validSourceCardIds: ["leader"],
    validTargetCardIds: ["zoro"],
    maxTransfers: 2,
  };
  const donMove = (overrides: Partial<Parameters<typeof effectModalActions>[4] & object> = {}) => ({
    step: "pick-don" as const,
    selectedCount: 0,
    canConfirm: false,
    confirm: vi.fn(),
    skip: vi.fn(),
    clear: vi.fn(),
    back: vi.fn(),
    ...overrides,
  });

  it("offers Skip and Confirm while DON!! are staged", () => {
    const actions = effectModalActions(prompt, vi.fn(), null, null, donMove());
    expect(actions.map((a) => [a.word, a.disabled])).toEqual([
      ["Skip", false],
      ["Confirm", true],
    ]);
  });

  it("offers Back and Confirm while the recipient is picked", () => {
    const move = donMove({ step: "pick-character", selectedCount: 1, canConfirm: true });
    const actions = effectModalActions(prompt, vi.fn(), null, null, move);
    expect(actions.map((a) => [a.word, a.disabled])).toEqual([
      ["Back", false],
      ["Confirm", false],
    ]);
    actions[0].onSelect();
    expect(move.back).toHaveBeenCalled();
    actions[1].onSelect();
    expect(move.confirm).toHaveBeenCalled();
  });
});

describe("BoardEffectModal for button choices and Life Triggers (OPT-777)", () => {
  const props = {
    cardDb,
    myIndex: 0 as const,
    me: null,
    opp: null,
    hidden: false,
    onToggleHidden: vi.fn(),
  };
  const buttons = (renderer: ReactTestRenderer) =>
    renderer.root
      .findAllByType("button")
      .filter((button) => button.props["data-action"])
      .map((button) => button.props["data-action"] as string);

  it("resolves a Life Trigger with Activate (rightmost) or Add to hand", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const renderer = render(
      <BoardEffectModal
        {...props}
        prompt={{
          promptType: "REVEAL_TRIGGER",
          effectDescription: "[Trigger] Play this card.",
          cards: [
            {
              instanceId: "life-1",
              cardId: "OP01-016",
            } as never,
          ],
          optional: true,
          timeoutMs: 1000,
        }}
        onAction={onAction}
      />
    );
    expect(text(renderer)).toContain("Activate Nami's Trigger?");
    expect(text(renderer)).toContain("Trigger effect");
    const order = buttons(renderer).filter((id) => id !== "look-at-board");
    expect(order).toEqual(["add-to-hand", "activate"]);
    act(() => {
      renderer.root
        .findByProps({ "data-action": "add-to-hand" })
        .props.onClick();
    });
    act(() => {
      renderer.root.findByProps({ "data-action": "activate" }).props.onClick();
    });
    expect(onAction.mock.calls.map(([action]) => action)).toEqual([
      { type: "REVEAL_TRIGGER", reveal: false },
      { type: "REVEAL_TRIGGER", reveal: true },
    ]);
  });

  it("sends Top or Bottom on one click, with no Confirm or Cancel", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const renderer = render(
      <BoardEffectModal
        {...props}
        prompt={{
          promptType: "PLAYER_CHOICE",
          effectDescription: "Choose top or bottom of your deck for the placed cards",
          choices: [
            { id: "0", label: "Top" },
            { id: "1", label: "Bottom" },
          ],
        }}
        onAction={onAction}
      />
    );
    expect(text(renderer)).toContain(
      "Choose top or bottom of your deck for the placed cards"
    );
    expect(buttons(renderer)).toEqual([
      "choice-0",
      "choice-1",
      "look-at-board",
    ]);
    expect(text(renderer)).not.toContain("Cancel");
    act(() => {
      renderer.root.findByProps({ "data-action": "choice-1" }).props.onClick();
    });
    expect(onAction).toHaveBeenCalledWith({
      type: "PLAYER_CHOICE",
      choiceId: "1",
    });
  });

  it("shows one button per number and commits on click", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const renderer = render(
      <BoardEffectModal
        {...props}
        prompt={{
          promptType: "PLAYER_CHOICE",
          effectDescription: "[On Play] Choose a cost. Reveal 1 card.",
          choices: Array.from({ length: 11 }, (_, value) => ({
            id: `choose-value:${value}`,
            label: String(value),
          })),
        }}
        onAction={onAction}
      />
    );
    expect(text(renderer)).toContain("Choose a cost");
    expect(
      renderer.root.findAllByProps({ "data-testid": "number-choice-row" })
    ).toHaveLength(1);
    act(() => {
      renderer.root
        .findByProps({ "data-action": "choice-choose-value:4" })
        .props.onClick();
    });
    expect(onAction).toHaveBeenCalledWith({
      type: "PLAYER_CHOICE",
      choiceId: "choose-value:4",
    });
  });

  it("uses a number input with Confirm for a wide range", () => {
    const onAction = vi.fn<(action: GameAction) => void>();
    const renderer = render(
      <BoardEffectModal
        {...props}
        prompt={{
          promptType: "PLAYER_CHOICE",
          effectDescription: "Choose a value.",
          choices: Array.from({ length: 13 }, (_, index) => ({
            id: `choose-value:${index * 1000}`,
            label: String(index * 1000),
          })),
        }}
        onAction={onAction}
      />
    );
    const confirm = () =>
      renderer.root.findByProps({ "data-action": "confirm" });
    expect(confirm().props.disabled).toBe(true);
    act(() => {
      renderer.root
        .findByType("input")
        .props.onChange({ target: { value: "1500" } });
    });
    expect(confirm().props.disabled).toBe(true);
    act(() => {
      renderer.root
        .findByType("input")
        .props.onChange({ target: { value: "3000" } });
    });
    expect(confirm().props.disabled).toBe(false);
    act(() => {
      confirm().props.onClick();
    });
    expect(onAction).toHaveBeenCalledWith({
      type: "PLAYER_CHOICE",
      choiceId: "choose-value:3000",
    });
  });
});

describe("BoardEffectModal for a cost choice (OPT-1094)", () => {
  it("holds Confirm (no Skip) until an option card is selected, with Reset", () => {
    const confirm = vi.fn();
    const clear = vi.fn();
    const prompt = {
      promptType: "PLAYER_CHOICE" as const,
      effectDescription: "Choose a cost to pay",
      choices: [
        { id: "0", label: "Trash 1 card from your hand" },
        { id: "1", label: "Rest this Leader" },
      ],
    };
    const props = {
      cardDb,
      myIndex: 0 as const,
      me: null,
      opp: null,
      hidden: false,
      onToggleHidden: vi.fn(),
      onAction: vi.fn(),
      prompt,
    };
    const renderer = render(
      <BoardEffectModal
        {...props}
        option={{ mode: "select", selectedId: null, confirm, clear }}
      />
    );
    expect(text(renderer)).toContain("Choose a cost to pay");
    expect(text(renderer)).toContain(" · Cost");
    expect(
      renderer.root.findAllByProps({ "data-action": "skip" })
    ).toHaveLength(0);
    expect(
      renderer.root.findByProps({ "data-action": "confirm" }).props.disabled
    ).toBe(true);
    act(() => {
      renderer.update(
        <BoardEffectModal
          {...props}
          option={{ mode: "select", selectedId: "1", confirm, clear }}
        />
      );
    });
    act(() => {
      renderer.root.findByProps({ "data-action": "confirm" }).props.onClick();
    });
    act(() => {
      renderer.root.findByProps({ "data-action": "reset" }).props.onClick();
    });
    expect(confirm).toHaveBeenCalled();
    expect(clear).toHaveBeenCalled();
  });

  it("heads a choice between effects and leaves the commit to the cards", () => {
    const renderer = render(
      <BoardEffectModal
        cardDb={cardDb}
        myIndex={0}
        me={null}
        opp={null}
        hidden={false}
        onToggleHidden={vi.fn()}
        onAction={vi.fn()}
        prompt={{
          promptType: "PLAYER_CHOICE",
          effectDescription: "[On Play] Choose one: • Draw 1 card. • K.O. up to 1.",
          choices: [
            { id: "0", label: "Draw 1 card" },
            { id: "1", label: "K.O." },
          ],
        }}
        option={{
          mode: "click",
          selectedId: null,
          confirm: vi.fn(),
          clear: vi.fn(),
        }}
      />
    );
    expect(text(renderer)).toContain("Choose one of the following actions");
    expect(
      renderer.root.findAllByProps({ "data-action": "confirm" })
    ).toHaveLength(0);
    expect(renderer.root.findAllByProps({ "data-action": "reset" })).toHaveLength(0);
  });
});

describe("BoardEffectModal for an \"Activate an effect?\" row (OPT-1096)", () => {
  const effect = {
    choiceId: "p0-leader:buff:0",
    effectBlockId: "buff",
    required: true,
    hasCost: false,
    resolved: false,
    text: "+1000 power.",
  };
  const row = (requiredLeft: number, canSkip: boolean) => ({
    eventLabel: "Your opponent attacked",
    tiles: [
      {
        key: "p0-leader",
        cardId: "OP01-016",
        zone: "LEADER" as const,
        pending: [effect],
        required: requiredLeft > 0,
        lines: [],
      },
    ],
    requiredLeft,
    canSkip,
  });
  const choice = (overrides: Record<string, unknown> = {}) => ({
    row: row(1, false),
    selectedChoiceId: null,
    pinnedKey: null,
    chooseEffect: vi.fn(),
    pin: vi.fn(),
    confirm: vi.fn(),
    skip: vi.fn(),
    clear: vi.fn(),
    held: false,
    ...overrides,
  });
  const props = {
    cardDb,
    myIndex: 0 as const,
    me: null,
    opp: null,
    hidden: false,
    onToggleHidden: vi.fn(),
    onAction: vi.fn(),
    prompt: {
      promptType: "PLAYER_CHOICE" as const,
      effectDescription: "Choose which effect to activate first",
      choices: [{ id: "p0-leader:buff:0", label: "Nami: +1000 power." }],
    },
  };

  it("heads the row with its event and counts the required effects", () => {
    const renderer = render(<BoardEffectModal {...props} effectRow={choice()} />);
    expect(text(renderer)).toContain("Activate an effect?");
    expect(text(renderer)).toContain("Your opponent attacked");
    expect(text(renderer)).toContain(
      "Activate the required effects first: 1 left"
    );
    expect(renderer.root.findAllByProps({ "data-action": "skip" })).toHaveLength(0);
    expect(
      renderer.root.findByProps({ "data-action": "confirm" }).props.disabled
    ).toBe(true);
  });

  it("offers Skip once nothing required is left, and Confirm with Reset after a pick", () => {
    const picked = choice({
      row: row(0, true),
      selectedChoiceId: "p0-leader:buff:0",
    });
    const renderer = render(<BoardEffectModal {...props} effectRow={picked} />);
    act(() => {
      renderer.root.findByProps({ "data-action": "skip" }).props.onClick();
    });
    act(() => {
      renderer.root.findByProps({ "data-action": "confirm" }).props.onClick();
    });
    act(() => {
      renderer.root.findByProps({ "data-action": "reset" }).props.onClick();
    });
    expect(picked.skip).toHaveBeenCalled();
    expect(picked.confirm).toHaveBeenCalled();
    expect(picked.clear).toHaveBeenCalled();
  });
});

describe("WaitingEffectModal (OPT-1092)", () => {
  it("renders the waiting view read-only: red border, dots, no buttons but Look at board", async () => {
    const { WaitingEffectModal } = await import("./waiting-effect-modal");
    const onToggleHidden = vi.fn();
    const renderer = render(
      <WaitingEffectModal
        view={{
          respondingPlayer: 1,
          kind: "EFFECT",
          source: { cardId: "OP01-016", instanceId: "p1-nami", originLabel: "Character effect", controller: 1 },
          effectText: "[On Play] Draw 1 card.",
        }}
        cardDb={cardDb}
        myIndex={0}
        hidden={false}
        onToggleHidden={onToggleHidden}
      />
    );
    const dialog = renderer.root.findByProps({ "data-testid": "effect-modal" });
    expect(dialog.props["data-waiting"]).toBe("true");
    expect(dialog.props.className).toContain("border-t-gb-accent-red");
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-waiting-dots" })
    ).toHaveLength(1);
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-actions" })
    ).toHaveLength(0);
    expect(text(renderer)).toContain("Opponent is choosing");
    expect(text(renderer)).toContain("Opponent's Character effect");
    const buttons = renderer.root.findAllByType("button");
    const look = buttons.find((b) => b.props["data-action"] === "look-at-board");
    expect(look).toBeDefined();
    act(() => look!.props.onClick());
    expect(onToggleHidden).toHaveBeenCalledTimes(1);
  });

  it("a Life Trigger shows only Opponent is deciding", async () => {
    const { WaitingEffectModal } = await import("./waiting-effect-modal");
    const renderer = render(
      <WaitingEffectModal
        view={{ respondingPlayer: 1, kind: "LIFE_TRIGGER" }}
        cardDb={cardDb}
        myIndex={0}
        hidden={false}
        onToggleHidden={vi.fn()}
      />
    );
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-source" })
    ).toHaveLength(0);
    expect(text(renderer)).toContain("Opponent is deciding");
    expect(text(renderer)).not.toMatch(/Trigger/);
  });
});
