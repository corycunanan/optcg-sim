import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardInstance } from "@shared/game-types";
import {
  cardEligibleLift,
  cardWinnerPulse,
  pickStateTransition,
} from "@/lib/motion";
import type { CardOverlays } from "../card";
import type { TargetCardSelectionState } from "@/lib/game/target-selection";
import { SQUARE } from "./constants";
import { DroppableStageZone } from "./drop-zones";
import { OpponentFieldCard, PlayerFieldCard, cardClickDonPick } from "./field-card";
import {
  InteractionModeProvider,
  type InteractionMode,
} from "./interaction-mode";

const motionState = vi.hoisted(() => ({ reduced: false }));

vi.mock("motion/react", () => ({
  motion: { div: "div" },
  useReducedMotion: () => motionState.reduced,
}));

vi.mock("@dnd-kit/core", () => ({
  useDndMonitor: vi.fn(),
  useDndContext: () => ({ active: null }),
  useDraggable: () => ({
    attributes: {},
    listeners: undefined,
    setNodeRef: vi.fn(),
    isDragging: false,
  }),
  useDroppable: () => ({ setNodeRef: vi.fn(), isOver: false }),
}));

vi.mock("@/contexts/zone-position-context", () => ({
  useZonePosition: () => ({
    register: vi.fn(),
    unregister: vi.fn(),
    registerCard: vi.fn(),
    unregisterCard: vi.fn(),
  }),
}));

vi.mock("@/components/ui", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => children,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) =>
    children,
}));

vi.mock("@/components/ui/tooltip", () => ({
  TooltipRoot: ({ children }: { children: React.ReactNode }) => children,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => children,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <span data-tooltip-content="">{children}</span>
  ),
}));

vi.mock("../card", () => ({
  Card: ({
    overlays,
    className,
  }: {
    overlays?: CardOverlays;
    className?: string;
  }) => (
    <div
      data-testid="card"
      data-class={className}
      data-highlight-ring={overlays?.highlightRing}
      data-highlight-nonce={overlays?.highlightRingNonce}
      data-power-kind={overlays?.powerMod?.kind}
      data-power-value={overlays?.powerMod?.value}
      data-power-tag={overlays?.powerTag?.text}
      data-power-tag-mark={overlays?.powerTag?.mark}
      data-power-tag-edge={overlays?.powerTag?.edge}
    />
  ),
}));

vi.mock("../card-action-menu", () => ({
  CardActionMenuContent: () => null,
}));

vi.mock("./drop-zones", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./drop-zones")>()),
  DropOverlay: () => null,
}));

vi.mock("./don-zone", () => ({
  DonCard: () => null,
}));

const card: CardInstance = {
  instanceId: "winner-1",
  cardId: "OP01-001",
  zone: "CHARACTER",
  state: "ACTIVE",
  attachedDon: [],
  turnPlayed: null,
  controller: 0,
  owner: 0,
};

let renderer: ReactTestRenderer | null = null;

function renderOpponent(
  feedback: {
    winnerPulse?: boolean;
    attackRedirectedPulseNonce?: number;
    effectsNegatedPulseNonce?: string;
    counterPulse?: boolean;
    isAttacker?: boolean;
    isDefender?: boolean;
    targetSelection?: {
      eligible: boolean;
      selected: boolean;
      disabledReason: null;
    };
    powerMod?: {
      kind: "delta" | "absolute";
      value: number;
      nonce: number;
    };
  } = { winnerPulse: true },
) {
  act(() => {
    const element = (
      <OpponentFieldCard
        card={card}
        cardDb={{}}
        activeDragType={null}
        attackTargetEligible={false}
        {...feedback}
        style={{ position: "absolute", left: 0, top: 0 }}
      />
    );

    if (renderer) renderer.update(element);
    else renderer = create(element);
  });

  if (!renderer) throw new Error("OpponentFieldCard renderer did not mount");
  return renderer.root.findAllByType("div")[0];
}

beforeEach(() => {
  motionState.reduced = false;
});

describe("OpponentFieldCard indicator precedence", () => {
  it("keeps winner above redirected, negated, and sustained battle rings", () => {
    renderOpponent({
      winnerPulse: true,
      attackRedirectedPulseNonce: 3,
      effectsNegatedPulseNonce: "negated:2",
      isAttacker: true,
      isDefender: true,
    });
    const renderedCard = renderer?.root.findByProps({ "data-testid": "card" });

    expect(renderedCard?.props["data-highlight-ring"]).toBe("winner");
    expect(renderedCard?.props["data-highlight-nonce"]).toBeUndefined();
  });

  it("places redirected above negated and threads power overlays", () => {
    renderOpponent({
      attackRedirectedPulseNonce: 3,
      effectsNegatedPulseNonce: "negated:2",
      powerMod: { kind: "delta", value: -2000, nonce: 1 },
    });
    const renderedCard = renderer?.root.findByProps({ "data-testid": "card" });

    expect(renderedCard?.props["data-highlight-ring"]).toBe("redirected");
    expect(renderedCard?.props["data-highlight-nonce"]).toBe(3);
    expect(renderedCard?.props["data-power-kind"]).toBe("delta");
    expect(renderedCard?.props["data-power-value"]).toBe(-2000);
  });

  it("places negated above counter, attacker, and defender", () => {
    renderOpponent({
      effectsNegatedPulseNonce: "negated:2",
      counterPulse: true,
      isAttacker: true,
      isDefender: true,
    });
    const renderedCard = renderer?.root.findByProps({ "data-testid": "card" });

    expect(renderedCard?.props["data-highlight-ring"]).toBe("negated");
    expect(renderedCard?.props["data-highlight-nonce"]).toBe("negated:2");
  });
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe("attacked card that is also selected (OPT-896)", () => {
  it("shows both the defender and the selected ring", () => {
    renderOpponent({
      isDefender: true,
      targetSelection: { eligible: true, selected: true, disabledReason: null },
    });
    const renderedCard = renderer?.root.findByProps({ "data-testid": "card" });

    expect(renderedCard?.props["data-highlight-ring"]).toBe("defender-selected");
  });

  it("shows both rings on your attacked card chosen as Blocker", () => {
    act(() => {
      renderer = create(
        <PlayerFieldCard
          card={card}
          cardDb={{}}
          activeDragType={null}
          canAttack={false}
          blockerSelectable
          selected
          isDefender
          style={{ position: "absolute", left: 0, top: 0 }}
        />,
      );
    });
    const renderedCard = renderer?.root.findByProps({ "data-testid": "card" });

    expect(renderedCard?.props["data-highlight-ring"]).toBe("defender-selected");
  });

  it("keeps the plain defender ring while the attacked card is unselected", () => {
    renderOpponent({
      isDefender: true,
      targetSelection: { eligible: true, selected: false, disabledReason: null },
    });
    const renderedCard = renderer?.root.findByProps({ "data-testid": "card" });

    expect(renderedCard?.props["data-highlight-ring"]).toBe("defender");
  });
});

describe("OpponentFieldCard winner recoil", () => {
  it("moves the field-card wrapper with the winner recoil", () => {
    const wrapper = renderOpponent();

    expect(wrapper.props.animate.x).toEqual(cardWinnerPulse.x);
    expect(wrapper.props.transition).toEqual(cardWinnerPulse.transition);
  });

  it("short-circuits wrapper recoil for reduced motion", () => {
    motionState.reduced = true;
    const wrapper = renderOpponent();

    expect(wrapper.props.animate.x).toBe(0);
    expect(wrapper.props.transition).toEqual({ duration: 0 });
  });
});

describe("OpponentFieldCard pick states (OPT-1129)", () => {
  it("eases into the eligible lift with the shared pick-state timing", () => {
    const wrapper = renderOpponent({
      targetSelection: { eligible: true, selected: false, disabledReason: null },
    });

    expect(wrapper.props.animate.y).toBe(cardEligibleLift.y);
    expect(wrapper.props.transition).toEqual(pickStateTransition);
    expect(pickStateTransition.y.duration).toBe(0.16);
    expect(pickStateTransition.opacity.duration).toBe(0.2);
  });

  it("drops the lift and changes at once under reduced motion", () => {
    motionState.reduced = true;
    const wrapper = renderOpponent({
      targetSelection: { eligible: true, selected: false, disabledReason: null },
    });

    expect(wrapper.props.animate.y).toBe(0);
    expect(wrapper.props.transition).toEqual({ duration: 0 });
  });
});

const eligibleTarget: TargetCardSelectionState = {
  selected: false,
  eligible: true,
  disabledReason: null,
};

function renderTargetSelection(
  kind: "field" | "stage",
  interactionMode: InteractionMode,
  onTargetToggle: () => void,
) {
  const component =
    kind === "field" ? (
      <PlayerFieldCard
        card={card}
        cardDb={{}}
        activeDragType={null}
        canAttack={false}
        targetSelection={eligibleTarget}
        onTargetToggle={onTargetToggle}
        style={{ position: "absolute", left: 0, top: 0 }}
      />
    ) : (
      <DroppableStageZone
        card={card}
        cardDb={{}}
        activeDragType={null}
        targetSelection={eligibleTarget}
        onTargetToggle={onTargetToggle}
        zoneKey="player-stage"
        style={{ position: "absolute", left: 0, top: 0 }}
      />
    );

  act(() => {
    renderer = create(
      <InteractionModeProvider value={interactionMode}>
        {component}
      </InteractionModeProvider>,
    );
  });

  if (!renderer) throw new Error("Target-selection renderer did not mount");
  return renderer.root.findByProps({ "data-target-selection": "" });
}

function renderBlockerSelection(
  interactionMode: InteractionMode,
  onSelect: () => void,
) {
  act(() => {
    renderer = create(
      <InteractionModeProvider value={interactionMode}>
        <PlayerFieldCard
          card={card}
          cardDb={{}}
          activeDragType={null}
          canAttack={false}
          blockerSelectable
          onSelect={onSelect}
          style={{ position: "absolute", left: 0, top: 0 }}
        />
      </InteractionModeProvider>,
    );
  });

  if (!renderer) throw new Error("Blocker-selection renderer did not mount");
  return renderer.root.findByProps({ "data-blocker-selection": "" });
}

// OPT-720 splits these two deliberately, so pin both halves — a later sweep
// that "fixes the inconsistency" either way should fail here.
//
// The stage wrapper shrink-wraps a fixed-size `<Card>`, so its targeting ring
// hugs the card face and takes the card corner. The field-card wrapper
// reserves a 112×112 square (SQUARE × SQUARE) so a rested card can rotate
// inside it — the ring there bounds a square, not a card, and stays chrome.
describe("field vs stage ring silhouette", () => {
  const CHROME_RADIUS = /(?:^|\s)rounded(?:-md)?(?:\s|$)/;

  it("draws the stage targeting ring on the card silhouette", () => {
    const wrapper = renderTargetSelection("stage", "full", vi.fn());

    expect(wrapper.props.className).toContain("rounded-card");
    expect(wrapper.props.className).not.toMatch(CHROME_RADIUS);
  });

  it("keeps the square field-card wrapper on the chrome radius", () => {
    const wrapper = renderTargetSelection("field", "full", vi.fn());

    expect(wrapper.props.className).toContain("rounded-md");
    expect(wrapper.props.className).not.toContain("rounded-card");
    expect(wrapper.props.style).toMatchObject({ width: SQUARE, height: SQUARE });
  });
});

describe("target-selection response-only keyboard contract", () => {
  it.each(["Enter", " "])(
    "keeps field-card target activation usable with %j",
    (key) => {
      const onTargetToggle = vi.fn();
      const target = renderTargetSelection(
        "field",
        "responseOnly",
        onTargetToggle,
      );

      act(() => target.props.onKeyDown({ key, preventDefault: vi.fn() }));

      expect(onTargetToggle).toHaveBeenCalledOnce();
      expect(target.props.role).toBe("button");
    },
  );

  it.each(["Enter", " "])(
    "keeps stage target activation usable with %j",
    (key) => {
      const onTargetToggle = vi.fn();
      const target = renderTargetSelection(
        "stage",
        "responseOnly",
        onTargetToggle,
      );

      act(() => target.props.onKeyDown({ key, preventDefault: vi.fn() }));

      expect(onTargetToggle).toHaveBeenCalledOnce();
      expect(target.props.role).toBe("button");
    },
  );

  it.each(["Enter", " "])(
    "keeps blocker response activation usable with %j",
    (key) => {
      const onSelect = vi.fn();
      const target = renderBlockerSelection("responseOnly", onSelect);

      act(() => target.props.onKeyDown({ key, preventDefault: vi.fn() }));

      expect(onSelect).toHaveBeenCalledOnce();
      expect(target.props.role).toBe("button");
    },
  );
});

describe("read-only viewer target-selection boundary", () => {
  it.each(["Enter", " "])(
    "blocks field-card target activation with %j and removes action semantics",
    (key) => {
      const onTargetToggle = vi.fn();
      const target = renderTargetSelection(
        "field",
        "spectator",
        onTargetToggle,
      );

      act(() => target.props.onKeyDown({ key, preventDefault: vi.fn() }));

      expect(onTargetToggle).not.toHaveBeenCalled();
      expect(target.props.role).toBe("img");
      expect(target.props["aria-pressed"]).toBeUndefined();
      expect(target.props["aria-label"]).not.toContain(
        "eligible for selection",
      );
      expect(target.props.onClick).toBeUndefined();
    },
  );

  it.each(["Enter", " "])(
    "blocks blocker activation with %j and removes action semantics",
    (key) => {
      const onSelect = vi.fn();
      const target = renderBlockerSelection("spectator", onSelect);

      act(() => target.props.onKeyDown({ key, preventDefault: vi.fn() }));

      expect(onSelect).not.toHaveBeenCalled();
      expect(target.props.role).toBe("img");
      expect(target.props["aria-pressed"]).toBeUndefined();
      expect(target.props.onClick).toBeUndefined();
    },
  );

  it.each(["Enter", " "])(
    "blocks stage target activation with %j and removes action semantics",
    (key) => {
      const onTargetToggle = vi.fn();
      const target = renderTargetSelection(
        "stage",
        "spectator",
        onTargetToggle,
      );

      act(() => target.props.onKeyDown({ key, preventDefault: vi.fn() }));

      expect(onTargetToggle).not.toHaveBeenCalled();
      expect(target.props.role).toBe("img");
      expect(target.props["aria-pressed"]).toBeUndefined();
      expect(target.props["aria-label"]).not.toContain(
        "eligible for selection",
      );
      expect(target.props.onClick).toBeUndefined();
    },
  );
});

describe("arrival pending (OPT-1054)", () => {
  const cardClass = () =>
    String(renderer?.root.findByProps({ "data-testid": "card" }).props["data-class"]);

  it.each([
    [
      "player character",
      (pending: boolean) => (
        <PlayerFieldCard
          card={card}
          cardDb={{}}
          activeDragType={null}
          canAttack={false}
          arrivalPending={pending}
          style={{ position: "absolute", left: 0, top: 0 }}
        />
      ),
    ],
    [
      "opponent character",
      (pending: boolean) => (
        <OpponentFieldCard
          card={card}
          cardDb={{}}
          activeDragType={null}
          attackTargetEligible={false}
          arrivalPending={pending}
          style={{ position: "absolute", left: 0, top: 0 }}
        />
      ),
    ],
    [
      "stage",
      (pending: boolean) => (
        <DroppableStageZone
          card={card}
          cardDb={{}}
          activeDragType={null}
          zoneKey="p-stage"
          arrivalPending={pending}
          style={{ position: "absolute", left: 0, top: 0 }}
        />
      ),
    ],
  ])(
    "hides the %s while its flight is in the air, then shows it in place",
    (_label, element) => {
      act(() => {
        renderer = create(
          <InteractionModeProvider value="full">{element(true)}</InteractionModeProvider>,
        );
      });
      expect(cardClass()).toContain("invisible");

      act(() => {
        renderer?.update(
          <InteractionModeProvider value="full">{element(false)}</InteractionModeProvider>,
        );
      });
      expect(cardClass()).not.toContain("invisible");
    },
  );
});

describe("cardClickDonPick (Prompt Spec §8)", () => {
  const don = [{ instanceId: "d1" }, { instanceId: "d2" }];
  const state = (s: Partial<TargetCardSelectionState>): TargetCardSelectionState => ({
    selected: false,
    eligible: false,
    disabledReason: null,
    ...s,
  });

  it("picks the first eligible DON!!", () => {
    const byId = new Map([
      ["d1", state({ selected: true })],
      ["d2", state({ eligible: true })],
    ]);
    expect(cardClickDonPick(don, byId)).toBe("d2");
  });

  it("puts back the last selected DON!! once none is eligible", () => {
    const byId = new Map([
      ["d1", state({ selected: true })],
      ["d2", state({ selected: true })],
    ]);
    expect(cardClickDonPick(don, byId)).toBe("d2");
  });

  it("does nothing outside a DON!! prompt", () => {
    expect(cardClickDonPick(don, undefined)).toBeNull();
  });
});

describe("given DON!! under a card (OPT-1084)", () => {
  const host: CardInstance = {
    ...card,
    instanceId: "host-1",
    attachedDon: ["d1", "d2", "d3"].map((id) => ({
      instanceId: id,
      state: "ACTIVE" as const,
      attachedTo: "host-1",
    })),
  };

  function renderHost(props: Partial<React.ComponentProps<typeof PlayerFieldCard>> = {}) {
    act(() => {
      renderer = create(
        <InteractionModeProvider value="full">
          <PlayerFieldCard
            card={host}
            cardDb={{}}
            activeDragType={null}
            canAttack={false}
            style={{ position: "absolute", left: 0, top: 0 }}
            {...props}
          />
        </InteractionModeProvider>,
      );
    });
    if (!renderer) throw new Error("did not mount");
    return renderer.root;
  }

  it("draws each given DON!! with an always-visible ×N count and a tooltip", () => {
    const root = renderHost();
    expect(root.findAllByProps({ "data-given-don-id": "d1" })).toHaveLength(1);
    expect(root.findAll((n) => n.props["data-given-don-id"] !== undefined && n.type === "div")).toHaveLength(3);
    const count = root.findByProps({ "data-given-don-count-label": "" });
    expect(count.children.join("")).toBe("×3");
    const tooltip = root.findByProps({ "data-tooltip-content": "" });
    expect(tooltip.children.join("")).toBe("3 DON!! given to OP01-001");
  });

  it("in a DON!! prompt, clicking a DON!! or the card itself toggles one", () => {
    const onGivenDonToggle = vi.fn();
    const byId = new Map<string, TargetCardSelectionState>(
      ["d1", "d2", "d3"].map((id) => [
        id,
        { selected: false, eligible: true, disabledReason: null },
      ]),
    );
    const root = renderHost({ givenDonSelectionById: byId, onGivenDonToggle });
    const hit = root.findByProps({ "data-target-instance-id": "d2" });
    act(() => hit.props.onClick({ stopPropagation: vi.fn() }));
    expect(onGivenDonToggle).toHaveBeenLastCalledWith("d2");

    const slot = root.findAll((n) => n.props.role === "button" && typeof n.props.onClick === "function" && n.props["aria-label"]?.includes("pick one of its DON!!"))[0];
    act(() => slot.props.onClick());
    expect(onGivenDonToggle).toHaveBeenLastCalledWith("d1");
  });

  it("keeps the focusable peek out of any hidden subtree", () => {
    const root = renderHost();
    type Node = { props: Record<string, unknown>; parent: Node | null };
    let node: Node | null = root.findByProps({ "data-given-don-peek": "" }) as unknown as Node;
    while (node) {
      expect(node.props["aria-hidden"]).not.toBe(true);
      node = node.parent;
    }
  });

  it("lets each given DON!! be dragged only when the move allows it", () => {
    const byId = new Map<string, TargetCardSelectionState>(
      ["d1", "d2", "d3"].map((id) => [
        id,
        { selected: false, eligible: true, disabledReason: null },
      ]),
    );
    const still = renderHost({ givenDonSelectionById: byId, onGivenDonToggle: vi.fn() });
    expect(still.findAllByProps({ "data-given-don-draggable": "" })).toHaveLength(0);
    const drag = renderHost({
      givenDonSelectionById: byId,
      onGivenDonToggle: vi.fn(),
      givenDonDraggable: true,
    });
    expect(drag.findAllByProps({ "data-given-don-draggable": "" })).toHaveLength(3);
  });
});

describe("OpponentFieldCard power tag (OPT-1120)", () => {
  function renderWithPower(basePower?: number, effectivePower?: number) {
    let tree: ReactTestRenderer | null = null;
    act(() => {
      tree = create(
        <OpponentFieldCard
          card={{ ...card, basePower, effectivePower }}
          cardDb={{}}
          activeDragType={null}
          attackTargetEligible={false}
          style={{ position: "absolute", left: 0, top: 0 }}
        />,
      );
    });
    if (!tree) throw new Error("OpponentFieldCard renderer did not mount");
    const root = (tree as ReactTestRenderer).root;
    return {
      card: root.findByProps({ "data-testid": "card" }),
      label: root.findAllByType("div")[0].props["aria-label"] as string,
    };
  }

  it("marks lowered power on the bottom edge and says it", () => {
    const { card: rendered, label } = renderWithPower(5000, 3000);

    expect(rendered.props["data-power-tag"]).toBe("▼ 3,000");
    expect(rendered.props["data-power-tag-mark"]).toBe("down");
    expect(rendered.props["data-power-tag-edge"]).toBe("bottom");
    expect(label).toContain("3,000 power, lowered");
  });

  it("shows no tag for unchanged power or a state without power fields", () => {
    expect(renderWithPower(5000, 5000).card.props["data-power-tag"]).toBeUndefined();
    const legacy = renderWithPower();
    expect(legacy.card.props["data-power-tag"]).toBeUndefined();
    expect(legacy.label).not.toContain("power");
  });
});
