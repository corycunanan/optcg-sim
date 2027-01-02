"use client";

import type { UndoView, WaitingPromptView } from "@shared/game-types";
import type {
  ActiveEffect,
  ActiveProhibition,
  BattlePreview,
  BoardEffectSummary,
  CardDb,
  EffectAvailability,
  GameAction,
  GameEvent,
  GameState,
  PlayerState,
  PromptOptions,
  TurnState,
} from "@shared/game-types";
import { BoardLayout } from "../board-layout";
import type { InteractionMode } from "../board-layout/interaction-mode";
import type {
  AcceptedGameUpdate,
  ActionRejection,
} from "@/hooks/use-game-ws";
import { useBoardScale } from "../scaled-board";

export interface BoardState {
  me: PlayerState | null;
  opp: PlayerState | null;
  myIndex: 0 | 1 | null;
  bottomPlayerIndex: 0 | 1;
  turn: TurnState | null;
  cardDb: CardDb;
  isMyTurn: boolean;
  battlePhase: string | null;
  connectionStatus: string;
  eventLog: GameEvent[];
  activeEffects: ActiveEffect[];
  prohibitions: ActiveProhibition[];
  /** Server-built buff/debuff list for the diamonds (OPT-1074, OPT-1088). */
  boardEffects?: BoardEffectSummary[];
  /** Server-built battle line values: powers, changes, outcome (OPT-1077, OPT-1102). */
  battlePreview?: BattlePreview | null;
  effectAvailability?: Record<string, EffectAvailability[]>;
  activePrompt: PromptOptions | null;
  activePromptId: string | null;
  matchClosed: boolean;
  leavingGame?: boolean;
  canUndo: boolean;
  /** OPT-1179: this player's undo view; absent from older workers. */
  undo?: UndoView | null;
  actionRejection?: ActionRejection | null;
  acceptedUpdate?: AcceptedGameUpdate | null;
  promptRespondingPlayer?: 0 | 1 | null;
  /** The waiting player's view of the opponent's prompt (§10, OPT-1076). */
  waitingPrompt?: WaitingPromptView | null;
  interactionMode?: InteractionMode;
  /** Pregame state: the mulligan plays on the board (2026-12-11). */
  pregame?: GameState["pregame"];
}

export interface BoardDispatch {
  onAction: (action: GameAction) => void;
  onLeave: () => void;
}

export interface BoardProps {
  state: BoardState;
  dispatch: BoardDispatch;
}

export function Board({ state, dispatch }: BoardProps) {
  const { scale, designWidth, designHeight } = useBoardScale();
  // Solitaire flips the bottom anchor between 0 and 1, swapping `me`/`opp` to entirely
  // different player data. Keying on the anchor remounts the visual-transition
  // hooks (useFieldArrivals, useCardTransitions, useHandOrder), so all-new
  // instanceIds aren't misread as arrivals (which would hide hand cards and
  // replay summon-pop animations). The fade-to-black covers the remount.
  return (
    <BoardLayout
      key={state.bottomPlayerIndex}
      {...state}
      onAction={dispatch.onAction}
      onLeave={dispatch.onLeave}
      viewportSize={{ width: designWidth, height: designHeight }}
      outerScale={scale}
    />
  );
}
