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
      { id: "skip", label: "Skip", onSelect: vi.fn() },
      { id: "activate", label: "Activate", primary: true, onSelect: vi.fn() },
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
    act(() => root().props.onFocus());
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
    actions: [{ id: "confirm", label: "Confirm", primary: true, onSelect: vi.fn() }],
  };
  const side = (renderer: ReactTestRenderer, id: string) =>
    renderer.root.findAll(
      (node) => node.type === "button" && node.props["data-action"] === id,
    );

  it("shows Look at board on every modal and toggles it", () => {
    const onToggleHidden = vi.fn();
    const renderer = render(
      <EffectModal {...base} hidden={false} onToggleHidden={onToggleHidden} />,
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
      />,
    );
    const json = text(renderer);
    expect(json).toContain("Select up to 1 Character");
    expect(json).toContain("Show prompt");
    expect(json).not.toContain("Select up to 1 from your opponent");
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-source" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ "data-testid": "effect-modal-actions" }),
    ).toHaveLength(0);
    expect(side(renderer, "reset")).toHaveLength(0);
    const frame = renderer.root.findByProps({ "data-testid": "effect-modal-frame" });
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
      />,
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
    const labels = effectModalActions(prompt, vi.fn()).map((a) => a.label);
    expect(labels).toEqual(["Skip", "Activate"]);
  });
});
