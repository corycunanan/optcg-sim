import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardDb, CardInstance } from "@shared/game-types";
import type { TargetCardSelectionState } from "@/lib/game/target-selection";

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
vi.mock("motion/react", () => ({
  motion: {
    div: ({
      children,
      animate,
      ...props
    }: React.HTMLAttributes<HTMLDivElement> & { animate?: { y?: number } }) => {
      const domProps = { ...props } as Record<string, unknown>;
      for (const key of [
        "initial",
        "transition",
        "layout",
        "layoutDependency",
      ]) {
        delete domProps[key];
      }
      return (
        <div {...domProps} data-y={animate?.y}>
          {children}
        </div>
      );
    },
  },
  useReducedMotion: () => true,
}));
vi.mock("@/contexts/zone-position-context", () => ({
  useZonePosition: () => ({ register: vi.fn(), unregister: vi.fn() }),
}));
vi.mock("../card", () => ({
  Card: ({
    data,
    overlays,
  }: {
    data: { card?: CardInstance };
    overlays?: { highlightRing?: string };
  }) => (
    <div
      data-testid={`card-${data.card?.instanceId}`}
      data-ring={overlays?.highlightRing ?? "none"}
    />
  ),
}));
vi.mock("./action-feedback", () => ({ useCardRejection: () => null }));

import { HandLayer } from "./hand-layer";

const card = (instanceId: string): CardInstance =>
  ({
    instanceId,
    cardId: "OP01-016",
    zone: "HAND",
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: 0,
    owner: 0,
  }) as CardInstance;

const cards = [card("a"), card("b"), card("c")];
const state = (
  overrides: Partial<TargetCardSelectionState>
): TargetCardSelectionState => ({
  selected: false,
  eligible: false,
  disabledReason: null,
  offered: true,
  ...overrides,
});

let renderer: ReactTestRenderer | null = null;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

function renderHand(
  byId: Map<string, TargetCardSelectionState>,
  onToggle = vi.fn()
) {
  act(() => {
    renderer = create(
      <HandLayer
        cards={cards}
        cardDb={{} as CardDb}
        targetSelectionById={byId}
        onTargetToggle={onToggle}
      />
    );
  });
  // First render holds new cards for their flights; the reconcile reveals them.
  act(() => {});
  return renderer!;
}

const pickNode = (r: ReactTestRenderer, id: string) =>
  r.root.find(
    (node) => node.type === "div" && node.props["data-target-instance-id"] === id,
  );

describe("HandLayer pick mode (OPT-1044)", () => {
  const byId = new Map([
    ["a", state({ eligible: true })],
    ["b", state({ selected: true })],
    ["c", state({ offered: false, disabledReason: "Not a valid target" })],
  ]);

  it("rings eligible cards at normal height and raises only the selected card", () => {
    const r = renderHand(byId);
    const a = pickNode(r, "a");
    const b = pickNode(r, "b");
    expect(a.props["data-hand-pick"]).toBe("eligible");
    expect(a.props["data-y"]).toBe(0);
    expect(
      r.root.findByProps({ "data-testid": "card-a" }).props["data-ring"]
    ).toBe("eligible");
    expect(b.props["data-hand-pick"]).toBe("selected");
    expect(b.props["data-y"]).toBeLessThan(0);
    expect(
      r.root.findByProps({ "data-testid": "card-b" }).props["data-ring"]
    ).toBe("selected");
  });

  it("never dims a hand card, offered or not", () => {
    const r = renderHand(byId);
    const json = JSON.stringify(r.toJSON());
    expect(json).not.toContain("opacity");
    expect(
      r.root.findByProps({ "data-testid": "card-c" }).props["data-ring"]
    ).toBe("none");
  });

  it("toggles an offered card by click and keyboard", () => {
    const onToggle = vi.fn();
    const r = renderHand(byId, onToggle);
    act(() => pickNode(r, "a").props.onClick());
    act(() =>
      pickNode(r, "b").props.onKeyDown({ key: " ", preventDefault: vi.fn() })
    );
    expect(onToggle.mock.calls).toEqual([["a"], ["b"]]);
  });
});
