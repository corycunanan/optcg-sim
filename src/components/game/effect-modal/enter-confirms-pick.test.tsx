// @vitest-environment jsdom
import React, {
  useState,
  type ButtonHTMLAttributes,
  type PropsWithChildren,
} from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardDb, CardInstance } from "@shared/game-types";
import type { TargetCardSelectionState } from "@/lib/game/target-selection";
import { promptButtons } from "@/lib/game/prompt-commit";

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
vi.mock("@dnd-kit/sortable", () => ({
  horizontalListSortingStrategy: {},
  SortableContext: ({ children }: { children: React.ReactNode }) => children,
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: null,
    isDragging: false,
  }),
}));
vi.mock("@/contexts/zone-position-context", () => ({
  useZonePosition: () => ({ register: vi.fn(), unregister: vi.fn() }),
}));
vi.mock("../card", () => ({
  Card: () => <div />,
}));
vi.mock("../board-layout/action-feedback", () => ({
  useCardRejection: () => null,
}));

import { EffectModal } from "./effect-modal";
import { HandLayer } from "../board-layout/hand-layer";

afterEach(cleanup);

const cardDb = {} as CardDb;
const handCard = {
  instanceId: "h1",
  cardId: "OP01-016",
  zone: "HAND",
  state: "ACTIVE",
  attachedDon: [],
  turnPlayed: null,
  controller: 0,
  owner: 0,
} as CardInstance;

/** Same contract as a field pick card: a focusable role=button pick target
 * whose own Enter or Space toggles it. */
function FieldPickCard({
  selected,
  onToggle,
}: {
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      data-target-selection=""
      data-testid="field-pick"
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onToggle();
        }
      }}
    />
  );
}

function Harness({ onConfirm }: { onConfirm: () => void }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const buttons = promptButtons({
    kind: "pick",
    countMin: 1,
    countMax: 2,
    selectedCount: selected.size,
    selectionLegal: true,
  });
  const byId = new Map<string, TargetCardSelectionState>([
    [
      "h1",
      {
        selected: selected.has("h1"),
        eligible: !selected.has("h1"),
        disabledReason: null,
        offered: true,
      },
    ],
  ]);
  return (
    <>
      <EffectModal
        cardDb={cardDb}
        origin={{ label: "Character effect", opponent: false, cost: false }}
        headline="Select a card"
        actions={buttons.map((button) => ({
          ...button,
          onSelect: button.word === "Confirm" ? onConfirm : vi.fn(),
        }))}
        hidden={false}
        onToggleHidden={vi.fn()}
      />
      <FieldPickCard
        selected={selected.has("f1")}
        onToggle={() => toggle("f1")}
      />
      <HandLayer
        cards={[handCard]}
        cardDb={cardDb}
        targetSelectionById={byId}
        onTargetToggle={(id) => toggle(id)}
      />
      <input data-testid="chat" />
    </>
  );
}

function setup() {
  const onConfirm = vi.fn();
  const view = render(<Harness onConfirm={onConfirm} />);
  // The hand holds new cards for their flights on the first render.
  act(() => {});
  const field = view.getByTestId("field-pick");
  const hand = view.container.querySelector(
    "[data-target-instance-id='h1']"
  ) as HTMLElement;
  return { view, onConfirm, field, hand };
}

describe("Enter on a focused pick target (OPT-1111)", () => {
  it("field pick: click, then Enter confirms and keeps the card selected", () => {
    const { onConfirm, field } = setup();
    fireEvent.click(field);
    field.focus();
    expect(field.getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(field.getAttribute("aria-pressed")).toBe("true");
  });

  it("hand pick: click, then Enter confirms and keeps the card selected", () => {
    const { onConfirm, hand } = setup();
    fireEvent.click(hand);
    hand.focus();
    expect(hand.getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(hand, { key: "Enter" });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(hand.getAttribute("aria-pressed")).toBe("true");
  });

  it("with Confirm disabled, Enter toggles the focused card", () => {
    const { onConfirm, field } = setup();
    field.focus();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(field.getAttribute("aria-pressed")).toBe("true");
  });

  it("Space always toggles the focused card", () => {
    const { onConfirm, field } = setup();
    fireEvent.click(field);
    fireEvent.keyDown(field, { key: " " });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(field.getAttribute("aria-pressed")).toBe("false");
  });

  it("Enter on a modal button or in chat does not confirm through the shortcut", () => {
    const { view, onConfirm, field } = setup();
    fireEvent.click(field);
    fireEvent.keyDown(view.getByTestId("chat"), { key: "Enter" });
    // A focused button handles its own Enter (the browser clicks it); the
    // shortcut must not fire it a second time.
    const look = view.container.querySelector(
      "[data-action='look-at-board']"
    ) as HTMLElement;
    fireEvent.keyDown(look, { key: "Enter" });
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
