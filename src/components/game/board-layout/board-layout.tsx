"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ActiveEffect,
  ActiveProhibition,
  BattlePreview,
  BoardEffectSummary,
  CardDb,
  CardInstance,
  EffectAvailability,
  GameAction,
  GameEvent,
  GameState,
  PlayerState,
  PromptOptions,
  TurnState,
  UndoView,
} from "@shared/game-types";
import { DndContext, MeasuringStrategy } from "@dnd-kit/core";
import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { pickScrimFade } from "@/lib/motion";
import { TooltipProvider } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
  HAND_CARD_H,
  FIELD_W,
  BOARD_CONTENT_H,
  MID_ZONE_H,
  EFFECT_MODAL_FIELD_OFFSET_Y,
} from "./constants";
import {
  boardZoneKey,
  midTop,
  computeBoardScaling,
  resolveBoardComposition,
} from "./board-geometry";
import { boardCollisionDetection } from "./board-collision";
import { useHandOrder } from "@/hooks/use-hand-order";
import { useBattleState } from "./use-battle-state";
import { BoardModals } from "./board-modals";
import { HandLayer } from "./hand-layer";
import { fieldArrivingInstanceIds } from "@/lib/game/card-motion";
import { grantsStageCounter } from "@/lib/game/counter-eligibility";
import { TurnControls, turnSides } from "./turn-controls";
import { TurnVignette } from "./turn-vignette";
import { Playmat } from "./playmat";
import { BoardBackdrop } from "./board-backdrop";
import { CardAnimationLayer } from "./card-animation-layer";
import { BoardNavbar } from "./board-navbar";
import { OpponentField } from "./opponent-field";
import { PlayerField } from "./player-field";
import {
  ZonePositionProvider,
  useZonePosition,
} from "@/contexts/zone-position-context";
import { ActiveEffectsProvider } from "@/contexts/active-effects-context";
import { EffectAvailabilityProvider } from "@/contexts/effect-availability-context";
import {
  InteractionModeProvider,
  type InteractionMode,
} from "./interaction-mode";
import {
  receivedHandsByPlayerIndex,
  useCardTransitions,
} from "@/hooks/use-card-transitions";
import { useCounterPulse } from "@/hooks/use-counter-pulse";
import { useCombatVictoryPulse } from "@/hooks/use-combat-victory-pulse";
import { useTriggerActivatedPulse } from "@/hooks/use-trigger-activated-pulse";
import { useLifeDamagePulse } from "@/hooks/use-life-damage-pulse";
import {
  usePowerModifiedPulse,
  type PowerModPulse,
} from "@/hooks/use-power-modified-pulse";
import { useEffectsNegatedPulse } from "@/hooks/use-effects-negated-pulse";
import { useAttackRedirectedPulse } from "@/hooks/use-attack-redirected-pulse";
import { useLifeScriedPulse } from "@/hooks/use-life-scried-pulse";
import { useDeckShuffledPulse } from "@/hooks/use-deck-shuffled-pulse";
import { useHandAnimationState } from "@/hooks/use-hand-animation-state";
import type { AcceptedGameUpdate, ActionRejection } from "@/hooks/use-game-ws";
import { ActionFeedbackProvider } from "./action-feedback";
import { useCardSpotlight } from "@/hooks/use-card-spotlight";
import { useEventPlayback } from "@/hooks/use-event-playback";
import { useBoardTheme } from "@/hooks/use-board-theme";
import { matImageUrl } from "@/lib/board-theme/resolve";
import { useDeckLook } from "@/hooks/use-deck-look";
import { collectDeckLooks, indexDeckLooks } from "@/lib/game/deck-look";
import { DeckLookFan } from "./deck-look-fan";
import { useOptionChoice } from "./use-option-choice";
import { useEffectRow } from "./use-effect-row";
import { OptionCards } from "../effect-modal/option-cards";
import { EffectRow } from "../effect-modal/effect-row";
import { pileZoneOf, type EffectRowTile } from "@/lib/game/trigger-order";
import { MatchStats } from "./match-stats";
import { EffectDiamonds } from "./effect-diamonds";
import { useRefreshWave } from "@/hooks/use-refresh-wave";
import { SpotlightOverlay } from "../spotlight-overlay";
import { useBoardDragState } from "./use-board-drag-state";
import { BoardDragOverlay } from "./board-drag-overlay";

// Battle effects (OPT-1172..1174) load with the game page, off the first
// paint's critical path.
const BattleFxLayer = dynamic(() => import("./battle-fx-layer"), {
  ssr: false,
});
const AmbientLayer = dynamic(() => import("./ambient-layer"), { ssr: false });
import { useBoardModalRouting } from "./use-board-modal-routing";
import { mergeDonCountAdjustments } from "./don-count-adjustments";
import { BoardEffectModal } from "../effect-modal/board-effect-modal";
import { WaitingEffectModal } from "../effect-modal/waiting-effect-modal";
import {
  waitingPromptKey,
  type WaitingPromptView,
} from "@/lib/game/waiting-prompt";
import { isPromptAnsweredByDrag } from "@/lib/game/prompt-commit";
import { giveDonDrag } from "@/lib/game/give-don-drag";
import { usesEffectModal } from "@/lib/game/effect-modal";
import { matchPickLook } from "@/lib/game/hidden-zone-pick";
import {
  collectVisiblePickCards,
  type TargetCardSelectionState,
} from "@/lib/game/target-selection";
import { useHiddenZonePick } from "./use-hidden-zone-pick";
import { HiddenZonePickFan } from "./hidden-zone-pick-fan";
import { MulliganFan } from "./mulligan-fan";
import { useMulliganFan } from "./use-mulligan-fan";
import { MulliganModal } from "../effect-modal/mulligan-modal";
import { mulliganViewOf } from "@/lib/game/mulligan-motion";
import { HiddenZonePickGrid } from "./hidden-zone-pick-grid";
import { boardZonePrefix } from "./board-geometry";
import { BattleStepModal } from "../effect-modal/battle-step-modal";
import { PromptModalPresence } from "../effect-modal/prompt-modal-presence";
import {
  battleStepView,
  isBattleStepKind,
  isBattleStepPrompt,
  type BattleStepView,
} from "@/lib/game/battle-step";
import {
  answersCounterEventPick,
  counterEventTargetsOwnCard,
  counterUsability,
  counterNeedsTarget,
  ownCounterTargets,
  type CounterEventTarget,
} from "@/lib/game/counter-step";
import { useCounterStep } from "./use-counter-step";
import { interruptDrop, type PendingDrop } from "@/lib/game/interruption-drop";
import {
  battleLineModel,
  counterDragTag,
  plainBattleLine,
  type BattleLineModel,
} from "@/lib/game/battle-line";
import {
  HeldDropCard,
  InterruptionDialog,
  placeHeldCard,
  type HeldCardPlace,
} from "./interruption-dialog";
import {
  UndoNavButton,
  incomingUndoRequest,
  resolveUndoButton,
} from "./undo-controls";

// Transient pulse hooks intentionally produce no pulses under reduced motion,
// but their empty collections can be recreated on a parent render. Reuse one
// bundle so those no-op values do not pierce the field memo boundaries.
const EMPTY_FIELD_PULSE_PROPS = {
  winnerPulseIds: new Set<string>(),
  powerModPulses: new Map<string, PowerModPulse>(),
  effectsNegatedPulses: new Map<string, string>(),
  attackRedirectedPulses: new Map<string, number>(),
};

export interface BoardLayoutProps {
  me: PlayerState | null;
  opp: PlayerState | null;
  myIndex: 0 | 1 | null;
  /** Engine player index whose field is anchored to the bottom edge. */
  bottomPlayerIndex: 0 | 1;
  turn: TurnState | null;
  cardDb: CardDb;
  isMyTurn: boolean;
  battlePhase: string | null;
  connectionStatus: string;
  eventLog: GameEvent[];
  activeEffects: ActiveEffect[];
  prohibitions?: ActiveProhibition[];
  /** Server-built buff/debuff list for the diamonds (OPT-1074, OPT-1088). */
  boardEffects?: BoardEffectSummary[];
  /** Server-built battle line values: powers, changes, outcome (OPT-1077, OPT-1102). */
  battlePreview?: BattlePreview | null;
  effectAvailability?: Record<string, EffectAvailability[]>;
  activePrompt: PromptOptions | null;
  activePromptId: string | null;
  onAction: (action: GameAction) => void;
  onLeave: () => void;
  matchClosed: boolean;
  leavingGame?: boolean;
  canUndo: boolean;
  /** OPT-1179: this player's undo view; absent from older workers. */
  undo?: UndoView | null;
  actionRejection?: ActionRejection | null;
  acceptedUpdate?: AcceptedGameUpdate | null;
  promptRespondingPlayer?: 0 | 1 | null;
  /** The waiting player's view of the opponent's prompt, as the worker sent
   * it (Prompt Spec §10, OPT-1076). Absent for the responding player. */
  waitingPrompt?: WaitingPromptView | null;
  /** Pregame state. During MULLIGAN_DECISIONS the opening hand shows in the
   *  board-center fan (2026-12-11 mulligan redesign). */
  pregame?: GameState["pregame"];
  /** Suppresses board-driven user input. Default `"full"` (production game).
   *  `"spectator"` is fully read-only. `"responseOnly"` is sandbox-only and
   *  leaves prompt responses usable while suppressing ordinary board input. */
  interactionMode?: InteractionMode;
  /** Design-canvas size supplied by the parent `<ScaledBoard>` (via `<Board>`).
   *  BoardLayout authors against this canvas; `<ScaledBoard>` owns the
   *  viewport-fit transform on top. Required — BoardLayout must be rendered
   *  inside a `<ScaledBoard>`. */
  viewportSize: { width: number; height: number };
  /** Scale factor applied by the ancestor `<ScaledBoard>` transform. The
   *  dnd-kit `<DragOverlay>` portals to `document.body`, escaping that
   *  ancestor transform — so to render dragged cards at the same on-screen
   *  size as on-board cards, the overlay multiplies its inner `boardScale`
   *  by this value. */
  outerScale: number;
}

export function BoardLayout(props: BoardLayoutProps) {
  const interactionMode = props.interactionMode ?? "full";
  return (
    <ZonePositionProvider>
      <ActiveEffectsProvider value={props.activeEffects}>
        <EffectAvailabilityProvider
          effectAvailability={props.effectAvailability}
        >
          <ActionFeedbackProvider rejection={props.actionRejection ?? null}>
            <InteractionModeProvider value={interactionMode}>
              <BoardLayoutInner {...props} interactionMode={interactionMode} />
            </InteractionModeProvider>
          </ActionFeedbackProvider>
        </EffectAvailabilityProvider>
      </ActiveEffectsProvider>
    </ZonePositionProvider>
  );
}

const noopEffect = () => {};
const EMPTY_HAND: CardInstance[] = [];
const noopPin = () => {};

function BoardLayoutInner({
  me,
  opp,
  myIndex,
  bottomPlayerIndex,
  turn,
  cardDb,
  isMyTurn,
  battlePhase,
  connectionStatus,
  eventLog,
  prohibitions = [],
  boardEffects,
  battlePreview = null,
  activePrompt,
  activePromptId,
  actionRejection = null,
  acceptedUpdate = null,
  promptRespondingPlayer = null,
  waitingPrompt = null,
  pregame = null,
  onAction,
  onLeave,
  matchClosed,
  leavingGame,
  canUndo,
  undo = null,
  interactionMode = "full",
  viewportSize,
  outerScale,
}: BoardLayoutProps & { interactionMode?: InteractionMode }) {
  const boardInputEnabled = interactionMode === "full";
  const spectatorMode = interactionMode === "spectator";
  const interactiveBoardOverlaysEnabled = !spectatorMode;
  const dndDisabled = !boardInputEnabled;
  const zoneRegistry = useZonePosition();
  const viewport = viewportSize;
  const composition = resolveBoardComposition(
    me,
    opp,
    myIndex,
    bottomPlayerIndex
  );
  const bottomPlayer = composition.bottom;
  const topPlayer = composition.top;
  const topPlayerIndex = composition.topPlayerIndex;
  const spotlight = useCardSpotlight({
    eventLog,
    acceptedUpdate,
    myIndex,
    promptRespondingPlayer,
  });
  // OPT-1040: prompts and board input wait for the update's effects to play.
  const effectsPlaying = useEventPlayback(eventLog);
  const boardTheme = useBoardTheme();
  const boardBlocked = spotlight.isBlockingPrompt || effectsPlaying;
  // OPT-1179: Undo in the top bar and the opponent's request (UNDO-SPEC §5, §6).
  const undoButtonFull = resolveUndoButton(undo, canUndo, myIndex);
  const undoButton =
    !boardInputEnabled || (undoButtonFull?.kind !== "withdraw" && boardBlocked)
      ? null
      : undoButtonFull;
  const incomingUndo =
    interactionMode === "spectator" ? null : incomingUndoRequest(undo, myIndex);
  const dispatchBoardAction = useCallback(
    (action: GameAction) => {
      if (!spectatorMode && !boardBlocked) onAction(action);
    },
    [onAction, spectatorMode, boardBlocked]
  );
  // A Counter Event dropped on one of your cards answers its own "up to 1 of
  // your Leader or Character" pick (Prompt Spec §7.3), so that prompt is
  // answered here and never shows. The drop is remembered for its battle only.
  const [counterEventTarget, setCounterEventTarget] = useState<
    (CounterEventTarget & { battleId: string }) | null
  >(null);
  const autoAnsweredPrompt =
    !!counterEventTarget &&
    turn?.battle?.battleId === counterEventTarget.battleId &&
    answersCounterEventPick(activePrompt, counterEventTarget);
  useEffect(() => {
    if (!autoAnsweredPrompt || !counterEventTarget) return;
    // The reply is the prompt's answer; clearing the remembered drop with it
    // keeps it single-shot.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCounterEventTarget(null);
    onAction({
      type: "SELECT_TARGET",
      selectedInstanceIds: [counterEventTarget.targetInstanceId],
    });
  }, [autoAnsweredPrompt, counterEventTarget, onAction]);
  const modalRouting = useBoardModalRouting({
    activePrompt: autoAnsweredPrompt ? null : activePrompt,
    activePromptId,
    promptBlocked: !interactiveBoardOverlaysEnabled || boardBlocked,
    me,
    opp,
    cardDb,
    onAction: dispatchBoardAction,
  });
  const boardPrompt = modalRouting.prompt;
  // The opening hand: the fan in the board center, Keep or Mulligan in the
  // top-center modal (2026-12-11). The answer goes straight to the server:
  // a shuffle playing on the board must not swallow it.
  const mulliganFan = useMulliganFan({
    view: interactiveBoardOverlaysEnabled
      ? mulliganViewOf({ pregame, activePrompt, myIndex })
      : null,
    hand:
      composition.bottomOwner === "me"
        ? (bottomPlayer?.hand ?? EMPTY_HAND)
        : EMPTY_HAND,
    promptId: activePromptId,
    onAction,
  });
  // OPT-1093: picks from a hidden zone (deck, Life, trash, the opponent's
  // face-down hand) open in the board center, with the modal holding the
  // copy and buttons (Prompt Spec §6.2).
  const visiblePickIds = useMemo(
    () =>
      new Set(collectVisiblePickCards(me, opp).map((card) => card.instanceId)),
    [me, opp]
  );
  // OPT-1056: "look at the top N" fans its cards out at board center.
  const deckLooks = useMemo(() => collectDeckLooks(eventLog), [eventLog]);
  const hiddenPick = useHiddenZonePick({
    prompt: interactiveBoardOverlaysEnabled ? boardPrompt : null,
    visibleIds: visiblePickIds,
    cardDb,
    onAction: dispatchBoardAction,
    viewerIndex: myIndex,
    looks: deckLooks,
  });
  // More than 7 cards open in the grid (OPT-1097). A grid has no order
  // step, so an arrange prompt that orders its rest keeps the dialog.
  const centerPick =
    hiddenPick &&
    (hiddenPick.pick.layout === "fan" || !hiddenPick.pick.ordersRest)
      ? hiddenPick
      : null;
  const pickActive = modalRouting.targetSelectionActive || !!centerPick;
  // The top-center effect modal (Prompt Spec §2) takes the prompt types that
  // have moved into it; the opponent's hand strip is hidden while it is open.
  // A SELECT_TARGET whose candidates all sit on the field is picked on the
  // board, with the modal holding the copy and buttons (§6.1).
  // "Activate an effect?" row (OPT-1096). Its follow-up "Activate this
  // effect?" for a card picked from the row is answered for the player.
  const effectRow = useEffectRow({
    prompt: interactiveBoardOverlaysEnabled ? boardPrompt : null,
    promptKey: activePromptId,
    blocked: boardBlocked,
    cardDb,
    onAction: dispatchBoardAction,
  });
  const effectModalPrompt =
    interactiveBoardOverlaysEnabled &&
    !effectRow.suppressPrompt &&
    (usesEffectModal(boardPrompt) ||
      modalRouting.targetSelectionActive ||
      modalRouting.donPickActive ||
      modalRouting.donMoveActive ||
      !!centerPick)
      ? boardPrompt
      : null;
  // Source cards out in the row stay hidden in their slots (no stand-in).
  const [rowOutIds, setRowOutIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const departRowTile = useCallback((tile: EffectRowTile) => {
    const id = tile.instanceId;
    if (!id) return;
    setRowOutIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);
  const returnRowTile = useCallback((tile: EffectRowTile) => {
    const id = tile.instanceId;
    if (!id) return;
    setRowOutIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);
  const rowTileSource = useCallback(
    (tile: EffectRowTile): DOMRect | null => {
      if (tile.instanceId) {
        const zone = zoneRegistry.getCardZone(tile.instanceId);
        const rect = zone ? zoneRegistry.getRect(zone) : null;
        if (rect) return rect;
      }
      const pile = pileZoneOf(tile.zone);
      const seat = myIndex ?? bottomPlayerIndex;
      return pile
        ? zoneRegistry.getRect(boardZoneKey(seat, bottomPlayerIndex, pile))
        : null;
    },
    [zoneRegistry, myIndex, bottomPlayerIndex]
  );
  // "Choose one" option cards in the board center (OPT-1094); the modal
  // holds the headline and, for a cost choice, Confirm and Reset.
  const optionChoice = useOptionChoice(
    effectModalPrompt,
    activePromptId,
    dispatchBoardAction
  );
  const targetPick = modalRouting.targetSelection.model
    ? {
        selectedCount: modalRouting.targetSelection.model.selectedCount,
        canConfirm: modalRouting.targetSelection.model.canConfirm,
        confirm: modalRouting.targetSelection.confirm,
        skip: modalRouting.targetSelection.skip,
        clear: modalRouting.targetSelection.clear,
        aggregateTotal: modalRouting.targetSelection.model.aggregateTotal,
      }
    : null;
  const { donPick } = modalRouting;
  const stagedDonPick =
    donPick.spec && donPick.model
      ? {
          selectedCount: donPick.model.selectedCount,
          canConfirm: donPick.model.canConfirm,
          confirm: donPick.confirm,
          skip: donPick.skip,
          clear: donPick.clear,
          headline: donPick.spec.headline,
          helper: donPick.spec.helper,
          countMin: donPick.spec.countMin,
          countMax: donPick.spec.countMax,
          skippable: donPick.spec.skippable,
        }
      : null;
  // "Look at board" lifts the pick highlights so the board reads plainly;
  // the staged pick is kept and comes back with the prompt. A DON!! pick
  // shares the map: DON!! ids never collide with card ids.
  const { donMove } = modalRouting;
  const donMoveActive = modalRouting.donMoveActive;
  const stagedDonMove =
    donMoveActive && donMove.prompt && donMove.model
      ? {
          step: donMove.state.step,
          selectedCount: donMove.model.selectedCount,
          canConfirm: donMove.model.canConfirm,
          confirm: donMove.confirm,
          skip: donMove.skip,
          back: donMove.back,
          clear: donMove.clear,
        }
      : null;
  // OPT-1100: a two-zone pick also offers hand or field cards in place,
  // under the same limit as its fan or grid (Prompt Spec §6.3).
  const placePick = centerPick?.placeById ? centerPick : null;
  const promptSelectionById = modalRouting.isPromptHidden
    ? undefined
    : placePick?.placeById
      ? placePick.placeById
      : donMoveActive
        ? donMove.model?.byId
        : (donPick.model?.byId ?? modalRouting.targetSelection.model?.byId);
  const { toggle: toggleTarget } = modalRouting.targetSelection;
  const { toggle: toggleDon } = donPick;
  const { toggle: toggleDonMove } = donMove;
  const donPickActive = modalRouting.donPickActive;
  const togglePlace = placePick?.toggle ?? null;
  const onTargetToggle = useCallback(
    (instanceId: string) =>
      togglePlace
        ? togglePlace(instanceId)
        : donMoveActive
          ? toggleDonMove(instanceId)
          : donPickActive
            ? toggleDon(instanceId)
            : toggleTarget(instanceId),
    [
      donMoveActive,
      donPickActive,
      toggleDon,
      toggleDonMove,
      togglePlace,
      toggleTarget,
    ]
  );
  // Step 2 of a move previews the staged DON!! under the chosen Character.
  const previewDonCountByCard = modalRouting.isPromptHidden
    ? undefined
    : donMove.model?.previewByCard;

  // Drag a single given DON!! onto a recipient (OPT-1107): offered only
  // while one DON!! and one recipient answer the move.
  const { drop: dropDonMove, dragAllowed: donMoveDragAllowed } = donMove;
  // `donMoveDragEnabled` is the prompt-answering drag: any board-input lock
  // taken while a prompt is open must leave it on (see `isPromptAnswerDrag`).
  const donMoveDragEnabled =
    !spectatorMode &&
    donMoveActive &&
    donMoveDragAllowed &&
    !modalRouting.isPromptHidden;
  const onRedistributeDrop = useCallback(
    (_fromCardId: string, donId: string, toCardId: string) =>
      dropDonMove(donId, toCardId),
    [dropDonMove]
  );

  // Drag a cost-area DON!! onto its recipient when an effect gives one DON!!
  // to one card (OPT-1121, the worker's `giveDon`). Click to stage plus
  // Confirm keeps working; "Look at board" keeps the board locked. Like the
  // given-DON!! move drag, it is a response, so it works where only
  // responses are accepted.
  const giveDrag = useMemo(
    () =>
      !spectatorMode &&
      modalRouting.targetSelectionActive &&
      !modalRouting.isPromptHidden
        ? giveDonDrag(boardPrompt, me)
        : null,
    [
      spectatorMode,
      modalRouting.targetSelectionActive,
      modalRouting.isPromptHidden,
      boardPrompt,
      me,
    ]
  );
  const giveDonDragEnabled = giveDrag !== null && !boardBlocked;
  const onGiveDonDrop = useCallback(
    (toCardId: string) => {
      if (!giveDonDragEnabled || !giveDrag.recipientIds.has(toCardId)) return;
      dispatchBoardAction({
        type: "SELECT_TARGET",
        selectedInstanceIds: [toCardId],
      });
    },
    [giveDonDragEnabled, giveDrag, dispatchBoardAction]
  );

  /* ── Derived state from extracted hooks ───────────────────────────── */

  const { boardScale, boardTop, playerHandTop } = computeBoardScaling(viewport);

  const bs = useBattleState(
    me,
    opp,
    myIndex,
    turn,
    cardDb,
    isMyTurn,
    battlePhase,
    matchClosed
  );
  // Block/Skip and blocker selection yield to a pending in-place SELECT_TARGET
  // (OPT-897): the server only accepts the target response until it resolves.
  const blockStepInputEnabled =
    boardInputEnabled && bs.inBlockStep && !pickActive && !boardBlocked;

  // Block Step and Counter Step answer through the effect modal (Prompt Spec
  // §7). The defender gets Pass + Confirm; the attacker gets the waiting
  // view (§10). An effect prompt raised inside a battle step takes the modal.
  const battleKind = isBattleStepKind(battlePhase) ? battlePhase : null;
  // The worker sends the defender a SELECT_BLOCKER prompt for the Block Step.
  // The Block Step modal answers it (DECLARE_BLOCKER or Pass), so it must not
  // count as an effect prompt that takes the modal's place.
  const effectPrompt = isBattleStepPrompt(boardPrompt) ? null : boardPrompt;
  const battleStep: BattleStepView | null =
    interactiveBoardOverlaysEnabled &&
    battleKind &&
    bs.battle &&
    myIndex !== null &&
    !matchClosed &&
    !effectPrompt &&
    !boardBlocked
      ? bs.isDefender
        ? battleStepView(battleKind, "defender")
        : isMyTurn
          ? battleStepView(battleKind, "attacker")
          : null
      : null;
  // The battle line (§7.4, OPT-1102): the worker's preview when it matches
  // this battle, else names and powers only.
  const livePreview =
    battlePreview && bs.battle && battlePreview.battleId === bs.battle.battleId
      ? battlePreview
      : null;
  const battleLine: BattleLineModel | null = useMemo(() => {
    if (livePreview) return battleLineModel(livePreview, myIndex, cardDb);
    if (!bs.battleInfo) return null;
    return plainBattleLine(
      { name: bs.battleInfo.attackerName, power: bs.battleInfo.attackerPower },
      { name: bs.battleInfo.defenderName, power: bs.battleInfo.defenderPower }
    );
  }, [livePreview, myIndex, cardDb, bs.battleInfo]);
  const battleStepKey = battleStep
    ? `${bs.battle?.battleId ?? ""}:${battleStep.kind}`
    : null;
  const [hiddenBattleStepKey, setHiddenBattleStepKey] = useState<string | null>(
    null
  );
  // While the opponent answers a prompt, the waiting player gets the same
  // modal read-only (§10). Only the worker's waiting view drives it, and the
  // Block or Counter Step modal wins when one is open.
  const waitingView =
    interactiveBoardOverlaysEnabled &&
    !effectModalPrompt &&
    !mulliganFan.modal &&
    !battleStep &&
    waitingPrompt &&
    waitingPrompt.respondingPlayer !== myIndex
      ? waitingPrompt
      : null;
  const waitingKey = waitingView ? waitingPromptKey(waitingView) : null;
  const [hiddenWaitingKey, setHiddenWaitingKey] = useState<string | null>(null);
  const waitingHidden = waitingKey !== null && hiddenWaitingKey === waitingKey;
  const mulliganModal = !effectModalPrompt ? mulliganFan.modal : null;
  const effectModalOpen =
    !!effectModalPrompt || !!waitingView || !!mulliganModal;
  // One key per prompt (OPT-1127): a new key replays the modal's enter.
  // Keep and the redraw share one key, so the modal stays put between them.
  const effectModalKey = effectModalPrompt
    ? `prompt:${activePromptId ?? effectModalPrompt.promptType}`
    : mulliganModal
      ? mulliganModal === "waiting"
        ? "mulligan:waiting"
        : "mulligan"
      : waitingView
        ? `waiting:${waitingKey ?? "view"}`
        : null;
  const battleModalKey =
    !effectModalPrompt && battleStep
      ? `battle:${battleStepKey ?? battleStep.kind}`
      : null;
  // The opponent's hand strip yields to whichever top-center modal is open.
  const topModalOpen = effectModalOpen || !!battleStep;
  const battleStepHidden =
    battleStepKey !== null && hiddenBattleStepKey === battleStepKey;
  const declareSelectedBlocker = () => {
    if (!bs.selectedBlockerId) return;
    dispatchBoardAction({
      type: "DECLARE_BLOCKER",
      blockerInstanceId: bs.selectedBlockerId,
    });
    bs.setSelectedBlockerId(null);
  };

  /* ── Counter Step (Prompt Spec §7.3) ─────────────────────────────── */

  const counterStepActive =
    boardInputEnabled &&
    bs.canDragCounter &&
    !boardBlocked &&
    !boardPrompt &&
    !modalRouting.targetSelectionActive;
  const stageCounterGranted = grantsStageCounter(me, cardDb);
  const defenderActiveDon =
    me?.donCostArea.filter((don) => don.state === "ACTIVE" && !don.attachedTo)
      .length ?? 0;
  const playCounter = useCallback(
    (action: GameAction, options?: { skippedTarget?: boolean }) => {
      if (action.type === "USE_COUNTER_EVENT") {
        const card = me?.hand.find(
          (c) => c.instanceId === action.cardInstanceId
        );
        const data = card ? cardDb[card.cardId] : undefined;
        // No card picked: leave the Event's own target prompt to ask.
        setCounterEventTarget(
          card &&
            bs.battle &&
            !options?.skippedTarget &&
            counterEventTargetsOwnCard(data)
            ? {
                battleId: bs.battle.battleId,
                eventCardId: card.cardId,
                targetInstanceId: action.counterTargetInstanceId,
              }
            : null
        );
      }
      dispatchBoardAction(action);
    },
    [me, cardDb, dispatchBoardAction, bs.battle]
  );
  const counterStep = useCounterStep({
    active: counterStepActive,
    battle: bs.battle,
    me,
    cardDb,
    stageCounterGranted,
  });

  const { orderedHand: playerOrderedHand, reorder: reorderPlayerHand } =
    useHandOrder(me?.hand ?? []);
  const { orderedHand: opponentOrderedHand } = useHandOrder(opp?.hand ?? []);

  const playCounterOrDispatch = useCallback(
    (action: GameAction) => {
      if (
        action.type === "USE_COUNTER_EVENT" ||
        action.type === "USE_COUNTER"
      ) {
        counterStep.reset();
        playCounter(action);
      } else {
        dispatchBoardAction(action);
      }
    },
    [counterStep, playCounter, dispatchBoardAction]
  );
  // A drop the interruption dialog holds until the player answers it
  // (Prompt Spec §2): the card hovers over its target and nothing is sent.
  const [heldDrop, setPendingDrop] = useState<
    (PendingDrop & { place: HeldCardPlace | null }) | null
  >(null);
  const boardRootRef = useRef<HTMLDivElement>(null);
  const dropQuestionsOpen = boardInputEnabled && !boardBlocked && !boardPrompt;
  const handleDropAction = useCallback(
    (action: GameAction) => {
      const pending = interruptDrop(action, me, cardDb, bs.battle);
      if (!pending) {
        playCounterOrDispatch(action);
        return;
      }
      // Nothing to ask while a prompt holds the board: the server would
      // refuse the play anyway, and a stored drop would pop up later.
      if (!dropQuestionsOpen) return;
      const zone = zoneRegistry.getCardZone(pending.targetInstanceId);
      const place = placeHeldCard(
        zone ? zoneRegistry.getRect(zone) : null,
        boardRootRef.current?.getBoundingClientRect() ?? null,
        outerScale,
        computeBoardScaling(viewport).boardScale
      );
      setPendingDrop({ ...pending, place });
    },
    [
      me,
      cardDb,
      bs.battle,
      playCounterOrDispatch,
      zoneRegistry,
      outerScale,
      viewport,
      dropQuestionsOpen,
    ]
  );
  // The board moved on under the dialog (the card left the hand, the target
  // left the field, a prompt or the opponent took over): drop the question.
  const pendingDrop =
    heldDrop &&
    dropQuestionsOpen &&
    interruptDrop(heldDrop.action, me, cardDb, bs.battle)?.targetInstanceId ===
      heldDrop.targetInstanceId
      ? heldDrop
      : null;
  const confirmPendingDrop = useCallback(() => {
    if (!pendingDrop) return;
    setPendingDrop(null);
    playCounterOrDispatch(pendingDrop.action);
  }, [pendingDrop, playCounterOrDispatch]);
  const cancelPendingDrop = useCallback(() => setPendingDrop(null), []);
  // Once the board moves on, the held drop is gone for good: it must not
  // come back when the prompt that hid it closes.
  if (heldDrop && !pendingDrop) setPendingDrop(null);
  const pendingDropCard = pendingDrop
    ? (me?.hand.find(
        (card) => card.instanceId === pendingDrop.cardInstanceId
      ) ?? null)
    : null;
  // While a prompt is open for this player, the board takes only that
  // prompt's answer (OPT-1112): no hand plays, attacks, DON!! gives or
  // Counter drags. "Look at board" keeps the lock. Prompts answered by a drag
  // keep the drag layer on; their own gates decide which drags they offer.
  const promptLocksBoard = !!activePrompt;
  const promptLocksDrag =
    promptLocksBoard && !isPromptAnsweredByDrag(activePrompt);
  const drag = useBoardDragState({
    cardDb,
    battle: bs.battle,
    onAction: handleDropAction,
    onRedistributeDrop,
    onGiveDonDrop,
    onHandReorder: reorderPlayerHand,
    // A prompt response by drag (OPT-1107) is still a response, so it works
    // where only responses are accepted.
    disabled:
      (dndDisabled && !donMoveDragEnabled && !giveDonDragEnabled) ||
      (modalRouting.targetSelectionActive && !giveDonDragEnabled) ||
      promptLocksDrag ||
      modalRouting.donPickActive ||
      (donMoveActive && !donMoveDragEnabled) ||
      boardBlocked ||
      !!pendingDrop,
    boardScale,
    outerScale,
  });

  // While a Counter card is dragged, the board darkens except the cards it
  // can be dropped on (§7.3); the attacked card keeps its brighter ring.
  const counterDrag =
    counterStepActive && drag.activeDrag?.type === "hand-card"
      ? drag.activeDrag.card
      : null;
  const counterDragSelectionById = useMemo(() => {
    if (!counterDrag || !bs.battle) return null;
    const data = cardDb[counterDrag.cardId];
    const usable = counterUsability(counterDrag, data, {
      stageCounterGranted,
      availableDon: defenderActiveDon,
    }).usable;
    if (!usable) return null;
    // Every Counter drops on one of your own cards (a card that is not
    // being attacked is confirmed first, OPT-1101). A Counter Event that
    // names its target takes only that kind (a Leader-only Event lights the
    // Leader alone).
    const droppable = new Set(
      ownCounterTargets(me, counterNeedsTarget(data) ? data : undefined).map(
        (card) => card.instanceId
      )
    );
    const byId = new Map<string, TargetCardSelectionState>();
    for (const player of [me, opp]) {
      if (!player) continue;
      for (const card of [player.leader, ...player.characters]) {
        if (!card) continue;
        byId.set(
          card.instanceId,
          droppable.has(card.instanceId)
            ? { selected: false, eligible: true, disabledReason: null }
            : {
                selected: false,
                eligible: false,
                disabledReason: "Not a Counter target",
              }
        );
      }
    }
    return byId;
  }, [
    counterDrag,
    bs.battle,
    cardDb,
    stageCounterGranted,
    defenderActiveDon,
    me,
    opp,
  ]);
  const baseSelectionById =
    promptSelectionById ??
    counterDragSelectionById ??
    counterStep.targetSelectionById ??
    undefined;
  // The held drop's target wears the selected ring while the dialog asks.
  const targetSelectionById = useMemo(() => {
    if (!pendingDrop) return baseSelectionById;
    const byId = new Map<string, TargetCardSelectionState>(baseSelectionById);
    byId.set(pendingDrop.targetInstanceId, {
      selected: true,
      eligible: false,
      disabledReason: null,
    });
    return byId;
  }, [pendingDrop, baseSelectionById]);
  const handleFieldTargetToggle = counterStep.pickingTarget
    ? counterStep.toggleTarget
    : onTargetToggle;
  // While a given DON!! is held, only its valid recipients light up.
  const { dropTargetsFor: donMoveDropTargetsFor } = donMove;
  const heldDonId =
    donMoveDragEnabled && drag.activeDrag?.type === "redistribute-don"
      ? drag.activeDrag.don.instanceId
      : null;
  const heldGiveDon =
    giveDonDragEnabled && drag.activeDrag?.type === "give-don";
  const donDropTargetIds = useMemo(
    () =>
      heldDonId
        ? donMoveDropTargetsFor(heldDonId)
        : heldGiveDon
          ? (giveDrag?.recipientIds ?? null)
          : null,
    [donMoveDropTargetsFor, heldDonId, heldGiveDon, giveDrag]
  );

  const reducedMotion = useReducedMotion();

  /* ── Card flight animations ──────────────────────────────────── */

  const receivedHands = receivedHandsByPlayerIndex(
    bottomPlayer?.hand ?? [],
    topPlayer?.hand ?? [],
    bottomPlayerIndex
  );

  const deckLookIndex = useMemo(() => indexDeckLooks(deckLooks), [deckLooks]);

  const { transitions: cardAnimations, removeTransition } = useCardTransitions(
    eventLog,
    bottomPlayerIndex,
    // A drop held by the interruption dialog is still in the player's hand
    // until Confirm: its play then leaves from where the card hovers, as a
    // drop would (OPT-1103), however long the dialog stayed open.
    drag.activeDrag !== null || pendingDrop !== null,
    zoneRegistry,
    spotlight.presentation,
    receivedHands,
    deckLookIndex
  );
  const deckLook = useDeckLook(
    deckLooks,
    cardAnimations,
    eventLog,
    bottomPlayerIndex,
    !!reducedMotion
  );
  // A pick over the cards of an open look answers in that fan's place: the
  // look's slots step aside (keeping their boxes for the flights) while the
  // pick fan holds the cards at the same poses.
  const pickLook = useMemo(
    () =>
      centerPick && !centerPick.pick.blind
        ? matchPickLook(
            deckLook.looks.map((view) => view.look),
            centerPick.pick.cards
          )
        : null,
    [centerPick, deckLook.looks]
  );
  const suppressedLookIds = useMemo(
    () => new Set(pickLook ? [pickLook.look.id] : []),
    [pickLook]
  );
  // The pick opens with the deal (OPT-1128): its cards show as their
  // flights land in the look's slots.
  const pickLookArrivingIds = useMemo(() => {
    const ids = new Set<string>();
    if (!pickLook) return ids;
    const view = deckLook.looks.find((v) => v.look.id === pickLook.look.id);
    for (const slot of view?.slots ?? []) {
      const instanceId = view?.look.instanceIds[slot.index];
      if (slot.hidden && !slot.collapsed && instanceId) ids.add(instanceId);
    }
    return ids;
  }, [pickLook, deckLook.looks]);
  // The order the player set stays on the look's fan after Confirm, so the
  // cards leave from where they were put.
  const [lookOrders, setLookOrders] = useState<
    ReadonlyMap<string, readonly number[]>
  >(() => new Map());
  const pickOrderKey =
    pickLook && centerPick?.step === "order"
      ? [...centerPick.order, ...centerPick.kept]
          .map((id) => pickLook.slotOf.get(id))
          .join(",")
      : null;
  const pickLookId = pickLook?.look.id ?? null;
  if (
    pickLookId &&
    pickOrderKey !== null &&
    lookOrders.get(pickLookId)?.join(",") !== pickOrderKey
  ) {
    // Derived during render (React's "storing information from previous
    // renders" pattern): the guard stops it once the order is stored.
    const next = new Map(lookOrders);
    next.set(pickLookId, pickOrderKey.split(",").map(Number));
    setLookOrders(next);
  }

  // OPT-1058: the Refresh Phase replays as attached DON!! sliding back and
  // rested cards standing up left to right. `refreshWave.display` draws the
  // refreshing player with those cards still rested until their turn comes.
  const refreshWave = useRefreshWave(
    eventLog,
    bottomPlayerIndex === 0
      ? [bottomPlayer ?? null, topPlayer ?? null]
      : [topPlayer ?? null, bottomPlayer ?? null],
    bottomPlayerIndex,
    zoneRegistry
  );
  const displayBottomPlayer = refreshWave.display(bottomPlayer ?? null);
  const displayTopPlayer = refreshWave.display(topPlayer ?? null);
  const boardAnimations = useMemo(
    () =>
      refreshWave.transitions.length > 0
        ? [...cardAnimations, ...refreshWave.transitions]
        : cardAnimations,
    [cardAnimations, refreshWave.transitions]
  );
  const removeBoardAnimation = useCallback(
    (id: string) => {
      if (!refreshWave.removeTransition(id)) removeTransition(id);
    },
    [refreshWave, removeTransition]
  );
  const [restedFieldIds, activeFieldIds] = useMemo(() => {
    const rested = new Set<string>();
    const active = new Set<string>();
    for (const player of [displayBottomPlayer, displayTopPlayer]) {
      if (!player) continue;
      for (const card of [player.leader, ...player.characters]) {
        if (!card) continue;
        (card.state === "RESTED" ? rested : active).add(card.instanceId);
      }
    }
    return [rested, active] as const;
  }, [displayBottomPlayer, displayTopPlayer]);

  const counterPulseIds = useCounterPulse(eventLog, bs.battle);
  const winnerPulseIds = useCombatVictoryPulse(eventLog);
  const triggerPulsePlayerIndexes = useTriggerActivatedPulse(eventLog);
  const lifeDamagePulseNonces = useLifeDamagePulse(eventLog);
  const powerModPulses = usePowerModifiedPulse(eventLog);
  const effectsNegatedPulses = useEffectsNegatedPulse(eventLog);
  const attackRedirectedPulses = useAttackRedirectedPulse(eventLog);
  const lifeScriedPulses = useLifeScriedPulse(eventLog);
  const deckShuffledPulses = useDeckShuffledPulse(eventLog);
  const fieldPulseProps = useMemo(
    () =>
      reducedMotion
        ? EMPTY_FIELD_PULSE_PROPS
        : {
            winnerPulseIds,
            powerModPulses,
            effectsNegatedPulses,
            attackRedirectedPulses,
          },
    [
      attackRedirectedPulses,
      effectsNegatedPulses,
      powerModPulses,
      reducedMotion,
      winnerPulseIds,
    ]
  );
  const attackerInstanceId = bs.battle?.attackerInstanceId ?? null;
  const defenderInstanceId = bs.battle?.targetInstanceId ?? null;
  const attackerCard = attackerInstanceId
    ? ([
        bottomPlayer?.leader,
        topPlayer?.leader,
        ...(bottomPlayer?.characters ?? []),
        ...(topPlayer?.characters ?? []),
      ].find((card) => card?.instanceId === attackerInstanceId) ?? null)
    : null;
  const playerLifeTriggerPulse =
    triggerPulsePlayerIndexes.has(bottomPlayerIndex);
  const opponentLifeTriggerPulse =
    triggerPulsePlayerIndexes.has(topPlayerIndex);
  const playerLifeDamagePulseNonce =
    lifeDamagePulseNonces.get(bottomPlayerIndex);
  const opponentLifeDamagePulseNonce =
    lifeDamagePulseNonces.get(topPlayerIndex);
  const playerLifeScriedPulseNonce = lifeScriedPulses.get(bottomPlayerIndex);
  const opponentLifeScriedPulseNonce = lifeScriedPulses.get(topPlayerIndex);
  // While the opening hand is out, the fan owns the deck's riffle: the
  // server's shuffle arrives while the cards are still flying back.
  const playerDeckShuffleNonce = mulliganFan.ownsDeck
    ? mulliganFan.shuffleNonce
    : deckShuffledPulses.get(bottomPlayerIndex);
  const opponentDeckShuffleNonce = deckShuffledPulses.get(topPlayerIndex);

  // While a DON token is flying onto a target card, the displayed count is
  // held back by the number of in-flight tokens so the counter doesn't
  // increment before the token lands (OPT-274). Merged with redistribute
  // adjustments below.
  const inFlightDonAdjustByCard = useMemo(() => {
    if (cardAnimations.length === 0) return null;
    const m = new Map<string, number>();
    for (const t of cardAnimations) {
      if (t.kind !== "don-attach" || !t.targetInstanceId) continue;
      m.set(t.targetInstanceId, (m.get(t.targetInstanceId) ?? 0) - 1);
    }
    return m.size > 0 ? m : null;
  }, [cardAnimations]);

  // Hold the server-confirmed top/count for every stacked pile until its
  // travel or transform presentation completes. Count-only transforms carry
  // an aggregated arrivalCount so one fizzle can still materialize +N cards.
  const pileArrivingCounts = useMemo(() => {
    // Cards out in a look fan are not in the deck pile either (OPT-1056).
    const counts = new Map<string, number>(deckLook.deckOutCounts);
    for (const transition of cardAnimations) {
      if (!/-(deck|trash|life)$/.test(transition.toZoneKey)) continue;
      counts.set(
        transition.toZoneKey,
        (counts.get(transition.toZoneKey) ?? 0) + (transition.arrivalCount ?? 1)
      );
    }
    return counts;
  }, [cardAnimations, deckLook.deckOutCounts]);

  // Field cards stay hidden in their slot until their flight lands, so a
  // card is never seen twice while it flips at its source or travels
  // (OPT-1054).
  const fieldArrivingIds = useMemo(() => {
    const arriving = fieldArrivingInstanceIds(cardAnimations);
    if (rowOutIds.size === 0) return arriving;
    return new Set([...arriving, ...rowOutIds]);
  }, [cardAnimations, rowOutIds]);

  const mergedDonCountAdjustments = useMemo(() => {
    return mergeDonCountAdjustments(
      inFlightDonAdjustByCard,
      refreshWave.donCountAdjustments
    );
  }, [inFlightDonAdjustByCard, refreshWave.donCountAdjustments]);

  const bottomOrderedHand =
    composition.bottomOwner === "me" ? playerOrderedHand : opponentOrderedHand;
  const topOrderedHand =
    composition.topOwner === "me" ? playerOrderedHand : opponentOrderedHand;
  const playerHandAnim = useHandAnimationState(
    cardAnimations,
    bottomOrderedHand,
    boardZoneKey(bottomPlayerIndex, bottomPlayerIndex, "hand")
  );
  const oppHandAnim = useHandAnimationState(
    cardAnimations,
    topOrderedHand,
    boardZoneKey(topPlayerIndex, bottomPlayerIndex, "hand")
  );

  /* ── Sleeve/DON URLs per player index ────────────────────────── */

  const sleeveUrls: [string | null, string | null] =
    bottomPlayerIndex === 0
      ? [bottomPlayer?.sleeveUrl ?? null, topPlayer?.sleeveUrl ?? null]
      : [topPlayer?.sleeveUrl ?? null, bottomPlayer?.sleeveUrl ?? null];

  const donArtUrls: [string | null, string | null] =
    bottomPlayerIndex === 0
      ? [bottomPlayer?.donArtUrl ?? null, topPlayer?.donArtUrl ?? null]
      : [topPlayer?.donArtUrl ?? null, bottomPlayer?.donArtUrl ?? null];

  const donBackUrls: [string | null, string | null] =
    bottomPlayerIndex === 0
      ? [bottomPlayer?.donBackUrl ?? null, topPlayer?.donBackUrl ?? null]
      : [topPlayer?.donBackUrl ?? null, bottomPlayer?.donBackUrl ?? null];

  // The turn badge and controls at the board edges.
  const turnBarSides = turnSides({
    spectator: interactionMode === "spectator",
    isMyTurn,
    activePlayerIndex: turn?.activePlayerIndex ?? null,
    bottomPlayerIndex,
  });

  const phaseLabel =
    battlePhase === "BLOCK_STEP"
      ? bs.isDefender
        ? "You are blocking"
        : "Opponent is blocking"
      : battlePhase === "COUNTER_STEP"
        ? bs.isDefender
          ? "You are countering"
          : "Opponent is countering"
        : bs.phase;

  return (
    <TooltipProvider delayDuration={0} disableHoverableContent>
      <DndContext
        sensors={drag.sensors}
        accessibility={drag.accessibility}
        collisionDetection={boardCollisionDetection}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={drag.handleDragStart}
        onDragMove={drag.handleDragMove}
        onDragEnd={drag.handleDragEnd}
        onDragCancel={drag.handleDragCancel}
      >
        <div
          ref={boardRootRef}
          className="gb-table relative h-full w-full overflow-hidden"
        >
          {/* ── The theme's table, then the turn vignette over it ───────── */}
          <BoardBackdrop background={boardTheme.background} />
          <TurnVignette
            side={
              !turn || pregame || matchClosed
                ? null
                : turnBarSides.bottomActive
                  ? "you"
                  : "opponent"
            }
          />

          {/* The felt playmat, in the field's box: before the ambient drift,
          so back leaves cross the mat and still pass behind every zone. */}
          <div
            className="pointer-events-none absolute inset-x-0 flex justify-center"
            style={{ top: boardTop }}
          >
            <div
              className="relative shrink-0"
              style={{
                width: FIELD_W,
                height: BOARD_CONTENT_H,
                zoom: boardScale,
              }}
            >
              <Playmat
                mat={boardTheme.mat}
                imageUrl={matImageUrl(boardTheme)}
              />
            </div>
          </div>

          {/* Ambient drift (OPT-1175): after the vignette, so its back
          leaves pass behind every zone. */}
          {boardTheme.particles.kind !== "none" && (
            <AmbientLayer
              theme={boardTheme.particles.kind}
              amount={boardTheme.particles.amount}
              heading={boardTheme.particles.direction}
              speed={boardTheme.particles.speed / 100}
              size={boardTheme.particles.size / 100}
              frontShare={boardTheme.particles.front / 100}
              boardScale={boardScale}
            />
          )}

          {/* ── Navbar ──────────────────────────────────────────────────── */}
          <BoardNavbar
            turnNumber={turn?.number ?? null}
            isMyTurn={isMyTurn}
            phaseLabel={phaseLabel}
            interactionMode={interactionMode}
            playerIndex={myIndex}
            connectionStatus={connectionStatus}
            onLeave={onLeave}
            onConcede={() => dispatchBoardAction({ type: "CONCEDE" })}
            matchClosed={matchClosed}
            leavingGame={leavingGame}
            undoControl={
              undoButton ? (
                <UndoNavButton
                  state={undoButton}
                  onAction={dispatchBoardAction}
                />
              ) : null
            }
          />

          {/* ── Opponent Hand Layer ─────────────────────────────────────── */}
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center transition-opacity duration-200 ease-out",
              topModalOpen && "opacity-0"
            )}
            data-testid="opponent-hand-strip"
            data-hidden={topModalOpen ? "true" : "false"}
          >
            <div
              className="relative flex items-end justify-center"
              style={{
                width: FIELD_W,
                height: HAND_CARD_H,
                // CSS `zoom` (not `transform: scale`) so descendants lay out at the
                // final pixel size — `<img>` rasterization samples the full-res
                // source instead of bitmap-stretching the cached layer texture
                // when the ancestor scale is >1 on large monitors.
                zoom: boardScale,
              }}
            >
              <HandLayer
                cards={topOrderedHand}
                cardDb={cardDb}
                zoneKey={boardZoneKey(
                  topPlayerIndex,
                  bottomPlayerIndex,
                  "hand"
                )}
                inFlightInstanceIds={oppHandAnim.inFlightInstanceIds}
                departures={oppHandAnim.departures}
                sleeveUrl={topPlayer?.sleeveUrl}
              />
            </div>
          </div>

          {/* ── Board Layer ────────────────────────────────────────────── */}
          <div
            className="absolute inset-x-0 flex justify-center"
            style={{ top: boardTop }}
          >
            <div
              className="relative shrink-0"
              style={{
                width: FIELD_W,
                height: BOARD_CONTENT_H,
                zoom: boardScale,
              }}
            >
              <OpponentField
                opp={displayTopPlayer}
                playerIndex={topPlayerIndex}
                bottomPlayerIndex={bottomPlayerIndex}
                owner={composition.topOwner}
                cardDb={cardDb}
                activeDragType={drag.activeDragType}
                refreshDelays={refreshWave.standDelays}
                hiddenDonIds={refreshWave.hiddenDonIds}
                onPreviewZone={modalRouting.openZonePreview}
                attackerInstanceId={attackerInstanceId}
                defenderInstanceId={defenderInstanceId}
                defenderBlocked={bs.battle?.blockerActivated ?? false}
                counterPulseIds={counterPulseIds}
                winnerPulseIds={fieldPulseProps.winnerPulseIds}
                powerModPulses={fieldPulseProps.powerModPulses}
                effectsNegatedPulses={fieldPulseProps.effectsNegatedPulses}
                attackRedirectedPulses={fieldPulseProps.attackRedirectedPulses}
                lifeTriggerPulse={opponentLifeTriggerPulse}
                lifeDamagePulseNonce={opponentLifeDamagePulseNonce}
                lifeScriedPulseNonce={opponentLifeScriedPulseNonce}
                deckShuffleNonce={opponentDeckShuffleNonce}
                donCountAdjustments={mergedDonCountAdjustments}
                pileArrivingCounts={pileArrivingCounts}
                arrivingInstanceIds={fieldArrivingIds}
                targetSelectionById={targetSelectionById}
                onTargetToggle={handleFieldTargetToggle}
              />

              <DeckLookFan
                looks={deckLook.looks}
                cardDb={cardDb}
                top={midTop + MID_ZONE_H / 2}
                sleeveUrls={sleeveUrls}
                suppressedLookIds={suppressedLookIds}
                slotOrders={lookOrders}
              />

              {centerPick?.pick.layout === "grid" && (
                <HiddenZonePickGrid
                  key={centerPick.promptKey}
                  pick={centerPick}
                  cardDb={cardDb}
                  top={midTop + MID_ZONE_H / 2}
                  sleeveUrl={
                    sleeveUrls[
                      centerPick.pick.cards[0]?.owner ?? bottomPlayerIndex
                    ]
                  }
                  pilePrefix={boardZonePrefix(
                    centerPick.pick.cards[0]?.owner ?? bottomPlayerIndex,
                    bottomPlayerIndex
                  )}
                  hidden={modalRouting.isPromptHidden}
                />
              )}
              {mulliganFan.fanOpen && (
                <MulliganFan
                  cards={mulliganFan.cards}
                  stage={mulliganFan.stage}
                  cardDb={cardDb}
                  top={midTop + MID_ZONE_H / 2}
                  sleeveUrl={bottomPlayer?.sleeveUrl}
                  deckZoneKey={boardZoneKey(
                    bottomPlayerIndex,
                    bottomPlayerIndex,
                    "deck"
                  )}
                  handZoneKey={boardZoneKey(
                    bottomPlayerIndex,
                    bottomPlayerIndex,
                    "hand"
                  )}
                  reducedMotion={!!reducedMotion}
                  onMoveDone={mulliganFan.onMoveDone}
                />
              )}
              {centerPick?.pick.layout === "fan" && (
                <HiddenZonePickFan
                  key={centerPick.promptKey}
                  pick={centerPick}
                  cardDb={cardDb}
                  top={midTop + MID_ZONE_H / 2}
                  sleeveUrl={
                    sleeveUrls[
                      centerPick.pick.cards[0]?.owner ?? bottomPlayerIndex
                    ]
                  }
                  pilePrefix={boardZonePrefix(
                    centerPick.pick.cards[0]?.owner ?? bottomPlayerIndex,
                    bottomPlayerIndex
                  )}
                  fromLook={!!pickLook}
                  arrivingIds={pickLookArrivingIds}
                  hidden={modalRouting.isPromptHidden}
                  reducedMotion={!!reducedMotion}
                />
              )}

              {/* Always mounted, so tiles fly home when the row goes away
              (Look at board, or the next prompt) and hand their cards back. */}
              <EffectRow
                row={
                  effectRow.choice && !modalRouting.isPromptHidden
                    ? effectRow.choice.row
                    : null
                }
                cardDb={cardDb}
                top={midTop + MID_ZONE_H / 2}
                selectedChoiceId={effectRow.choice?.selectedChoiceId ?? null}
                pinnedKey={effectRow.choice?.pinnedKey ?? null}
                inert={effectRow.choice?.held ?? true}
                onChooseEffect={effectRow.choice?.chooseEffect ?? noopEffect}
                onPin={effectRow.choice?.pin ?? noopPin}
                sourceRect={rowTileSource}
                onDepart={departRowTile}
                onReturn={returnRowTile}
              />

              {optionChoice && !modalRouting.isPromptHidden && (
                <OptionCards
                  key={activePromptId ?? "option-cards"}
                  options={optionChoice.options}
                  mode={optionChoice.mode}
                  selectedId={optionChoice.selectedId}
                  onPick={optionChoice.pick}
                  top={midTop + MID_ZONE_H / 2}
                />
              )}

              <PlayerField
                me={displayBottomPlayer}
                playerIndex={bottomPlayerIndex}
                bottomPlayerIndex={bottomPlayerIndex}
                owner={composition.bottomOwner}
                cardDb={cardDb}
                prohibitions={prohibitions}
                activeDragType={drag.activeDragType}
                activeDrag={drag.activeDrag}
                refreshDelays={refreshWave.standDelays}
                hiddenDonIds={refreshWave.hiddenDonIds}
                canInteract={
                  boardInputEnabled &&
                  bs.canInteract &&
                  !promptLocksBoard &&
                  !boardBlocked
                }
                canActivateMain={
                  boardInputEnabled &&
                  bs.canInteract &&
                  !activePrompt &&
                  !boardBlocked
                }
                oncePerTurnUsed={turn?.oncePerTurnUsed}
                canDragCounter={
                  boardInputEnabled &&
                  bs.canDragCounter &&
                  !promptLocksBoard &&
                  !boardBlocked
                }
                inBlockStep={blockStepInputEnabled}
                selectedBlockerId={bs.selectedBlockerId}
                setSelectedBlockerId={bs.setSelectedBlockerId}
                onAction={dispatchBoardAction}
                onPreviewZone={modalRouting.openZonePreview}
                previewDonCountByCard={previewDonCountByCard}
                givenDonDraggable={donMoveDragEnabled}
                giveDonDragState={
                  giveDonDragEnabled && composition.bottomOwner === "me"
                    ? giveDrag.donState
                    : null
                }
                donDropTargetIds={donDropTargetIds}
                donCountAdjustments={mergedDonCountAdjustments}
                attackerInstanceId={attackerInstanceId}
                attackerCard={attackerCard}
                blockerAlreadyDeclared={bs.battle?.blockerActivated ?? false}
                defenderInstanceId={defenderInstanceId}
                defenderBlocked={bs.battle?.blockerActivated ?? false}
                counterPulseIds={counterPulseIds}
                winnerPulseIds={fieldPulseProps.winnerPulseIds}
                powerModPulses={fieldPulseProps.powerModPulses}
                effectsNegatedPulses={fieldPulseProps.effectsNegatedPulses}
                attackRedirectedPulses={fieldPulseProps.attackRedirectedPulses}
                lifeTriggerPulse={playerLifeTriggerPulse}
                lifeDamagePulseNonce={playerLifeDamagePulseNonce}
                lifeScriedPulseNonce={playerLifeScriedPulseNonce}
                deckShuffleNonce={playerDeckShuffleNonce}
                pileArrivingCounts={pileArrivingCounts}
                arrivingInstanceIds={fieldArrivingIds}
                targetSelectionById={targetSelectionById}
                onTargetToggle={handleFieldTargetToggle}
              />
            </div>
          </div>

          <AnimatePresence>
            {((centerPick && !modalRouting.isPromptHidden) ||
              mulliganFan.scrim) && (
              // The whole page dims behind the cards being picked from, fading
              // in with the modal and the deal (OPT-1128). It sits at the root,
              // not inside the zoomed board box, so it covers the page edge to
              // edge; the player's hand is lifted above it (Cory, 2026-12-08).
              <motion.div
                key="hidden-pick-scrim"
                aria-hidden="true"
                data-testid="hidden-pick-scrim"
                className="bg-gb-bg/60 pointer-events-none absolute inset-0 z-10"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={pickScrimFade}
              />
            )}
          </AnimatePresence>

          {/* ── Player Hand Layer ──────────────────────────────────────── */}
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 flex justify-center",
              // Above the pick scrim, so hand cards (and a selected card rising
              // out of the hand) stay bright.
              centerPick && "z-20",
              // The opening hand is in the fan, or still in the deck.
              mulliganFan.handHidden && "invisible"
            )}
            data-testid="player-hand-strip"
            data-hidden={mulliganFan.handHidden ? "true" : undefined}
            style={{ top: playerHandTop }}
          >
            <div
              className="relative flex items-start justify-center"
              style={{
                width: FIELD_W,
                height: HAND_CARD_H,
                zoom: boardScale,
              }}
            >
              <HandLayer
                cards={bottomOrderedHand}
                cardDb={cardDb}
                enableDrag={
                  !dndDisabled &&
                  !boardBlocked &&
                  !promptLocksBoard &&
                  (bs.canInteract || bs.canDragCounter)
                }
                counterMode={
                  !dndDisabled &&
                  !boardBlocked &&
                  !promptLocksBoard &&
                  bs.canDragCounter
                }
                stageCounterGranted={grantsStageCounter(bottomPlayer, cardDb)}
                availableDon={
                  !dndDisabled && bs.canInteract
                    ? (bottomPlayer?.donCostArea.filter(
                        (don) => don.state === "ACTIVE"
                      ).length ?? 0)
                    : counterStepActive
                      ? defenderActiveDon
                      : undefined
                }
                counterSelectedId={counterStep.selectedCardId}
                onCounterToggle={counterStep.toggleCard}
                zoneKey={boardZoneKey(
                  bottomPlayerIndex,
                  bottomPlayerIndex,
                  "hand"
                )}
                inFlightInstanceIds={
                  pendingDrop
                    ? new Set([
                        ...(playerHandAnim.inFlightInstanceIds ?? []),
                        pendingDrop.cardInstanceId,
                      ])
                    : playerHandAnim.inFlightInstanceIds
                }
                departures={playerHandAnim.departures}
                sleeveUrl={bottomPlayer?.sleeveUrl}
                targetSelectionById={
                  composition.bottomOwner === "me"
                    ? promptSelectionById
                    : undefined
                }
                onTargetToggle={onTargetToggle}
              />
            </div>
          </div>

          {/* ── Battle effects (OPT-1172..1174): arrow, strike ───────────── */}
          <BattleFxLayer
            eventLog={eventLog}
            battle={bs.battle}
            boardScale={boardScale}
            restedInstanceIds={restedFieldIds}
          />

          {/* ── Buff and debuff diamonds (OPT-1088): top-left corner ────── */}
          <EffectDiamonds
            effects={boardEffects}
            side={bottomPlayerIndex}
            viewer={myIndex ?? bottomPlayerIndex}
            spectator={myIndex === null}
            player={bottomPlayer ?? null}
            cardDb={cardDb}
          />

          {/* ── Match stats (OPT-1073): right-hand corners ──────────────── */}
          {topPlayer && (
            <MatchStats
              player={topPlayer}
              side="top"
              owner={composition.topOwner}
              spectatorSeat={myIndex === null ? topPlayerIndex : null}
            />
          )}
          {bottomPlayer && (
            <MatchStats
              player={bottomPlayer}
              side="bottom"
              owner={composition.bottomOwner}
              spectatorSeat={myIndex === null ? bottomPlayerIndex : null}
            />
          )}

          {/* ── Turn badge and End phase: side edges at mid height ─────── */}
          <TurnControls
            sides={turnBarSides}
            turnNumber={turn?.number ?? null}
            phase={bs.phase}
            battleSubPhase={bs.inBattle ? battlePhase : null}
            canEndPhase={
              boardInputEnabled &&
              bs.canEndPhase &&
              !boardPrompt &&
              !boardBlocked
            }
            // A hidden-zone pick's cards sit over the middle (OPT-1093).
            activePrompt={centerPick ? null : boardPrompt}
            rejectionReason={actionRejection?.reason ?? null}
            // The effect modal carries its own "Show prompt" button.
            isPromptHidden={modalRouting.isPromptHidden && !effectModalPrompt}
            onShowPrompt={modalRouting.showPrompt}
            onAction={dispatchBoardAction}
          />

          {interactiveBoardOverlaysEnabled && (
            <>
              {/* ── Effect modal (top center, Prompt Spec §2) ──────────────── */}
              {/* Always mounted so the modal can play its exit (OPT-1127). */}
              <div
                className="pointer-events-none absolute inset-x-0 z-30 flex justify-center"
                style={{ top: boardTop }}
              >
                <div
                  className="relative shrink-0"
                  style={{ width: FIELD_W, height: 0, zoom: boardScale }}
                >
                  <div
                    className="absolute"
                    style={{
                      top: EFFECT_MODAL_FIELD_OFFSET_Y,
                      left: FIELD_W / 2,
                    }}
                  >
                    <PromptModalPresence modalKey={effectModalKey}>
                      {effectModalPrompt ? (
                        <BoardEffectModal
                          key={activePromptId ?? effectModalPrompt.promptType}
                          prompt={effectModalPrompt}
                          cardDb={cardDb}
                          myIndex={myIndex}
                          me={me}
                          opp={opp}
                          onAction={dispatchBoardAction}
                          pick={targetPick}
                          centerStep={
                            centerPick
                              ? {
                                  headline: centerPick.headline,
                                  helper: centerPick.helper,
                                  actions: centerPick.buttons,
                                  reset: {
                                    onReset: centerPick.clear,
                                    disabled:
                                      centerPick.step === "pick" &&
                                      centerPick.selectedCount === 0,
                                  },
                                }
                              : null
                          }
                          donPick={stagedDonPick}
                          donMove={stagedDonMove}
                          option={optionChoice}
                          effectRow={effectRow.choice}
                          hidden={modalRouting.isPromptHidden}
                          onToggleHidden={
                            modalRouting.isPromptHidden
                              ? modalRouting.showPrompt
                              : modalRouting.hidePrompt
                          }
                        />
                      ) : mulliganModal ? (
                        <MulliganModal
                          mode={mulliganModal}
                          cardDb={cardDb}
                          canAnswer={mulliganFan.canAnswer}
                          onConfirm={mulliganFan.confirm}
                          onMulligan={mulliganFan.mulligan}
                        />
                      ) : waitingView ? (
                        <WaitingEffectModal
                          key={waitingKey ?? undefined}
                          view={waitingView}
                          cardDb={cardDb}
                          myIndex={myIndex}
                          hidden={waitingHidden}
                          onToggleHidden={() =>
                            setHiddenWaitingKey(
                              waitingHidden ? null : waitingKey
                            )
                          }
                        />
                      ) : null}
                    </PromptModalPresence>
                  </div>
                </div>
              </div>

              {/* ── Block Step / Counter Step (Prompt Spec §7) ──────────────── */}
              <div
                className="pointer-events-none absolute inset-x-0 z-30 flex justify-center"
                style={{ top: boardTop }}
              >
                <div
                  className="relative shrink-0"
                  style={{ width: FIELD_W, height: 0, zoom: boardScale }}
                >
                  <div
                    className="absolute"
                    style={{
                      top: EFFECT_MODAL_FIELD_OFFSET_Y,
                      left: FIELD_W / 2,
                    }}
                  >
                    <PromptModalPresence modalKey={battleModalKey}>
                      {battleStep && (
                        <BattleStepModal
                          key={battleStepKey ?? undefined}
                          view={battleStep}
                          cardDb={cardDb}
                          battleLine={battleLine}
                          canConfirm={
                            battleStep.kind === "COUNTER_STEP"
                              ? counterStepActive && counterStep.canConfirm
                              : blockStepInputEnabled && !!bs.selectedBlockerId
                          }
                          onConfirm={
                            battleStep.kind === "COUNTER_STEP"
                              ? () => {
                                  const taken = counterStep.takeAction();
                                  if (!taken) return;
                                  // No card picked: nothing to confirm on the
                                  // board, and the Event's own prompt asks.
                                  if (taken.skippedTarget) {
                                    playCounter(taken.action, {
                                      skippedTarget: true,
                                    });
                                  } else {
                                    handleDropAction(taken.action);
                                  }
                                }
                              : declareSelectedBlocker
                          }
                          onPass={
                            (
                              battleStep.kind === "COUNTER_STEP"
                                ? counterStepActive
                                : blockStepInputEnabled
                            )
                              ? () => {
                                  counterStep.reset();
                                  // A Blocker staged before Pass must not carry
                                  // into the next Block Step.
                                  bs.setSelectedBlockerId(null);
                                  dispatchBoardAction({ type: "PASS" });
                                }
                              : undefined
                          }
                          reset={
                            battleStep.kind === "COUNTER_STEP" &&
                            counterStepActive
                              ? {
                                  onReset: counterStep.reset,
                                  disabled: !counterStep.hasStaged,
                                }
                              : undefined
                          }
                          hidden={battleStepHidden}
                          onToggleHidden={() =>
                            setHiddenBattleStepKey(
                              battleStepHidden ? null : battleStepKey
                            )
                          }
                        />
                      )}
                    </PromptModalPresence>
                  </div>
                </div>
              </div>

              <SpotlightOverlay
                presentation={spotlight.presentation}
                cardDb={cardDb}
                myIndex={myIndex}
                isWaiting={spotlight.isWaiting}
                view={spotlight.view}
                onDismiss={spotlight.dismiss}
                onToggleView={spotlight.toggleView}
              />

              <BoardModals
                activePrompt={boardPrompt}
                activePromptId={activePromptId}
                isPromptHidden={modalRouting.isPromptHidden}
                onHide={modalRouting.hidePrompt}
                cardDb={cardDb}
                onAction={dispatchBoardAction}
                zonePreview={modalRouting.zonePreview}
                onCloseZonePreview={modalRouting.closeZonePreview}
                me={me}
                opp={opp}
                selectTargetInPlace={modalRouting.targetSelectionActive}
                centerPickActive={!!centerPick}
                donPickInPlace={modalRouting.donPickActive}
              />

              {incomingUndo && !pendingDrop && (
                <>
                  {/* OPT-1179: the opponent's undo request waits for an answer. */}
                  <div
                    aria-hidden="true"
                    data-testid="undo-request-scrim"
                    className="bg-gb-board-dark/40 pointer-events-auto absolute inset-0 z-40"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 z-50 flex justify-center"
                    style={{ top: boardTop }}
                  >
                    <div
                      className="relative shrink-0"
                      style={{ width: FIELD_W, height: 0, zoom: boardScale }}
                    >
                      <div
                        className="absolute"
                        style={{
                          top: midTop,
                          left: FIELD_W / 2,
                          transform: "translate(-50%, -100%)",
                        }}
                      >
                        <InterruptionDialog
                          key={incomingUndo.stepLabel}
                          eyebrow="Undo request"
                          question={`Your opponent wants to undo: ${incomingUndo.stepLabel}`}
                          confirmLabel="Accept"
                          backLabel="Decline"
                          onConfirm={() =>
                            dispatchBoardAction({
                              type: "UNDO_RESPONSE",
                              accept: true,
                            })
                          }
                          onBack={() =>
                            dispatchBoardAction({
                              type: "UNDO_RESPONSE",
                              accept: false,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {pendingDrop && (
                <>
                  {/* Blocks the board while the interruption dialog asks. */}
                  <div
                    aria-hidden="true"
                    data-testid="interruption-scrim"
                    className="bg-gb-board-dark/40 pointer-events-auto absolute inset-0 z-40"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 z-50 flex justify-center"
                    style={{ top: boardTop }}
                  >
                    <div
                      className="relative shrink-0"
                      style={{ width: FIELD_W, height: 0, zoom: boardScale }}
                    >
                      <div
                        className="absolute"
                        style={{
                          top: midTop,
                          left: FIELD_W / 2,
                          transform: "translate(-50%, -100%)",
                        }}
                      >
                        <InterruptionDialog
                          key={`${pendingDrop.cardInstanceId}:${pendingDrop.targetInstanceId}`}
                          eyebrow={pendingDrop.eyebrow}
                          question={pendingDrop.question}
                          onConfirm={confirmPendingDrop}
                          onBack={cancelPendingDrop}
                        />
                      </div>
                    </div>
                  </div>
                  {pendingDropCard && pendingDrop.place && (
                    <HeldDropCard
                      card={pendingDropCard}
                      cardDb={cardDb}
                      place={pendingDrop.place}
                      boardScale={boardScale}
                    />
                  )}
                </>
              )}

              <BoardDragOverlay
                activeDrag={drag.activeDrag}
                counterTag={
                  counterDrag
                    ? counterDragTag(livePreview, counterDrag.instanceId)
                    : null
                }
                cardDb={cardDb}
                donArtUrl={me?.donArtUrl}
                overlayScale={drag.overlayScale}
                tiltX={drag.tiltX}
                tiltY={drag.tiltY}
              />
            </>
          )}
        </div>

        <CardAnimationLayer
          transitions={boardAnimations}
          cardDb={cardDb}
          onComplete={removeBoardAnimation}
          sleeveUrls={sleeveUrls}
          donArtUrls={donArtUrls}
          donBackUrls={donBackUrls}
          boardScale={boardScale}
          onLookDeparture={deckLook.markDeparted}
          restedInstanceIds={restedFieldIds}
          activeInstanceIds={activeFieldIds}
        />
      </DndContext>
    </TooltipProvider>
  );
}
