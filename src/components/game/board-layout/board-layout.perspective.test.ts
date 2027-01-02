// @vitest-environment jsdom
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardInstance, PlayerState } from "@shared/game-types";
import { BoardLayout, type BoardLayoutProps } from "./board-layout";

vi.mock("@/components/ui", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const battleStateOverride = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));
vi.mock("./use-battle-state", () => ({
  useBattleState: () => ({
    battle: null,
    battleInfo: null,
    canDragCounter: true,
    canEndPhase: true,
    canInteract: true,
    canPass: true,
    inBattle: false,
    inBlockStep: true,
    isDefender: false,
    phase: "MAIN",
    selectedBlockerId: null,
    setSelectedBlockerId: vi.fn(),
    ...battleStateOverride.current,
  }),
}));

vi.mock("../effect-modal/battle-step-modal", () => ({
  BattleStepModal: ({
    view,
    canConfirm,
    onConfirm,
    onPass,
    battleLine,
  }: {
    view: { kind: string; role: string; headline: string; waiting: boolean };
    battleLine: unknown;
    canConfirm: boolean;
    onConfirm: () => void;
    onPass?: () => void;
  }) =>
    React.createElement("div", {
      "data-testid": "battle-step-modal",
      "data-kind": view.kind,
      "data-role": view.role,
      "data-headline": view.headline,
      "data-waiting": String(view.waiting),
      "data-can-confirm": String(canConfirm),
      "data-can-pass": String(!!onPass),
      onConfirm,
      onPass,
      battleLine,
    }),
}));

vi.mock("./field-card", () => ({
  PlayerFieldCard: ({
    card,
    zoneKey,
  }: {
    card: CardInstance;
    zoneKey: string;
  }) =>
    React.createElement("div", {
      "data-field": "bottom",
      "data-instance-id": card.instanceId,
      "data-zone-key": zoneKey,
    }),
  OpponentFieldCard: ({
    card,
    zoneKey,
    arrivalPending,
  }: {
    card: CardInstance;
    zoneKey: string;
    arrivalPending?: boolean;
  }) =>
    React.createElement("div", {
      "data-field": "top",
      "data-instance-id": card.instanceId,
      "data-zone-key": zoneKey,
      "data-arrival-pending": String(!!arrivalPending),
    }),
}));

vi.mock("./life-zone", () => ({
  LifeZone: ({
    life,
    zoneKey,
  }: {
    life: PlayerState["life"];
    zoneKey: string;
  }) =>
    React.createElement("div", {
      "data-life-instance-ids": life
        .map((card) => card.instanceId)
        .join(","),
      "data-life-zone-key": zoneKey,
    }),
}));

vi.mock("./player-field", () => ({
  PlayerField: ({
    me,
    canInteract,
    canActivateMain,
    canDragCounter,
    inBlockStep,
    arrivingInstanceIds,
  }: {
    me: PlayerState | null;
    canInteract: boolean;
    canActivateMain: boolean;
    canDragCounter: boolean;
    inBlockStep: boolean;
    arrivingInstanceIds?: ReadonlySet<string>;
  }) =>
    React.createElement(
      React.Fragment,
      null,
      React.createElement("div", {
        "data-testid": "player-field",
        "data-can-interact": String(canInteract),
        "data-can-activate-main": String(canActivateMain),
        "data-can-drag-counter": String(canDragCounter),
        "data-in-block-step": String(inBlockStep),
        "data-arriving": [...(arrivingInstanceIds ?? [])].sort().join(","),
      }),
      React.createElement("div", {
        "data-life-instance-ids": (me?.life ?? [])
          .map((card) => card.instanceId)
          .join(","),
        "data-life-zone-key": "p-life",
      }),
      ...[me?.leader, ...(me?.characters ?? [])]
        .filter((card): card is CardInstance => !!card)
        .map((card) =>
          React.createElement("div", {
            key: card.instanceId,
            "data-field": "bottom",
            "data-instance-id": card.instanceId,
          }),
        ),
    ),
}));

vi.mock("./hand-layer", () => ({
  HandLayer: ({
    cards,
    zoneKey,
    enableDrag,
  }: {
    cards: CardInstance[];
    zoneKey: string;
    enableDrag?: boolean;
  }) =>
    React.createElement("div", {
      "data-hand-zone-key": zoneKey,
      "data-hand-card-ids": cards.map((card) => card.cardId).join(","),
      "data-hand-instance-ids": cards
        .map((card) => card.instanceId)
        .join(","),
      "data-hand-drag-enabled": String(!!enableDrag),
    }),
}));
vi.mock("./deck-pile", () => ({ DeckPile: () => null }));
vi.mock("./don-zone", () => ({ DonZone: () => null }));
vi.mock("./trash-zone", () => ({ DroppableTrashZone: () => null }));
vi.mock("./drop-zones", () => ({
  DroppableCharSlot: () => null,
  DroppableOwnField: () => null,
  DroppableStageZone: () => null,
}));
vi.mock("./empty-slot", () => ({ EmptySlot: () => null }));
vi.mock("./zone-ref", () => ({ ZoneRef: () => null }));
vi.mock("./board-navbar", () => ({
  BoardNavbar: ({
    onConcede,
    undoControl,
  }: {
    onConcede: () => void;
    undoControl?: React.ReactNode;
  }) =>
    React.createElement(
      React.Fragment,
      null,
      React.createElement("button", {
        "data-testid": "navbar-concede-probe",
        onClick: onConcede,
      }),
      // OPT-1179: the Undo button lives in the top bar.
      React.createElement("span", {
        "data-testid": "navbar-undo-probe",
        "data-can-undo": String(undoControl != null),
      }),
    ),
}));
vi.mock("./turn-controls", () => ({
  turnSides: () => ({ bottomActive: true, labels: ["You", "Them"], whose: "Your turn" }),
  TurnControls: ({
    activePrompt,
    canEndPhase,
    onAction,
  }: {
    activePrompt: { promptType: string } | null;
    canEndPhase: boolean;
    onAction: (action: { type: "PASS" }) => void;
  }) =>
    React.createElement("button", {
      "data-testid": "turn-controls",
      "data-active-prompt": activePrompt?.promptType ?? "none",
      "data-can-end-phase": String(canEndPhase),
      onClick: () => onAction({ type: "PASS" }),
    }),
}));
vi.mock("./board-modals", () => ({
  BoardModals: ({
    activePrompt,
  }: {
    activePrompt: { promptType: string } | null;
  }) =>
    React.createElement("div", {
      "data-testid": "board-modals",
      "data-active-prompt": activePrompt?.promptType ?? "none",
    }),
}));
vi.mock("./board-drag-overlay", () => ({
  BoardDragOverlay: () =>
    React.createElement("div", { "data-testid": "board-drag-overlay" }),
}));
vi.mock("./card-animation-layer", () => ({ CardAnimationLayer: () => null }));

// OPT-1054: a test can pin the in-flight transitions; others use the hook.
const pinnedTransitions = vi.hoisted(() => ({
  current: null as null | Array<Record<string, unknown>>,
}));
vi.mock("@/hooks/use-card-transitions", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/hooks/use-card-transitions")>();
  return {
    ...real,
    useCardTransitions: (
      ...args: Parameters<typeof real.useCardTransitions>
    ) =>
      pinnedTransitions.current
        ? { transitions: pinnedTransitions.current, removeTransition: () => {} }
        : real.useCardTransitions(...args),
  };
});
vi.mock("../spotlight-overlay", () => ({
  SpotlightOverlay: () =>
    React.createElement("div", { "data-testid": "spotlight-overlay" }),
}));

function makeCard(playerIndex: 0 | 1, role: "leader" | "character"): CardInstance {
  return {
    instanceId: `player-${playerIndex}-${role}`,
    cardId: `TEST-${playerIndex}-${role}`,
    zone: role === "leader" ? "LEADER" : "CHARACTER",
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: playerIndex,
    owner: playerIndex,
  };
}

function makePlayer(playerIndex: 0 | 1): PlayerState {
  return {
    playerId: `player-${playerIndex}`,
    leader: makeCard(playerIndex, "leader"),
    characters: [makeCard(playerIndex, "character"), null, null, null, null],
    stage: null,
    donCostArea: [],
    hand: [],
    deck: [],
    trash: [],
    donDeck: [],
    life: Array.from({ length: playerIndex + 1 }, (_, index) => ({
      instanceId: `player-${playerIndex}-life-${index}`,
      cardId: `TEST-${playerIndex}-life-${index}`,
      face: "DOWN" as const,
    })),
    removedFromGame: [],
    deckList: [],
    connected: true,
    awayReason: null,
    rejoinDeadlineAt: null,
    sleeveUrl: null,
    donArtUrl: null,
  };
}

function makeHandCard(
  playerIndex: 0 | 1,
  instanceId: string,
  cardId: string,
): CardInstance {
  return {
    instanceId,
    cardId,
    zone: "HAND",
    state: "ACTIVE",
    attachedDon: [],
    turnPlayed: null,
    controller: playerIndex,
    owner: playerIndex,
  };
}

const players = [makePlayer(0), makePlayer(1)] as const;
const baseProps = {
  me: players[0],
  opp: players[1],
  myIndex: 0,
  turn: null,
  cardDb: {},
  isMyTurn: false,
  battlePhase: null,
  connectionStatus: "connected",
  eventLog: [],
  activeEffects: [],
  activePrompt: null,
  activePromptId: null,
  onAction: () => {},
  onLeave: () => {},
  matchClosed: false,
  canUndo: false,
  interactionMode: "spectator",
  viewportSize: { width: 1920, height: 1080 },
  outerScale: 1,
} satisfies Omit<BoardLayoutProps, "bottomPlayerIndex">;

let renderer: ReactTestRenderer | null = null;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
  pinnedTransitions.current = null;
  battleStateOverride.current = {};
  vi.unstubAllGlobals();
});

function renderComposition(
  bottomPlayerIndex: 0 | 1,
  overrides: Partial<BoardLayoutProps> = {},
) {
  act(() => {
    renderer = create(
      React.createElement(BoardLayout, {
        ...baseProps,
        ...overrides,
        bottomPlayerIndex,
      }),
    );
  });
  if (!renderer) throw new Error("BoardLayout renderer did not mount");

  return {
    bottomCardIds: renderer.root
      .findAllByProps({ "data-field": "bottom" })
      .map((node) => node.props["data-instance-id"])
      .sort(),
    topCardIds: renderer.root
      .findAllByProps({ "data-field": "top" })
      .map((node) => node.props["data-instance-id"])
      .sort(),
    bottomLife: renderer.root.findByProps({ "data-life-zone-key": "p-life" }),
    topLife: renderer.root.findByProps({ "data-life-zone-key": "o-life" }),
  };
}

describe("BoardLayout bottom-player perspective", () => {
  it("swaps rendered field content and zone keys when the anchor changes", () => {
    const player0Bottom = renderComposition(0);
    expect(player0Bottom.bottomCardIds).toEqual([
      "player-0-character",
      "player-0-leader",
    ]);
    expect(player0Bottom.topCardIds).toEqual([
      "player-1-character",
      "player-1-leader",
    ]);
    expect(player0Bottom.bottomLife.props["data-life-instance-ids"]).toBe(
      "player-0-life-0",
    );
    expect(player0Bottom.topLife.props["data-life-instance-ids"]).toBe(
      "player-1-life-0,player-1-life-1",
    );

    act(() => renderer?.unmount());
    renderer = null;

    const player1Bottom = renderComposition(1);
    expect(player1Bottom.bottomCardIds).toEqual([
      "player-1-character",
      "player-1-leader",
    ]);
    expect(player1Bottom.topCardIds).toEqual([
      "player-0-character",
      "player-0-leader",
    ]);
    expect(player1Bottom.bottomLife.props["data-life-instance-ids"]).toBe(
      "player-1-life-0,player-1-life-1",
    );
    expect(player1Bottom.topLife.props["data-life-instance-ids"]).toBe(
      "player-0-life-0",
    );
  });

  it("suppresses every ordinary spectator affordance regardless of board anchor", () => {
    for (const bottomPlayerIndex of [0, 1] as const) {
      renderComposition(bottomPlayerIndex, { canUndo: true });

      expect(
        renderer!.root.findByProps({ "data-testid": "turn-controls" }).props,
      ).toMatchObject({ "data-can-end-phase": "false" });
      expect(
        renderer!.root.findByProps({ "data-testid": "navbar-undo-probe" }).props,
      ).toMatchObject({ "data-can-undo": "false" });
      expect(
        renderer!.root.findByProps({ "data-testid": "player-field" }).props,
      ).toMatchObject({
        "data-can-interact": "false",
        "data-can-activate-main": "false",
        "data-can-drag-counter": "false",
        "data-in-block-step": "false",
      });

      act(() => renderer?.unmount());
      renderer = null;
    }
  });

  it("passes both spectator hands through in received order for either anchor", () => {
    const player0 = {
      ...players[0],
      hand: [
        makeHandCard(0, "p0-hand-a", "OP01-001"),
        makeHandCard(0, "p0-hand-b", "OP01-002"),
      ],
    };
    const player1 = {
      ...players[1],
      hand: [
        makeHandCard(1, "p1-hand-a", "OP02-001"),
        makeHandCard(1, "p1-hand-b", "OP02-002"),
      ],
    };

    for (const bottomPlayerIndex of [0, 1] as const) {
      renderComposition(bottomPlayerIndex, {
        me: player0,
        opp: player1,
        myIndex: null,
      });

      const bottomHand = renderer!.root.findByProps({
        "data-hand-zone-key": "p-hand",
      });
      const topHand = renderer!.root.findByProps({
        "data-hand-zone-key": "o-hand",
      });
      const expectedBottom = bottomPlayerIndex === 0 ? player0 : player1;
      const expectedTop = bottomPlayerIndex === 0 ? player1 : player0;

      expect(bottomHand.props["data-hand-card-ids"]).toBe(
        expectedBottom.hand.map((card) => card.cardId).join(","),
      );
      expect(bottomHand.props["data-hand-instance-ids"]).toBe(
        expectedBottom.hand.map((card) => card.instanceId).join(","),
      );
      expect(topHand.props["data-hand-card-ids"]).toBe(
        expectedTop.hand.map((card) => card.cardId).join(","),
      );
      expect(topHand.props["data-hand-instance-ids"]).toBe(
        expectedTop.hand.map((card) => card.instanceId).join(","),
      );
      expect(bottomHand.props["data-hand-drag-enabled"]).toBe("false");
      expect(topHand.props["data-hand-drag-enabled"]).toBe("false");

      act(() => renderer?.unmount());
      renderer = null;
    }
  });

  it("preserves the seated player real/hidden hand projection", () => {
    const player0 = {
      ...players[0],
      hand: [makeHandCard(0, "p0-hand", "OP01-001")],
    };
    const player1 = {
      ...players[1],
      hand: [makeHandCard(1, "hidden-1-hand-0", "hidden")],
    };

    renderComposition(0, {
      me: player0,
      opp: player1,
      myIndex: 0,
      interactionMode: "full",
    });

    expect(
      renderer!.root.findByProps({ "data-hand-zone-key": "p-hand" }).props[
        "data-hand-card-ids"
      ],
    ).toBe("OP01-001");
    expect(
      renderer!.root.findByProps({ "data-hand-zone-key": "o-hand" }).props[
        "data-hand-card-ids"
      ],
    ).toBe("hidden");
  });

  it("preserves every ordinary affordance in full interaction mode", () => {
    renderComposition(0, { interactionMode: "full", canUndo: true });

    expect(
      renderer!.root.findByProps({ "data-testid": "turn-controls" }).props,
    ).toMatchObject({ "data-can-end-phase": "true" });
    expect(
      renderer!.root.findByProps({ "data-testid": "navbar-undo-probe" }).props,
    ).toMatchObject({ "data-can-undo": "true" });
    expect(
      renderer!.root.findByProps({ "data-testid": "player-field" }).props,
    ).toMatchObject({
      "data-can-interact": "true",
      "data-can-activate-main": "true",
      "data-can-drag-counter": "true",
      "data-in-block-step": "true",
    });
  });

  it("locks hand drags, attacks and Counter drags while a prompt is open (OPT-1112)", () => {
    renderComposition(0, {
      interactionMode: "full",
      activePrompt: {
        promptType: "OPTIONAL_EFFECT",
        effectDescription: "[On Play] You may draw 1 card.",
        cards: [],
      },
      activePromptId: "prompt-1",
    });

    expect(
      renderer!.root.findByProps({ "data-testid": "player-field" }).props,
    ).toMatchObject({
      "data-can-interact": "false",
      "data-can-activate-main": "false",
      "data-can-drag-counter": "false",
    });
    expect(
      renderer!.root.findByProps({ "data-hand-zone-key": "p-hand" }).props[
        "data-hand-drag-enabled"
      ],
    ).toBe("false");
  });

  it("routes Concede through the spectator dispatch guard", () => {
    const onAction = vi.fn();
    renderComposition(0, { onAction });

    act(() => {
      renderer!.root
        .findByProps({ "data-testid": "navbar-concede-probe" })
        .props.onClick();
    });

    expect(onAction).not.toHaveBeenCalled();
  });

  it("preserves Concede dispatch in full interaction mode", () => {
    const onAction = vi.fn();
    renderComposition(0, { interactionMode: "full", onAction });

    act(() => {
      renderer!.root
        .findByProps({ "data-testid": "navbar-concede-probe" })
        .props.onClick();
    });

    expect(onAction).toHaveBeenCalledWith({ type: "CONCEDE" });
  });

  it("blocks the spectator prompt modal at the board routing choke point", () => {
    const onAction = vi.fn();
    renderComposition(0, {
      onAction,
      canUndo: true,
      activePrompt: {
        promptType: "OPTIONAL_EFFECT",
        effectDescription: "Use the optional effect?",
      },
    });

    expect(
      renderer!.root.findByProps({ "data-testid": "turn-controls" }).props,
    ).toMatchObject({ "data-active-prompt": "none" });
    expect(
      renderer!.root.findByProps({ "data-testid": "navbar-undo-probe" }).props,
    ).toMatchObject({ "data-can-undo": "false" });
    expect(
      renderer!.root.findAllByProps({ "data-testid": "board-modals" }),
    ).toHaveLength(0);
    expect(
      renderer!.root.findAllByProps({ "data-testid": "spotlight-overlay" }),
    ).toHaveLength(0);
    expect(
      renderer!.root.findAllByProps({ "data-testid": "board-drag-overlay" }),
    ).toHaveLength(0);

    act(() => {
      renderer!.root.findByProps({ "data-testid": "turn-controls" }).props.onClick();
    });
    expect(onAction).not.toHaveBeenCalled();
  });

  it("keeps response-only sandbox prompts available while suppressing non-prompt affordances", () => {
    const onAction = vi.fn();
    renderComposition(0, {
      interactionMode: "responseOnly",
      onAction,
      canUndo: true,
      activePrompt: {
        promptType: "OPTIONAL_EFFECT",
        effectDescription: "Use the optional effect?",
      },
    });

    expect(
      renderer!.root.findByProps({ "data-testid": "turn-controls" }).props,
    ).toMatchObject({ "data-active-prompt": "OPTIONAL_EFFECT" });
    expect(
      renderer!.root.findByProps({ "data-testid": "navbar-undo-probe" }).props,
    ).toMatchObject({ "data-can-undo": "false" });
    expect(
      renderer!.root.findByProps({ "data-testid": "board-modals" }).props[
        "data-active-prompt"
      ],
    ).toBe("OPTIONAL_EFFECT");
    expect(
      renderer!.root.findAllByProps({ "data-testid": "spotlight-overlay" }),
    ).toHaveLength(1);
    expect(
      renderer!.root.findAllByProps({ "data-testid": "board-drag-overlay" }),
    ).toHaveLength(1);

    act(() => {
      renderer!.root.findByProps({ "data-testid": "turn-controls" }).props.onClick();
    });
    expect(onAction).toHaveBeenCalledWith({ type: "PASS" });
  });
});

describe("BoardLayout Block Step with an in-place target prompt (OPT-897)", () => {
  const inPlaceTargetPrompt = {
    promptType: "SELECT_TARGET" as const,
    cards: [players[1].characters[0]!],
    validTargets: ["player-1-character"],
    effectDescription: "Choose up to 1 of your opponent's Characters.",
    countMin: 0,
    countMax: 1,
    ctaLabel: "Confirm",
  };

  function blockStepProps() {
    return {
      controls: renderer!.root.findByProps({ "data-testid": "turn-controls" }).props,
      field: renderer!.root.findByProps({ "data-testid": "player-field" })
        .props,
    };
  }

  it("hides the Block Step while the target prompt is pending and restores it after it resolves", () => {
    renderComposition(0, {
      interactionMode: "full",
      activePrompt: inPlaceTargetPrompt,
    });

    const pending = blockStepProps();
    expect(pending.controls["data-active-prompt"]).toBe("SELECT_TARGET");
    expect(pending.field["data-in-block-step"]).toBe("false");
    expect(
      renderer!.root.findAllByProps({ "data-testid": "battle-step-modal" }),
    ).toHaveLength(0);

    act(() => {
      renderer!.update(
        React.createElement(BoardLayout, {
          ...baseProps,
          interactionMode: "full",
          activePrompt: null,
          bottomPlayerIndex: 0,
        }),
      );
    });

    const resolved = blockStepProps();
    expect(resolved.controls["data-active-prompt"]).toBe("none");
    expect(resolved.field["data-in-block-step"]).toBe("true");
  });

  it("holds both fields' arriving cards hidden until their flights land (OPT-1054)", () => {
    const flight = (instanceId: string, toZoneKey: string, fromZoneKey: string) => ({
      id: `ct-${instanceId}`,
      cardId: "OP01-001",
      instanceId,
      fromZoneKey,
      toZoneKey,
      playerIndex: 0,
      startedAt: Date.now(),
    });
    pinnedTransitions.current = [
      flight("player-0-character", "p-char-1", "p-hand"),
      flight("player-1-character", "o-char-1", "o-hand"),
    ];
    renderComposition(0);
    const bottomField = renderer!.root.findByProps({ "data-testid": "player-field" });
    expect(bottomField.props["data-arriving"]).toBe(
      "player-0-character,player-1-character",
    );
    const top = renderer!.root.findAllByProps({ "data-field": "top" });
    const pending = Object.fromEntries(
      top.map((node) => [node.props["data-instance-id"], node.props["data-arrival-pending"]]),
    );
    expect(pending).toEqual({
      "player-1-character": "true",
      "player-1-leader": "false",
    });
  });
});

describe("BoardLayout Block Step in the effect modal (OPT-1095)", () => {
  const battle = {
    battleId: "battle-1",
    attackerInstanceId: "player-1-character",
    targetInstanceId: "player-0-leader",
    attackerPower: 6000,
    defenderPower: 5000,
    counterPowerAdded: 0,
    blockerActivated: false,
  };
  const battleInfo = {
    attackerName: "Attacker",
    attackerPower: 6000,
    defenderName: "Defender",
    defenderPower: 5000,
    counterPowerAdded: 0,
    battleSubPhase: "BLOCK_STEP",
  };

  function modal() {
    return renderer!.root.findByProps({ "data-testid": "battle-step-modal" })
      .props;
  }

  it("gives the defender Block Step copy, Pass, and Confirm once a Blocker is staged", () => {
    const onAction = vi.fn();
    battleStateOverride.current = {
      battle,
      battleInfo,
      inBattle: true,
      isDefender: true,
      inBlockStep: true,
      selectedBlockerId: "player-0-character",
    };
    renderComposition(0, {
      interactionMode: "full",
      battlePhase: "BLOCK_STEP",
      onAction,
    });

    expect(modal()).toMatchObject({
      "data-kind": "BLOCK_STEP",
      "data-role": "defender",
      "data-headline": "Block with a [Blocker] Character?",
      "data-waiting": "false",
      "data-can-confirm": "true",
      "data-can-pass": "true",
    });
    expect(
      renderer!.root.findByProps({ "data-testid": "opponent-hand-strip" })
        .props["data-hidden"],
    ).toBe("true");

    act(() => modal().onConfirm());
    expect(onAction).toHaveBeenCalledWith({
      type: "DECLARE_BLOCKER",
      blockerInstanceId: "player-0-character",
    });
    act(() => modal().onPass());
    expect(onAction).toHaveBeenCalledWith({ type: "PASS" });
  });

  it("keeps Confirm disabled until a Blocker is staged", () => {
    battleStateOverride.current = {
      battle,
      battleInfo,
      inBattle: true,
      isDefender: true,
      inBlockStep: true,
    };
    renderComposition(0, { interactionMode: "full", battlePhase: "BLOCK_STEP" });
    expect(modal()["data-can-confirm"]).toBe("false");
  });

  it("shows the attacker the waiting view", () => {
    battleStateOverride.current = {
      battle,
      battleInfo,
      inBattle: true,
      isDefender: false,
      inBlockStep: false,
    };
    renderComposition(0, {
      interactionMode: "full",
      battlePhase: "BLOCK_STEP",
      isMyTurn: true,
    });
    expect(modal()).toMatchObject({
      "data-role": "attacker",
      "data-headline": "Opponent is choosing",
      "data-waiting": "true",
    });
  });
});

describe("BoardLayout Counter Step in the effect modal (OPT-1099)", () => {
  const battle = {
    battleId: "battle-2",
    attackerInstanceId: "player-1-character",
    targetInstanceId: "player-0-leader",
    attackerPower: 6000,
    defenderPower: 5000,
    counterPowerAdded: 0,
    blockerActivated: false,
  };

  it("gives the defender the Counter Step home state with Pass", () => {
    const onAction = vi.fn();
    battleStateOverride.current = {
      battle,
      inBattle: true,
      isDefender: true,
      inBlockStep: false,
      canDragCounter: true,
      canPass: true,
    };
    renderComposition(0, {
      interactionMode: "full",
      battlePhase: "COUNTER_STEP",
      onAction,
    });
    const modal = renderer!.root.findByProps({
      "data-testid": "battle-step-modal",
    }).props;
    expect(modal).toMatchObject({
      "data-kind": "COUNTER_STEP",
      "data-role": "defender",
      "data-headline": "Play Counter cards or pass",
      "data-can-confirm": "false",
      "data-can-pass": "true",
    });
    act(() => modal.onPass());
    expect(onAction).toHaveBeenCalledWith({ type: "PASS" });
  });
});

describe("BoardLayout battle line from the worker preview (OPT-1102)", () => {
  const battle = {
    battleId: "battle-3",
    attackerInstanceId: "player-1-character",
    targetInstanceId: "player-0-leader",
    attackerPower: 6000,
    defenderPower: 5000,
    counterPowerAdded: 0,
    blockerActivated: false,
  };
  const battlePreview = {
    battleId: "battle-3",
    step: "COUNTER_STEP" as const,
    attacker: {
      instanceId: "player-1-character",
      cardId: "OP01-001",
      controller: 1 as const,
      basePower: 5000,
      power: 6000,
      powerChanges: [{ sourceCardId: null, kind: "DON" as const, amount: 1000 }],
      powerChangeTotal: 1000,
    },
    target: {
      instanceId: "player-0-leader",
      cardId: "OP01-001",
      controller: 0 as const,
      basePower: 5000,
      power: 5000,
      powerChanges: [],
      powerChangeTotal: 0,
    },
    outcome: { kind: "TAKE_DAMAGE" as const, damage: 1 as const },
  };

  it("gives the defender the worker's powers and outcome badge", () => {
    battleStateOverride.current = {
      battle,
      battleInfo: {
        attackerName: "?",
        attackerPower: 6000,
        defenderName: "?",
        defenderPower: 5000,
      },
      inBattle: true,
      isDefender: true,
      inBlockStep: false,
      canDragCounter: true,
      canPass: true,
    };
    renderComposition(0, {
      interactionMode: "full",
      battlePhase: "COUNTER_STEP",
      battlePreview,
    });
    const line = renderer!.root.findByProps({
      "data-testid": "battle-step-modal",
    }).props.battleLine;
    expect(line.attacker).toMatchObject({ power: 6000, basePower: 5000, total: "Total: +1,000" });
    expect(line.outcome).toEqual({ text: "You take 1 damage", tone: "harm" });
  });

  it("falls back to names and powers when the preview is for another battle", () => {
    battleStateOverride.current = {
      battle,
      battleInfo: {
        attackerName: "Attacker",
        attackerPower: 6000,
        defenderName: "Target",
        defenderPower: 5000,
      },
      inBattle: true,
      isDefender: true,
      inBlockStep: false,
      canDragCounter: true,
      canPass: true,
    };
    renderComposition(0, {
      interactionMode: "full",
      battlePhase: "COUNTER_STEP",
      battlePreview: { ...battlePreview, battleId: "old" },
    });
    const line = renderer!.root.findByProps({
      "data-testid": "battle-step-modal",
    }).props.battleLine;
    expect(line.attacker).toMatchObject({ name: "Attacker", power: 6000 });
    expect(line.outcome).toBeNull();
  });
});
