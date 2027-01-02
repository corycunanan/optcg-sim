import type {
  BattleContext,
  CardData,
  CardInstance,
  GameEvent,
  GameState,
  LifeCard,
  PendingPromptState,
  TurnState,
} from "../types.js";
import {
  getEffectiveCost,
  getEffectiveFieldCost,
  getEffectivePower,
  isEffectConditionMet,
  isModifierConditionMet,
  modifierAppliesToCard,
} from "../engine/modifiers.js";
import {
  isProhibitionConditionMet,
  isProhibitionOverridden,
} from "../engine/prohibitions.js";
import { getEffectiveCounterValue } from "../engine/counter-value.js";
import { buildBoardEffectSummaries } from "../engine/board-effects.js";
import { buildWaitingPromptView } from "../engine/waiting-prompt.js";
import { buildBattlePreview } from "../engine/battle-preview.js";
import {
  filterStateForPlayer,
  obfuscatePlayersDecksAndFaceDownLife,
} from "../engine/state.js";
import {
  filterEventForRecipient,
  filterPromptForRecipient,
  GAME_EVENT_VISIBILITY,
  HIDDEN_IDENTITY,
} from "../engine/visibility.js";

function assertSameSpectatorField(
  field: string,
  playerZeroValue: unknown,
  playerOneValue: unknown,
): void {
  if (playerZeroValue === playerOneValue) return;

  if (JSON.stringify(playerZeroValue) !== JSON.stringify(playerOneValue)) {
    throw new Error(
      `Spectator visibility invariant violated: ${field} differs between player views`,
    );
  }
}

type RedactedGameEventType = {
  [Type in keyof typeof GAME_EVENT_VISIBILITY]:
    (typeof GAME_EVENT_VISIBILITY)[Type] extends { redactor: string }
      ? Type
      : never;
}[keyof typeof GAME_EVENT_VISIBILITY];

/** Every private event remains in spectator history with identities hidden. */
const SPECTATOR_REDACTED_EVENT_RULES = {
  CARD_DRAWN: "Preserve the draw event with identities hidden.",
  CARD_ADDED_TO_LIFE: "Preserve the Life-entry event with identities hidden.",
  CARD_RETURNED_TO_HAND: "Preserve the hand-return event with identities hidden.",
  CARD_ADDED_TO_HAND_FROM_LIFE: "Preserve the Life-to-hand event with identities hidden.",
  TRIGGER_ACTIVATED: "Preserve an unaccepted Trigger offer with identity hidden.",
  CARD_RETURNED_TO_DECK: "Preserve the deck-return event with identities hidden.",
  CARDS_REVEALED: "Preserve controller-only peek history with identities hidden.",
  LIFE_SCRIED: "Preserve Life-scry history with identities hidden.",
  LIFE_REORDERED: "Preserve Life-reorder history with identities hidden.",
  CARD_REMOVED_FROM_LIFE: "Preserve the Life-removal event with identities hidden.",
  DECK_TOP_LOOKED: "Preserve the deck-look event with identities hidden.",
  UNDO_APPLIED: "Preserve the undo with hidden-zone ends of each move redacted.",
} satisfies Record<RedactedGameEventType, string>;

/**
 * Every top-level field rewritten by filterStateForPlayer has a spectator rule.
 * This list is independently checked against PLAYER_VIEW_REWRITTEN_FIELDS by
 * the spectator suite, coupling future player-filter changes to this merge.
 */
export const SPECTATOR_PLAYER_VIEW_FIELDS = [
  "executionContext", // Both views contain the same redacted context; assert.
  "players", // Owner-view union (own face-down Life already redacted), then deck/face-down-Life intersection.
  "turn", // Assert both views, then omit private in-flight Trigger identities.
  "eventLog", // Validate player views, then apply observer event semantics.
  "pendingPrompt", // Apply observer semantics to the authoritative prompt.
  "promptRespondingPlayer", // Derived from authoritative prompt; assert equal.
  "effectStack", // Engine-only and empty in both views.
] as const satisfies readonly (keyof GameState)[];

const HANDLED_PLAYER_VIEW_FIELDS = new Set<keyof GameState>(
  SPECTATOR_PLAYER_VIEW_FIELDS,
);

function isStructurallyEqual(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function assertNoUnhandledPlayerViewDivergence(
  playerZeroView: GameState,
  playerOneView: GameState,
): void {
  for (const field of Object.keys(playerZeroView) as (keyof GameState)[]) {
    if (
      !HANDLED_PLAYER_VIEW_FIELDS.has(field) &&
      !isStructurallyEqual(playerZeroView[field], playerOneView[field])
    ) {
      throw new Error(
        `Spectator visibility invariant violated: unhandled player-view field ${String(field)} differs`,
      );
    }
  }
}

function hiddenIdentityCount(value: unknown): number {
  if (value === HIDDEN_IDENTITY) return 1;
  if (Array.isArray(value)) {
    return value.reduce((count, item) => count + hiddenIdentityCount(item), 0);
  }
  if (value !== null && typeof value === "object") {
    return Object.values(value).reduce(
      (count, item) => count + hiddenIdentityCount(item),
      0,
    );
  }
  return 0;
}

function mergeSpectatorEventLog(
  playerZeroEvents: readonly GameEvent[],
  playerOneEvents: readonly GameEvent[],
): GameEvent[] {
  if (playerZeroEvents.length !== playerOneEvents.length) {
    throw new Error(
      "Spectator visibility invariant violated: eventLog lengths differ between player views",
    );
  }

  return playerZeroEvents.map((playerZeroEvent, index) => {
    const playerOneEvent = playerOneEvents[index];
    if (
      playerZeroEvent.type !== playerOneEvent.type ||
      playerZeroEvent.playerIndex !== playerOneEvent.playerIndex ||
      playerZeroEvent.timestamp !== playerOneEvent.timestamp
    ) {
      throw new Error(
        `Spectator visibility invariant violated: eventLog[${index}] order differs between player views`,
      );
    }

    if (isStructurallyEqual(playerZeroEvent, playerOneEvent)) {
      return filterEventForRecipient(playerZeroEvent, { kind: "OBSERVER" });
    }

    // OPT-1179: each player sees their own hand ends of an undo's moves, so
    // the two views hide different ids; merge them move by move.
    if (playerZeroEvent.type === "UNDO_APPLIED" && playerOneEvent.type === "UNDO_APPLIED") {
      return filterEventForRecipient(
        mergeUndoMoveViews(playerZeroEvent, playerOneEvent),
        { kind: "OBSERVER" },
      );
    }

    if (!(playerZeroEvent.type in SPECTATOR_REDACTED_EVENT_RULES)) {
      throw new Error(
        `Spectator visibility invariant violated: public eventLog[${index}] differs between player views`,
      );
    }

    const playerZeroHiddenCount = hiddenIdentityCount(playerZeroEvent);
    const playerOneHiddenCount = hiddenIdentityCount(playerOneEvent);
    if (playerZeroHiddenCount === playerOneHiddenCount) {
      throw new Error(
        `Spectator visibility invariant violated: eventLog[${index}] has ambiguous redaction`,
      );
    }
    const unionedEvent = playerZeroHiddenCount < playerOneHiddenCount
      ? playerZeroEvent
      : playerOneEvent;
    return filterEventForRecipient(unionedEvent, { kind: "OBSERVER" });
  });
}

type UndoAppliedEvent = Extract<GameEvent, { type: "UNDO_APPLIED" }>;

function mergeUndoMoveViews(
  playerZeroEvent: UndoAppliedEvent,
  playerOneEvent: UndoAppliedEvent,
): UndoAppliedEvent {
  const otherMoves = playerOneEvent.payload.moves;
  if (otherMoves.length !== playerZeroEvent.payload.moves.length) {
    throw new Error(
      "Spectator visibility invariant violated: undo moves differ between player views",
    );
  }
  const pick = (left: string, right: string) =>
    left === HIDDEN_IDENTITY ? right : left;
  const moves = playerZeroEvent.payload.moves.map((move, index) => {
    const other = otherMoves[index];
    const cardId = move.cardId ?? other.cardId;
    return {
      ...move,
      fromInstanceId: pick(move.fromInstanceId, other.fromInstanceId),
      toInstanceId: pick(move.toInstanceId, other.toInstanceId),
      ...(cardId !== undefined ? { cardId } : {}),
    };
  });
  return { ...playerZeroEvent, payload: { ...playerZeroEvent.payload, moves } };
}

function mergeSpectatorPrompt(
  authoritativePrompt: PendingPromptState | null,
  playerZeroPrompt: PendingPromptState | null,
  playerOnePrompt: PendingPromptState | null,
): PendingPromptState | null {
  if (playerZeroPrompt && playerOnePrompt) {
    // A prompt has exactly one respondingPlayer, so both player filters cannot
    // legitimately retain it. Throw instead of guessing which call-to-act wins.
    throw new Error(
      "Spectator visibility invariant violated: both player views contain pendingPrompt",
    );
  }
  return filterPromptForRecipient(authoritativePrompt, { kind: "OBSERVER" });
}

function unionViewerField<Value>(
  field: string,
  playerZeroValue: Value | null | undefined,
  playerOneValue: Value | null | undefined,
): Value | null | undefined {
  if (playerZeroValue != null && playerOneValue != null) {
    assertSameSpectatorField(field, playerZeroValue, playerOneValue);
    return playerZeroValue;
  }
  return playerZeroValue ?? playerOneValue;
}

function mergeSpectatorTurn(
  playerZeroTurn: TurnState,
  playerOneTurn: TurnState,
): TurnState {
  // Every damage and replacement continuation lives on the effect stack
  // (OPT-963), so the turn is viewer-invariant: assert both views agree.
  assertSameSpectatorField("turn", playerZeroTurn, playerOneTurn);
  return playerZeroTurn;
}

/** Remove display-only active effects whose WHILE condition is not met. */
export function stripInactiveEffects(
  state: GameState,
  cardDb: Map<string, CardData>
): GameState {
  const effects = state.activeEffects;
  const active = effects.filter((effect) =>
    isEffectConditionMet(effect, state, cardDb)
  );
  return active.length === state.activeEffects.length
    ? state
    : { ...state, activeEffects: active };
}

/** Remove prohibitions whose runtime condition is not currently met. */
export function stripInactiveProhibitions(
  state: GameState,
  cardDb: Map<string, CardData>
): GameState {
  const prohibitions = state.prohibitions;
  const active = prohibitions.filter(
    (prohibition) =>
      isProhibitionConditionMet(prohibition, state, cardDb) &&
      !isProhibitionOverridden(prohibition, state, cardDb),
  );
  return active.length === prohibitions.length
    ? state
    : { ...state, prohibitions: active };
}

function withResolvedFieldEffectTargets(
  visible: GameState,
  authoritative: GameState,
  cardDb: Map<string, CardData>,
): GameState {
  const fieldCards = authoritative.players.flatMap((player) => [
    player.leader,
    ...player.characters.filter((card): card is CardInstance => card !== null),
  ]);
  let changed = false;
  const activeEffects = visible.activeEffects.flatMap((effect) => {
    const hasDynamicModifier = effect.modifiers.some(
      (modifier) =>
        modifier.target?.type !== undefined && modifier.target.type !== "SELF",
    );
    if (!hasDynamicModifier) return [effect];

    changed = true;
    const groups = new Map<string, {
      appliesTo: string[];
      modifiers: typeof effect.modifiers;
    }>();

    for (const modifier of effect.modifiers) {
      if (!isModifierConditionMet(effect, modifier, authoritative, cardDb)) {
        continue;
      }
      const appliesTo = fieldCards
        .filter((card) => modifierAppliesToCard(
          effect,
          modifier,
          card,
          authoritative,
          cardDb,
        ))
        .map((card) => card.instanceId);
      const targetSetKey = JSON.stringify(appliesTo);
      const group = groups.get(targetSetKey);
      if (group) {
        group.modifiers.push(modifier);
      } else {
        groups.set(targetSetKey, { appliesTo, modifiers: [modifier] });
      }
    }

    const resolvedGroups = [...groups.values()];
    if (resolvedGroups.length === 1) {
      return [{
        ...effect,
        appliesTo: resolvedGroups[0].appliesTo,
        modifiers: resolvedGroups[0].modifiers,
      }];
    }
    return resolvedGroups.map((group, groupIndex) => ({
      ...effect,
      id: `${effect.id}#${groupIndex}`,
      appliesTo: group.appliesTo,
      modifiers: group.modifiers,
    }));
  });

  return changed ? { ...visible, activeEffects } : visible;
}

function withVisibleFieldPower(
  visible: GameState,
  authoritative: GameState,
  cardDb: Map<string, CardData>,
): GameState {
  const decorate = (card: CardInstance): CardInstance => {
    const data = cardDb.get(card.cardId);
    if (!data) return card;

    const basePower = data.power ?? 0;
    const effectivePower = getEffectivePower(card, data, authoritative, cardDb);
    const effectOnlyPower = getEffectivePower(
      { ...card, attachedDon: [] },
      data,
      authoritative,
      cardDb,
    );
    return {
      ...card,
      effectiveCost: getEffectiveFieldCost(
        data,
        authoritative,
        card.instanceId,
        cardDb,
      ),
      basePower,
      effectivePower,
      powerDelta: effectOnlyPower - basePower,
    };
  };

  return {
    ...visible,
    players: visible.players.map((player) => ({
      ...player,
      leader: decorate(player.leader),
      characters: player.characters.map((card) => card ? decorate(card) : null),
    })) as GameState["players"],
  };
}

/**
 * Attach the board's buff and debuff list (OPT-1074). Derived last, from the
 * fully filtered view, so it can never name a card the view hides.
 */
function withBoardEffects(
  visible: GameState,
  authoritative: GameState,
  cardDb: Map<string, CardData>,
): GameState {
  return {
    ...visible,
    boardEffects: buildBoardEffectSummaries(visible, authoritative, cardDb),
  };
}

/** Build the only state representation allowed to cross the socket boundary. */
export function visibleStateForPlayer(
  state: GameState,
  cardDb: Map<string, CardData>,
  playerIndex: 0 | 1
): GameState {
  const visible = filterStateForPlayer(
    stripInactiveEffects(stripInactiveProhibitions(state, cardDb), cardDb),
    playerIndex,
  );
  const players = [...visible.players] as [typeof visible.players[0], typeof visible.players[1]];
  players[playerIndex] = {
    ...players[playerIndex],
    hand: players[playerIndex].hand.map((card) => {
      const data = cardDb.get(card.cardId);
      return data
        ? {
            ...card,
            effectiveCounter: getEffectiveCounterValue(card, data, state, cardDb),
            effectiveCost: getEffectiveCost(
              data,
              state,
              card.instanceId,
              cardDb,
              true,
            ),
          }
        : card;
    }),
  };
  const waitingPrompt = buildWaitingPromptView(state, playerIndex, cardDb);
  const battlePreview = buildBattlePreview(state, playerIndex, cardDb);
  return {
    ...withBoardEffects(
      withVisibleFieldPower(
        withResolvedFieldEffectTargets({ ...visible, players }, state, cardDb),
        state,
        cardDb,
      ),
      state,
      cardDb,
    ),
    ...(waitingPrompt ? { waitingPrompt } : {}),
    ...(battlePreview ? { battlePreview } : {}),
  };
}

/**
 * Build the spectator state from both player projections, then apply explicit
 * observer semantics to private prompts, events, and in-flight Trigger state.
 * Deck order and face-down Life are re-obfuscated for BOTH players so a
 * colluding spectator cannot relay either player's private ordering.
 *
 * OPT-550 decides spectator `effectAvailability` at
 * `GameSession.broadcastFilteredState`; this pure core deliberately does not
 * set that transport-only field. OPT-552 broadcast callers must contain any
 * invariant error from this function so spectator delivery alone fails,
 * without interrupting authoritative player delivery.
 *
 * Spectators receive passive prompt state from this merged snapshot, but must
 * not receive `game:prompt` frames: those frames are calls to act and remain
 * addressed only to the responding player's socket. OPT-552 must preserve that
 * prompt-channel boundary when it adds spectator broadcast wiring.
 */
export function visibleStateForSpectator(
  state: GameState,
  cardDb: Map<string, CardData>,
): GameState {
  const stripped = stripInactiveEffects(
    stripInactiveProhibitions(state, cardDb),
    cardDb,
  );
  const playerZeroView = filterStateForPlayer(stripped, 0);
  const playerOneView = filterStateForPlayer(stripped, 1);

  return withBoardEffects(
    withVisibleFieldPower(
      withResolvedFieldEffectTargets(
        mergePlayerViewsForSpectator(
          stripped,
          playerZeroView,
          playerOneView,
        ),
        state,
        cardDb,
      ),
      state,
      cardDb,
    ),
    state,
    cardDb,
  );
}

/**
 * Merge two already-filtered player views under the spectator policy.
 * Exported so defensive invariants can be tested with impossible synthetic
 * view divergence without weakening or bypassing the production filters.
 */
export function mergePlayerViewsForSpectator(
  stripped: GameState,
  playerZeroView: GameState,
  playerOneView: GameState,
): GameState {
  if (
    playerZeroView.id !== stripped.id ||
    playerOneView.id !== stripped.id
  ) {
    throw new Error(
      "Spectator visibility invariant violated: player views do not match authoritative state id",
    );
  }
  // filterStateForPlayer preserves the receiving player's authoritative hand
  // array reference and replaces the opponent's hand with placeholders. (The
  // receiver's own tuple entry is rebuilt to redact face-down Life, OPT-901.)
  // Besides being cheap, checking both indexed owner hand references rejects
  // swapped or duplicated views.
  if (
    playerZeroView.players[0].hand !== stripped.players[0].hand ||
    playerOneView.players[1].hand !== stripped.players[1].hand
  ) {
    throw new Error(
      "Spectator visibility invariant violated: player views are not their indexed owner views",
    );
  }

  assertNoUnhandledPlayerViewDivergence(playerZeroView, playerOneView);
  assertSameSpectatorField(
    "executionContext",
    playerZeroView.executionContext,
    playerOneView.executionContext,
  );

  for (const playerIndex of [0, 1] as const) {
    for (const zone of ["leader", "characters", "stage", "trash"] as const) {
      assertSameSpectatorField(
        `players[${playerIndex}].${zone}`,
        playerZeroView.players[playerIndex][zone],
        playerOneView.players[playerIndex][zone],
      );
    }
  }

  const players = obfuscatePlayersDecksAndFaceDownLife([
    playerZeroView.players[0],
    playerOneView.players[1],
  ]);
  const turn = mergeSpectatorTurn(
    playerZeroView.turn,
    playerOneView.turn,
  );
  const eventLog = mergeSpectatorEventLog(
    playerZeroView.eventLog,
    playerOneView.eventLog,
  );
  const pendingPrompt = mergeSpectatorPrompt(
    stripped.pendingPrompt,
    playerZeroView.pendingPrompt,
    playerOneView.pendingPrompt,
  );
  assertSameSpectatorField(
    "promptRespondingPlayer",
    playerZeroView.promptRespondingPlayer,
    playerOneView.promptRespondingPlayer,
  );
  assertSameSpectatorField(
    "effectStack",
    playerZeroView.effectStack,
    playerOneView.effectStack,
  );

  // Deliberately explicit: do not replace this literal with a view spread.
  // Record<keyof ...> makes newly-added optional core fields fail type-check
  // too, forcing a deliberate spectator decision for every state field.
  return {
    id: stripped.id,
    executionContext: playerZeroView.executionContext,
    players,
    turn,
    pregame: stripped.pregame,
    activeEffects: stripped.activeEffects,
    prohibitions: stripped.prohibitions,
    scheduledActions: stripped.scheduledActions,
    oneTimeModifiers: stripped.oneTimeModifiers,
    triggerRegistry: stripped.triggerRegistry,
    eventLog,
    pendingPrompt,
    promptRespondingPlayer: playerZeroView.promptRespondingPlayer,
    effectStack: [],
    status: stripped.status,
    winner: stripped.winner,
    winReason: stripped.winReason,
    engineOutcome: stripped.engineOutcome,
    endReasonCode: stripped.endReasonCode,
    engineActionCount: stripped.engineActionCount,
  } satisfies GameState & Record<
    // `boardEffects` (OPT-1074) is derived from this merged view by
    // withBoardEffects after it returns, like effectAvailability at broadcast
    // time. `waitingPrompt` (OPT-1076) and `battlePreview` (OPT-1077) are
    // per-seat fields: a spectator waits on nobody, holds no hand, and reads
    // the merged observer prompt instead.
    keyof Omit<GameState, "effectAvailability" | "boardEffects" | "waitingPrompt" | "battlePreview" | "pendingEventActivationEvents" | "schemaVersion" | "costSemanticsVersion" | "fieldTrashSemanticsVersion">,
    unknown
  >;
}
