/**
 * Shared game types — single source of truth for both worker and client.
 *
 * App/worker initialization wire contracts live in shared/game-init.ts.
 * Engine-internal types (PendingEvent, ExecuteResult) live there too.
 */

import type { BlockerProhibition } from "./blocker-prohibition";

// ─── Zones ────────────────────────────────────────────────────────────────────

export type Zone =
  | "LEADER"
  | "CHARACTER"
  | "STAGE"
  | "COST_AREA"
  | "HAND"
  | "DECK"
  | "TRASH"
  | "LIFE"
  | "DON_DECK"
  | "REMOVED_FROM_GAME";

// ─── Card Instances ───────────────────────────────────────────────────────────

export interface CardInstance {
  instanceId: string;       // unique per game life; reset on zone change (rules §3-1-6)
  cardId: string;           // references Card.id in the card DB
  zone: Zone;
  state: "ACTIVE" | "RESTED";
  attachedDon: DonInstance[];
  turnPlayed: number | null; // for Rush check: can attack if turnPlayed === turn.number
  controller: 0 | 1;
  owner: 0 | 1;
  /** Recipient-visible, server-computed Counter value for cards in their hand. */
  effectiveCounter?: number;
  /** Canonical server-computed cost for recipient-visible hand and field cards. */
  effectiveCost?: number;
  /** Printed power before effects or owner-turn attached-DON bonuses. */
  basePower?: number;
  /** Canonical power including effects and owner-turn attached-DON bonuses. */
  effectivePower?: number;
  /** Effect-driven delta excluding any owner-turn attached-DON bonus. */
  powerDelta?: number;
}

export interface LifeCard {
  instanceId: string;
  cardId: string;
  face: "UP" | "DOWN";
}

export interface DonInstance {
  instanceId: string;
  state: "ACTIVE" | "RESTED";
  attachedTo: string | null; // CardInstance.instanceId, or null if in cost area / DON!! deck
}

// ─── Battle ───────────────────────────────────────────────────────────────────

export interface BattleContext {
  /** Explicit battle bookkeeping (v4); historical runtime constructors may omit it before conversion. */
  step?: BattleSubPhase;
  redirectWindow?: boolean;
  blockerLocked?: boolean;
  targetLocked?: boolean;
  battleId: string;
  attackerInstanceId: string;
  targetInstanceId: string;
  attackerPower: number; // computed at attack declaration
  defenderPower: number; // recomputed after counters are applied
  counterPowerAdded: number;
  /**
   * OPT-1110: Counter power given to one of the defender's other Leader or
   * Character cards (an off-target Counter drop). Keyed by instance id; only
   * present once such a Counter is used, so older saved states never carry it.
   * Power on the battle's target stays in `counterPowerAdded`.
   */
  counterPowerByInstance?: Record<string, number>;
  blockerActivated: boolean;
  // OPT-239: damage count locked at Damage Step entry. 2 for [Double Attack],
  // 1 otherwise. Decremented each time a damage is dealt to Leader life, so
  // the [Trigger] resume path knows whether another damage is still owed.
  // (A revealed [Trigger] Life card pauses the battle on a BATTLE_DAMAGE
  // effect-stack frame, OPT-963; it is no longer stored here.)
  damagesRemaining?: number;
}

export type BattleSubPhase =
  | "ATTACK_STEP"
  | "BLOCK_STEP"      // Block before Counter per rules §7-1-2, §7-1-3
  | "COUNTER_STEP"
  | "DAMAGE_STEP"
  | "END_OF_BATTLE";

// ─── Turn & Phase ─────────────────────────────────────────────────────────────

// No ATTACK phase — battles are a Main Phase sub-state (rules §6-5-2)
export type Phase = "REFRESH" | "DRAW" | "DON" | "MAIN" | "END";

export interface PerformedAction {
  actionType: string;
  timestamp: number;
  /**
   * For CHARACTER_KO records: owner of the K.O.'d character.
   * For ATTACKED records: the attacking player (OPT-413).
   * For PLAY_CARD / USE_COUNTER_EVENT / DECLARE_BLOCKER records: the player
   * who performed the action (OPT-443).
   */
  controller?: 0 | 1;
  /**
   * PLAY_CARD / USE_COUNTER_EVENT / DECLARE_BLOCKER records (OPT-443):
   * snapshot of the acted card's PRINTED properties, captured before
   * execution (zone transitions reassign instanceIds and Events leave the
   * field immediately, so a post-hoc lookup is unreliable).
   * ACTION_PERFORMED_THIS_TURN conditions scope on these. Legacy entries
   * missing the snapshot fail closed because their card category/filter
   * cannot be verified.
   */
  cardId?: string;
  /** Upper-cased printed category: "CHARACTER" | "EVENT" | "STAGE". */
  cardType?: string;
  /** Printed (base) cost — "base cost of N or more" conditions (OP15-002). */
  baseCost?: number;
  /** ATTACKED records: the attacking card. */
  attackerInstanceId?: string;
  /**
   * ATTACKED records: what the attack's FINAL target was (post-redirect) —
   * OP16-080 FAQ: a redirected attack counts against the card actually
   * battled, so this is recorded at battle end, not declaration.
   */
  targetType?: "LEADER" | "CHARACTER";
  targetController?: 0 | 1;
}


export interface TurnState {
  number: number;
  activePlayerIndex: 0 | 1;
  /**
   * OPT-366: index of the player who took the first turn of the game (set by
   * the pregame priority decision). Anchors §6-3-1 first-turn skip-draw,
   * §6-4-1 first-turn 1-DON!!, and the turn-number increment boundary.
   * Optional — read sites default to 0 so tests / legacy paths that bypass
   * the pregame flow keep their pre-OPT-366 behavior (player 0 always first).
   */
  firstPlayerIndex?: 0 | 1;
  phase: Phase;
  battleSubPhase: BattleSubPhase | null;
  battle: BattleContext | null;
  oncePerTurnUsed: Record<string, string[]>; // effectId → instanceIds used this turn
  actionsPerformedThisTurn: PerformedAction[];
  extraTurnsPending?: number;
  // Damage and replacement continuations (a revealed [Trigger] Life card, a
  // paused Double Attack, a battle-K.O. replacement, a DEAL_DAMAGE paused on
  // a Trigger window) are typed effect-stack frames since OPT-963 (game-state
  // schema version 3); the turn carries none of them.
  // Per-turn sticky flag: set to true the first time a player's deck transitions
  // to 0 cards during the current turn. Consumed by the end-of-turn defeat check
  // for Leaders with LOSS_CONDITION_MOD/DELAYED_LOSS (e.g., OP15-022 Brook).
  deckHitZeroThisTurn: [boolean, boolean];
  // OPT-257 (F4): instance IDs currently in trigger-resolution staging — Life
  // cards that have been moved to trash for an activated [Trigger] but whose
  // effect block has not yet built its candidate list. Per Bandai rulings the
  // staging card is NOT yet "in trash" for trash-targeting effects (e.g.
  // OP14-082 Trigger "Play X from trash" must not be able to pick itself).
  // Filtered out of TRASH source-zone candidates and TRASH_COUNT queries.
  // Cleared once resolveEffect returns — by then any pending prompt's valid
  // targets have already been locked in.
  triggerStagingInstanceIds?: string[];
}

// ─── Player State ─────────────────────────────────────────────────────────────

export interface PlayerState {
  playerId: string;
  leader: CardInstance;
  characters: (CardInstance | null)[];  // fixed 5 slots; null = empty
  stage: CardInstance | null;    // max 1
  donCostArea: DonInstance[];
  hand: CardInstance[];
  deck: CardInstance[];          // ordered; index 0 = top
  trash: CardInstance[];         // ordered; index 0 = top (most recent)
  donDeck: DonInstance[];
  life: LifeCard[];              // ordered; index 0 = top (first removed on damage)
  removedFromGame: CardInstance[];
  // Public by design: the game board's opponent deck-preview feature displays
  // the original composition before and during play.
  deckList: DeckListEntry[];     // original deck composition (static, never changes)
  connected: boolean;
  awayReason: "LEFT" | "DISCONNECTED" | null;
  rejoinDeadlineAt: number | null;
  sleeveUrl: string | null;
  donArtUrl: string | null;
  /** DON!! card back image. Absent on games created before it existed and
   *  when the deck uses the default DON!! back. */
  donBackUrl?: string | null;
}

export interface DeckListEntry {
  cardId: string;
  count: number;
}

// ─── Effect / Modifier stubs (populated in M4) ────────────────────────────────

// These types exist so GameState has the right shape from the start.
// M3 always holds empty arrays here; M4 fills them in.
export interface ActiveEffect {
  id: string;
  sourceCardInstanceId: string;
  appliesTo?: string[];
  modifiers?: Array<{
    type: string;
    params?: Record<string, unknown> & { keyword?: string };
  }>;
}

export interface ActiveProhibition extends BlockerProhibition {
  id: string;
  sourceCardInstanceId: string;
}

export interface ScheduledActionEntry {
  id: string;
  // Full type defined in M4
}

export interface ActiveOneTimeModifier {
  id: string;
  // Full type defined in M4
}

export interface RegisteredTrigger {
  id: string;
  sourceCardInstanceId: string;
  effectBlockId: string;
  controller: 0 | 1;
  // Full type defined in M4
}

export type EngineLimitDiagnostic =
  | {
      kind: "EFFECT_STACK_DEPTH";
      limit: number;
      observed: number;
      attemptedFrameId: string;
    }
  | {
      kind: "ACTION_BUDGET";
      limit: number;
      observed: number;
      actionType: string;
      sourceCardInstanceId: string;
    }
  | {
      /** Rule 11-1-1-1 (OPT-952): the budget ran out after a repeated game state. */
      kind: "INFINITE_LOOP";
      limit: number;
      observed: number;
      actionType: string;
      sourceCardInstanceId: string;
    }
  | {
      kind: "ENGINE_CONTRACT";
      contract: "ACTION_HANDLER" | "REPLACEMENT_DISPATCH";
      actionType?: string;
      sourceCardInstanceId?: string;
      message: string;
    };

export interface EngineTerminalOutcome {
  /**
   * ENGINE_LIMIT: a bounded engine guard (effect stack depth or action budget)
   * stopped resolution. It is not a rules draw (Decision 5).
   * INFINITE_LOOP_DRAW: rule 11-1-1-1, a loop neither player can stop
   * (OPT-952): the action budget ran out after a repeated game state.
   * ENGINE_ERROR_DRAW: an engine contract failure.
   */
  type: "ENGINE_LIMIT" | "INFINITE_LOOP_DRAW" | "ENGINE_ERROR_DRAW";
  diagnostic: EngineLimitDiagnostic;
}

/**
 * Structured end-of-game reason (OPT-978). The terminal writer stores it on
 * the state and the result path reads it instead of parsing `winReason` text.
 * The first seven values are the historical codes; stored rows keep them.
 */
export const GAME_END_REASON_CODES = [
  "LEADER_KO",
  "DECK_OUT",
  "LIFE_LOSS",
  "CONCEDE",
  "DISCONNECT_TIMEOUT",
  "FALLBACK_CONCEDE",
  "UNKNOWN",
  /** Rule 9-2-1: both players met a defeat condition at one checkpoint. */
  "JOINT_DRAW",
  /** A WIN_GAME card effect. */
  "CARD_EFFECT_WIN",
  /** OP03-040 / P-117 Nami: the winner's deck reached 0 and they won instead of losing. */
  "DECK_OUT_WIN_INSTEAD",
  /** A player left during pre-game setup. */
  "PREGAME_LEAVE",
  /** A bounded engine guard stopped resolution (not a rules draw). */
  "ENGINE_LIMIT",
  /** An engine contract failure ended the game in a draw. */
  "ENGINE_CONTRACT",
  /** Rule 11-1-1-1: an infinite loop neither player can stop (OPT-952). */
  "INFINITE_LOOP_DRAW",
] as const;

export type GameEndReasonCode = (typeof GAME_END_REASON_CODES)[number];

// ─── Game Events (Event Bus) ──────────────────────────────────────────────────

/**
 * Per-event-type payload map — single source of truth for all event payloads.
 * GameEvent and PendingEvent are both derived from this map.
 */
/** Provenance captured before a zone transition resets identity and control. */
export interface FieldMovementProvenance {
  sourceZone?: Zone;
  sourceController?: 0 | 1;
  causingController?: 0 | 1;
  movementCause?: "EFFECT" | "COST" | "RULE" | "BATTLE";
}

export interface GameEventPayloadMap {
  PHASE_CHANGED: { from: string; to: string };
  TURN_STARTED: Record<string, never>;
  TURN_ENDED: Record<string, never>;
  CARD_PLAYED: { cardId: string; cardInstanceId: string; zone: Zone; source: string; playedRested?: boolean; sourceZone?: Zone };
  CARD_KO: FieldMovementProvenance & { cardInstanceId: string; newCardInstanceId?: string; cardId: string; cause: string; causingController?: 0 | 1; causeCardInstanceId?: string; preKO_donCount: number; preKO_basePower?: number; preKO_keywords?: string[]; preKO_negated?: true; cardType?: "STAGE" };
  CARD_DRAWN: {
    cardId: string;
    cardInstanceId?: string;
    source?: string;
    /** Card whose effect made the player draw; absent for Draw Phase draws. */
    effectSourceCardId?: string;
  };
  /** `cards` lists the cards a count-only deck trash (mill) moved, by their
   *  new trash instance ids, top card first. Trashed cards are public (OPT-1059). */
  CARD_TRASHED: FieldMovementProvenance & { effectSourceCardId?: string; effectSourceController?: 0 | 1; cardId?: string; cardInstanceId?: string; newCardInstanceId?: string; count?: number; reason: string; from?: string; cards?: Array<{ instanceId: string; cardId: string }> };
  CARD_RETURNED_TO_HAND: FieldMovementProvenance & { cardInstanceId: string; newCardInstanceId?: string; cardId: string; source?: string };
  /** `face` is the Life face the card entered with; a face-down card from the deck is secret to its owner too (OPT-976). */
  CARD_ADDED_TO_LIFE: FieldMovementProvenance & { cardInstanceId: string; newCardInstanceId: string; cardId: string; face?: "UP" | "DOWN" };
  /** `sourceFace` is the side the Life card showed before it left, so the
   *  client can flip it on the way to the hand (OPT-1059). */
  CARD_ADDED_TO_HAND_FROM_LIFE: { cardId?: string; cardInstanceId?: string; count?: number; sourceFace?: "UP" | "DOWN" };
  LIFE_CARD_FACE_CHANGED: { face: "UP" | "DOWN" };
  ATTACK_DECLARED: { attackerInstanceId: string; targetInstanceId: string; attackerPower: number };
  // OPT-246: emitted at BLOCK_STEP → COUNTER_STEP boundary. Marks the
  // moment the attack target is locked in (after any [Blocker] redirect),
  // and is the firing window for "When this is attacked" effects.
  ATTACK_TARGET_FINAL: { attackerInstanceId: string; targetInstanceId: string; redirected: boolean };
  BLOCK_DECLARED: { blockerInstanceId: string };
  COUNTER_USED: { cardId: string; counterValue?: number; counterTargetInstanceId?: string; cardInstanceId?: string; type?: string };
  BATTLE_RESOLVED: Record<string, never>;
  /**
   * OPT-887: `playerIndex` is the player who DEALT the damage (the attacker's
   * controller, or the controller of the damaging effect). The player whose
   * Leader took it is `damagedPlayerIndex`; events written before OPT-887
   * lack it and are always battle damage, so the damaged player is the other
   * one (`damagedPlayerOf`).
   */
  DAMAGE_DEALT: {
    amount: number;
    /** Absent on pre-OPT-887 events, which are all battle damage. */
    damageSource?: "BATTLE" | "EFFECT";
    damagedPlayerIndex?: 0 | 1;
    /** Battle damage only: the attacking card. */
    attackerInstanceId?: string;
    attackerType?: string;
    /** Effect damage only: the card whose effect dealt the damage. */
    sourceCardInstanceId?: string;
    /** Effect damage only: true for the first point one DEAL_DAMAGE instruction deals. */
    firstDamageOfEffect?: boolean;
    target?: string;
    /**
     * The damage found 0 Life, so no Life card was checked. Only an attack's
     * first damage at 0 Life defeats the Leader (9-2-1-1); a [Double Attack]'s
     * second damage at 0 Life does not (qa_rules.md:156-158, OPT-886).
     */
    lethal?: boolean;
    /** OPT-796: true only for the first Life damage an attack deals ([Double Attack] deals two). */
    firstDamageOfAttack?: boolean;
  };
  TRIGGER_ACTIVATED: { cardId: string; activated?: boolean };
  DON_GIVEN_TO_CARD: { targetInstanceId?: string; count: number };
  /**
   * DON!! left the field area they were in (OPT-1057). Two moves share this
   * event, told apart by `to`:
   * - `DON_DECK`: a return to the DON!! deck (DON!! −X, return effects). It
   *   always carries a positive `count`, which `DON_RETURNED_TO_DON_DECK`
   *   watchers key on (triggers.ts, OPT-881).
   * - `COST_AREA`: the Refresh Phase return of attached DON!! (rule 6-2-3).
   *   It carries no `count`, so it never matches those watchers.
   * `fromCostArea`, `sources` and `donInstanceIds` say where the DON!! came from: the cost
   * area, and the cards they were attached to (Leader first, then
   * Characters in slot order). Older events carry only `count`.
   */
  DON_DETACHED: {
    count?: number;
    to?: "DON_DECK" | "COST_AREA";
    fromCostArea?: number;
    sources?: { cardInstanceId: string; count: number }[];
    /** The DON!! that moved: the `fromCostArea` cost-area DON!! first, then
     *  the attached ones in `sources` order. */
    donInstanceIds?: string[];
  };
  /** `donInstanceIds` names the placed DON!! in DON!! deck order (OPT-1057),
   *  so the board can fly each one to its own cost-area slot. */
  DON_PLACED_ON_FIELD: { count: number; donInstanceIds?: string[] };
  DON_STATE_CHANGED: Record<string, never>;
  CARD_STATE_CHANGED: { cardInstanceId?: string; targetInstanceId?: string; newState?: string; error?: string; cause?: "EFFECT" | "EFFECT_COST"; causingController?: 0 | 1; causingSource?: EffectSourceIdentity };
  POWER_MODIFIED: { targetInstanceId: string; amount?: number; value?: number };
  GAME_OVER: {
    winner?: 0 | 1 | null;
    reason: string;
    diagnostic?: EngineLimitDiagnostic;
  };
  /** `sourceFace: "DOWN"` marks a face-down Life card, secret to its owner too (OPT-933). */
  CARD_RETURNED_TO_DECK: FieldMovementProvenance & { cardInstanceId: string; newCardInstanceId?: string; cardId?: string; position?: string; sourceFace?: "UP" | "DOWN" };
  DON_SET_ACTIVE: { count: number };
  DON_RESTED: { count: number };
  CARDS_REVEALED: {
    cards: Array<{ instanceId: string; cardId: string }>;
    source?: string;
    visibility: "BOTH" | "CONTROLLER_ONLY";
    visibleTo?: 0 | 1;
  };
  EFFECTS_NEGATED: { targetInstanceIds: string[] };
  LIFE_CARD_TO_DECK: { count: number };
  LIFE_SCRIED: {
    cards: Array<{ instanceId: string; cardId: string }>;
    count: number;
  };
  LIFE_REORDERED: { orderedInstanceIds: string[] };
  ATTACK_REDIRECTED: { newTargetInstanceId: string };
  CARD_REMOVED_FROM_LIFE: { cardInstanceId: string; newCardInstanceId?: string };
  EXTRA_TURN_GRANTED: Record<string, never>;
  EVENT_ACTIVATED_FROM_HAND: { cardId?: string; cardInstanceId: string; costReducedAmount?: number };
  EVENT_MAIN_RESOLVED_FROM_TRASH: { cardId?: string; cardInstanceId: string };
  EVENT_TRIGGER_RESOLVED: { cardId?: string; cardInstanceId: string };
  LIFE_CARD_TURNED_FACE_UP: { count: number };
  LIFE_CARD_TURNED_FACE_DOWN: { count: number };
  COMBAT_VICTORY: { cardInstanceId: string; targetInstanceId: string; grantedAttributes?: Record<string, string[]> };
  CHARACTER_BATTLES: { cardInstanceId: string; targetInstanceId: string; grantedAttributes?: Record<string, string[]> };
  END_OF_BATTLE: { attackerInstanceId: string; targetInstanceId: string; aborted: boolean };
  BATTLE_ABORTED: { attackerInstanceId: string; targetInstanceId: string; reason: "ATTACKER_LEFT_FIELD" | "TARGET_LEFT_FIELD" };
  LIFE_COUNT_BECOMES_ZERO: Record<string, never>;
  DRAW_OUTSIDE_DRAW_PHASE: { count: number };
  // OPT-366: pre-game flow events
  PREGAME_PRIORITY_ROLLED: { rolls: [number, number]; priorityDeciderIndex: 0 | 1 };
  PREGAME_FIRST_PLAYER_DECIDED: { firstPlayerIndex: 0 | 1 };
  MULLIGAN_DECISION: { redrew: boolean };
  /**
   * A prompt the engine resolved itself because it had one meaningful answer
   * (an order nobody keeps, top vs bottom of a 1-card Life, a single legal
   * value, a "you may" that can do nothing). `detail` names what happened in
   * player-facing words and never carries hidden card identities.
   */
  PROMPT_AUTO_RESOLVED: { detail: string; cardId?: string };
  /**
   * OPT-1056: the player is looking at the top `count` cards of their own deck
   * (a "look at N" search or rearrange). Emitted when the selection opens.
   * `cards` lists them top first; only the looking player sees identities.
   */
  DECK_TOP_LOOKED: {
    cards: Array<{ instanceId: string; cardId: string }>;
    count: number;
  };
  /** OPT-1056: `count` looked-at cards went back to the `position` end of the
   *  player's deck, without naming them. */
  CARDS_PLACED_IN_DECK: { count: number; position: "TOP" | "BOTTOM" };
  /** OPT-1055: `playerIndex`'s deck was shuffled (effect, search, mulligan). */
  DECK_SHUFFLED: Record<string, never>;
  /**
   * OPT-1179: `playerIndex` undid a step. The rest of the state is the
   * restored snapshot. `moves` lists the cards the undo moved, so the board
   * can fly them back; a card's identity is named only when both ends are
   * public. `via` says whether the opponent accepted a request.
   */
  UNDO_APPLIED: {
    stepLabel: string;
    via: "FREE" | "ACCEPTED";
    moves: UndoCardMove[];
  };
  /** OPT-1179: the opponent declined `playerIndex`'s undo request. */
  UNDO_DECLINED: { stepLabel: string };
}

/** Where a card was or went in an undo (OPT-1179). */
export type UndoZone =
  | "HAND"
  | "DECK"
  | "TRASH"
  | "LIFE"
  | "LEADER"
  | "CHARACTER"
  | "STAGE"
  | "REMOVED"
  | "DON_DECK"
  | "DON_COST_AREA"
  | "DON_ATTACHED";

/**
 * One card an undo moved (OPT-1179). A card that changes zone gets a new
 * instance id (rules 3-1-6), so the move names both: `fromInstanceId` is the
 * card as it was before the undo and `toInstanceId` as it is after.
 */
export interface UndoCardMove {
  owner: 0 | 1;
  fromInstanceId: string;
  toInstanceId: string;
  from: UndoZone;
  to: UndoZone;
  /** Public only when neither end is a hidden zone. */
  cardId?: string;
  /** For DON!!: the card it is given to before / after the undo. */
  fromAttachedTo?: string | null;
  toAttachedTo?: string | null;
}

/** Union of all event type strings. */
export type GameEventType = keyof GameEventPayloadMap;

/** Runtime mirror used by persisted-data validators and exhaustiveness tests. */
export const ALL_GAME_EVENT_TYPES = [
  "PHASE_CHANGED",
  "TURN_STARTED",
  "TURN_ENDED",
  "CARD_PLAYED",
  "CARD_KO",
  "CARD_DRAWN",
  "CARD_TRASHED",
  "CARD_RETURNED_TO_HAND",
  "CARD_ADDED_TO_LIFE",
  "CARD_ADDED_TO_HAND_FROM_LIFE",
  "LIFE_CARD_FACE_CHANGED",
  "ATTACK_DECLARED",
  "ATTACK_TARGET_FINAL",
  "BLOCK_DECLARED",
  "COUNTER_USED",
  "BATTLE_RESOLVED",
  "DAMAGE_DEALT",
  "TRIGGER_ACTIVATED",
  "DON_GIVEN_TO_CARD",
  "DON_DETACHED",
  "DON_PLACED_ON_FIELD",
  "DON_STATE_CHANGED",
  "CARD_STATE_CHANGED",
  "POWER_MODIFIED",
  "GAME_OVER",
  "CARD_RETURNED_TO_DECK",
  "DON_SET_ACTIVE",
  "DON_RESTED",
  "CARDS_REVEALED",
  "EFFECTS_NEGATED",
  "LIFE_CARD_TO_DECK",
  "LIFE_SCRIED",
  "LIFE_REORDERED",
  "ATTACK_REDIRECTED",
  "CARD_REMOVED_FROM_LIFE",
  "EXTRA_TURN_GRANTED",
  "EVENT_ACTIVATED_FROM_HAND",
  "EVENT_MAIN_RESOLVED_FROM_TRASH",
  "EVENT_TRIGGER_RESOLVED",
  "LIFE_CARD_TURNED_FACE_UP",
  "LIFE_CARD_TURNED_FACE_DOWN",
  "COMBAT_VICTORY",
  "CHARACTER_BATTLES",
  "END_OF_BATTLE",
  "BATTLE_ABORTED",
  "LIFE_COUNT_BECOMES_ZERO",
  "DRAW_OUTSIDE_DRAW_PHASE",
  "PREGAME_PRIORITY_ROLLED",
  "PREGAME_FIRST_PLAYER_DECIDED",
  "MULLIGAN_DECISION",
  "PROMPT_AUTO_RESOLVED",
  "DECK_TOP_LOOKED",
  "CARDS_PLACED_IN_DECK",
  "DECK_SHUFFLED",
  "UNDO_APPLIED",
  "UNDO_DECLINED",
] as const satisfies readonly GameEventType[];

type _AllGameEventTypesCovered =
  Exclude<GameEventType, (typeof ALL_GAME_EVENT_TYPES)[number]> extends never
    ? true
    : never;
const _allGameEventTypesCovered: _AllGameEventTypesCovered = true;
void _allGameEventTypesCovered;

/** Fully typed game event — discriminated union keyed by `type`. */
export type GameEvent = {
  [K in GameEventType]: {
    type: K;
    playerIndex: 0 | 1;
    payload: GameEventPayloadMap[K];
    timestamp: number;
  };
}[GameEventType];

/**
 * OPT-887: the player whose Leader took a DAMAGE_DEALT. `playerIndex` is the
 * dealer; pre-OPT-887 events have no `damagedPlayerIndex` and are always
 * battle damage, dealt to the non-attacking player.
 */
export function damagedPlayerOf(event: {
  playerIndex: 0 | 1;
  payload: { damagedPlayerIndex?: 0 | 1 };
}): 0 | 1 {
  return event.payload.damagedPlayerIndex ?? (event.playerIndex === 0 ? 1 : 0);
}

/**
 * Pre-emission event shape used internally by the engine.
 * Same payload typing as GameEvent but playerIndex/payload are optional
 * (defaults applied by emitEvent).
 */
export type PendingGameEvent = {
  [K in GameEventType]: {
    type: K;
    playerIndex?: 0 | 1;
    payload?: GameEventPayloadMap[K];
    /** Immutable propagation facts copied forward as an event crosses stages. */
    propagation?: Readonly<{
      triggerScanned?: true;
      eventLogEmitted?: true;
    }>;
  };
}[GameEventType];

// ─── Effect Stack ────────────────────────────────────────────────────────────

export type EffectStackPhase =
  | "AWAITING_OPTIONAL_RESPONSE"
  | "AWAITING_COST_SELECTION"
  | "AWAITING_TARGET_SELECTION"
  | "AWAITING_ARRANGE_CARDS"
  | "AWAITING_PLAYER_CHOICE"
  | "INTERRUPTED_BY_TRIGGERS"
  | "AWAITING_TRIGGER_ORDER_SELECTION"
  // OPT-172: multi-target action paused mid-batch so a triggered effect from
  // frame N can fully resolve before frame N+1 begins (rule 6-2). Frame carries
  // a BatchResumeMarker identifying which action to re-invoke and with what
  // remaining-batch state once pendingTriggers drain.
  | "AWAITING_BATCH_RESUME"
  // OPT-963 (game-state schema version 3): a damage frame waiting for the
  // damaged player's Life [Trigger] choice (rule 8-6-2-1).
  | "AWAITING_TRIGGER_REVEAL";

export interface EffectStackFrame {
  /** Notify activation watchers only after the nested Event Main finishes. */
  eventActivationCompletion?: PendingGameEvent;
  id: string;
  sourceCardInstanceId: string;
  controller: 0 | 1;
  /** EffectBlock — typed as unknown in shared layer, cast in worker */
  effectBlock: unknown;
  phase: EffectStackPhase;

  // Action chain state
  pausedAction: unknown | null;
  remainingActions: unknown[];
  resultRefs: [string, unknown][];
  validTargets: string[];
  /** Result of the action that paused before this continuation. */
  priorActionSucceeded?: boolean;
  /**
   * OPT-963 typed continuations (game-state schema version 3), one per frame
   * kind; typed in the worker, opaque here. Never sent to clients (frames are
   * engine-only).
   */
  replacement?: unknown;
  replacementBatch?: unknown;
  battleDamage?: unknown;
  effectDamage?: unknown;

  // Cost tracking
  costs: unknown[];
  currentCostIndex: number;
  costsPaid: boolean;
  oncePerTurnMarked: boolean;
  costResultRefs: [string, { targetInstanceIds: string[]; count: number }][];

  // Queued triggers waiting to resolve after this frame
  pendingTriggers: QueuedTrigger[];

  // Simultaneous triggers awaiting player ordering choice
  simultaneousTriggers?: QueuedTrigger[];

  // Full ordering group retained while chosen effects and nested prompts resolve
  triggerOrderingGroup?: {
    triggers: QueuedTrigger[];
    resolvedTriggerIds: string[];
  };

  // Events accumulated during partial execution
  accumulatedEvents: PendingGameEvent[];
}

export interface QueuedTrigger {
  sourceCardInstanceId: string;
  orderingId?: string;
  controller: 0 | 1;
  /** EffectBlock — typed as unknown in shared layer, cast in worker */
  effectBlock: unknown;
  triggeringEvent: PendingGameEvent;
}

// ─── Pending Prompt State ─────────────────────────────────────────────────────

export interface PendingPromptState {
  /** Server-generated identity for this exact prompt instance. */
  promptId?: string;
  options: PromptOptions;
  respondingPlayer: 0 | 1;
  resumeContext: unknown; // cast to ResumeContext in worker
}

// ─── Pre-game state (OPT-366) ────────────────────────────────────────────────

/**
 * OPT-366: pre-game state machine state, surfaced on GameState so clients
 * render the priority-roll / first-or-second / mulligan overlays.
 *
 *   PRIORITY_ROLLING → PRIORITY_CHOICE → START_OF_GAME_FX → HAND_DEAL
 *   → MULLIGAN_DECISIONS → LIFE_PLACEMENT → DONE
 *
 * `pregame` is non-null only during the pre-game flow. Once DONE drains into
 * the first player's REFRESH/DRAW/DON/MAIN auto-phases, it is set to null
 * and the rest of the game proceeds normally.
 */
export type PregamePhase =
  | "PRIORITY_ROLLING"
  | "PRIORITY_CHOICE"
  | "START_OF_GAME_FX"
  | "HAND_DEAL"
  | "MULLIGAN_DECISIONS"
  | "LIFE_PLACEMENT"
  | "DONE";

export interface PregameState {
  phase: PregamePhase;
  /** Final two d6 values from the (last, non-tied) priority roll. */
  priorityRolls: [number, number] | null;
  /** Player index that won the priority roll (will choose first/second). */
  priorityDeciderIndex: 0 | 1 | null;
  /** Player index who will go first this game (set after PRIORITY_CHOICE). */
  firstPlayerIndex: 0 | 1 | null;
  /** Per-player mulligan decision. null = pending, true = redrew, false = kept. */
  mulliganDecisions: [boolean | null, boolean | null];
  /** START_OF_GAME_EFFECT resolution ledger, indexed by player. */
  startOfGameEffectsResolved: [boolean, boolean];
}

interface EngineExecutionContextBase {
  /** Persisted server-side seed used to reproduce every pseudo-random outcome. Never projected. */
  seed: string;
  /** Monotonic namespace shared by cards, frames, prompts, and runtime effects. */
  idCounter: number;
  /** Persisted logical clock origin and monotonic offset. */
  clockEpochMs: number;
  clockCounter: number;
  /** Resolver action budget, persisted across prompts. */
  actionBudget: { limit: number; consumed: number };
  /** Replay/diagnostic correlation metadata. */
  trace: { gameId: string; traceId: string };
}

/**
 * Version 1 (OPT-477): one Mulberry32 stream over a 32-bit state shared by
 * every random draw. Retained so games created under it resume and replay
 * byte-for-byte (OPT-888).
 */
export interface EngineExecutionContextV1 extends EngineExecutionContextBase {
  version: 1;
  /** Current deterministic PRNG state. */
  rngState: number;
}

/**
 * Independent random streams of a version 2 context (OPT-888). Each deck has
 * its own stream so a player's view of their own shuffles reveals nothing
 * about any other draw.
 */
export type EngineRandomStream = "pregame" | "deck0" | "deck1" | "blindHand";

/** Words consumed from each version 2 stream. */
export type EngineRandomStreamCounters = Record<EngineRandomStream, number>;

/**
 * Version 2 (OPT-888): ChaCha20 keyed by SHA-256 of the seed, one stream
 * (nonce) per purpose. The persisted state is only the per-stream word
 * counters; the key is re-derived from the seed and never stored or sent.
 */
export interface EngineExecutionContextV2 extends EngineExecutionContextBase {
  version: 2;
  rngCounters: EngineRandomStreamCounters;
}

export type EngineExecutionContext = EngineExecutionContextV1 | EngineExecutionContextV2;

// ─── Game State ───────────────────────────────────────────────────────────────

export type EffectAvailabilityStatus = "active" | "usable" | "used" | "blocked";
export type EffectBlockedReason = "COST" | "CONDITION" | "PHASE" | "ONCE_PER_TURN" | "NO_TARGET" | "PROHIBITED";
export interface EffectAvailability {
  effectId: string;
  status: EffectAvailabilityStatus;
  reason?: EffectBlockedReason;
}

export interface GameState {
  id: string;
  executionContext: EngineExecutionContext;
  players: [PlayerState, PlayerState];
  turn: TurnState;
  // OPT-366: pre-game flow state. null once the game is past §5-2-1-8.
  pregame: PregameState | null;
  // M4 stubs — always empty arrays in M3
  activeEffects: ActiveEffect[];
  prohibitions: ActiveProhibition[];
  scheduledActions: ScheduledActionEntry[];
  oneTimeModifiers: ActiveOneTimeModifier[];
  triggerRegistry: RegisteredTrigger[];
  pendingPrompt: PendingPromptState | null;
  /**
   * Public transport-only prompt ownership metadata. The engine leaves this
   * unset; `filterStateForPlayer` populates it after stripping private prompt
   * contents so non-responding clients can present waiting-state UI safely.
   */
  promptRespondingPlayer?: 0 | 1 | null;
  effectStack: EffectStackFrame[];
  // Log
  eventLog: GameEvent[];
  status: "IN_PROGRESS" | "FINISHED" | "ABANDONED";
  winner: 0 | 1 | null;
  winReason: string | null;
  /** Present when the engine, not a rule, ended the game (engine limit or contract failure). */
  engineOutcome?: EngineTerminalOutcome | null;
  /** Structured end reason written by the terminal writer (OPT-978); absent on older saves. */
  endReasonCode?: GameEndReasonCode | null;
  /** Actions executed in the current resolver sequence, persisted across prompts. */
  engineActionCount?: number;
  effectAvailability?: Record<string, EffectAvailability[]>;
  /**
   * Transport-only (OPT-1074): one entry per active buff or debuff, for the
   * board's diamonds. The engine never writes it; `visibleStateForPlayer`
   * and `visibleStateForSpectator` derive it from the visible effects and
   * prohibitions. Absent on stored state and on older saves.
   */
  boardEffects?: BoardEffectSummary[];
  /**
   * Transport-only (OPT-1076): what the waiting player may see of the prompt
   * the other player is answering. Set only on the non-responding player's
   * snapshot, by `visibleStateForPlayer`; the engine never writes it.
   */
  waitingPrompt?: WaitingPromptView | null;
  /**
   * Transport-only (OPT-1077): the open battle's outcome as it stands and
   * every change to each fighter's power, so the client renders the battle
   * line without computing anything. Derived per seat by
   * `visibleStateForPlayer`; the engine never writes it.
   */
  battlePreview?: BattlePreview | null;
}

// ─── Board effect summaries (OPT-1074) ────────────────────────────────────────

/**
 * What an active effect does, at the granularity the board draws: one diamond
 * per entry. Several prohibition types collapse into one kind when they read
 * the same way on the board (every "cannot be removed" variant is PROTECTION).
 */
export const BOARD_EFFECT_KINDS = [
  "POWER_UP",
  "POWER_DOWN",
  "POWER_SET",
  "COST_UP",
  "COST_DOWN",
  "COST_SET",
  "KEYWORD_GRANTED",
  "KEYWORD_REMOVED",
  "ATTRIBUTE_GRANTED",
  "EFFECTS_NEGATED",
  /** Cannot be K.O.'d, rested, removed from the field, or returned to hand/deck. */
  "PROTECTION",
  "CANNOT_ATTACK",
  "CANNOT_BLOCK",
  "CANNOT_BE_BLOCKED",
  "CANNOT_PLAY",
  "CANNOT_ACTIVATE",
  "CANNOT_COUNTER",
  "CANNOT_DRAW",
  "CANNOT_REFRESH",
  /** Life cannot be added, or Life cannot be taken to hand. */
  "LIFE_RESTRICTED",
  /** DON!! cannot be attached or set active. */
  "DON_RESTRICTED",
  /** A known effect with no diamond of its own yet. */
  "OTHER",
] as const;

export type BoardEffectKind = (typeof BOARD_EFFECT_KINDS)[number];

/** Green diamond or red diamond, read from the affected player's side. */
export type BoardEffectPolarity = "BUFF" | "DEBUFF";

/**
 * How long the effect lasts. `kind` is the engine's duration type; `label` is
 * written from the point of view of the effect's controller (`source.controller`),
 * so a client showing it to the other player says "your opponent's" where this
 * says "your".
 */
export interface BoardEffectDuration {
  kind:
    | "THIS_TURN"
    | "THIS_BATTLE"
    | "UNTIL_END_OF_OPPONENT_NEXT_END_PHASE"
    | "UNTIL_END_OF_OPPONENT_NEXT_TURN"
    | "UNTIL_END_OF_YOUR_NEXT_TURN"
    | "UNTIL_START_OF_YOUR_NEXT_TURN"
    | "SKIP_NEXT_REFRESH"
    | "PERMANENT"
    | "WHILE_CONDITION"
    | "UNKNOWN";
  label: string;
}

/** Origin label of the card an effect came from, per Prompt Spec §5. */
export type EffectOriginLabel =
  | "Leader effect"
  | "Character effect"
  | "Stage effect"
  | "Event effect"
  | "Effect";

export type BoardEffectOriginLabel = EffectOriginLabel;

/**
 * The card an effect came from. `cardId` is null when that card sits in a
 * hidden zone for the receiving player, so the entry names no hidden card.
 */
export interface BoardEffectSource {
  instanceId: string | null;
  cardId: string | null;
  originLabel: BoardEffectOriginLabel;
  controller: 0 | 1;
}

/**
 * One active buff or debuff on one player's side (OPT-1074). One effect that
 * covers several cards is one entry; a card with several effects produces
 * several entries. An effect that covers both sides produces one entry per
 * side.
 */
export interface BoardEffectSummary {
  /** Stable within a state: the runtime effect's id plus its modifier and side. */
  id: string;
  kind: BoardEffectKind;
  polarity: BoardEffectPolarity;
  /** The side the affected cards are on. */
  side: 0 | 1;
  /** Visible field cards this entry covers. Empty when `wholeSide` is true. */
  affectedInstanceIds: string[];
  /** True when the effect restricts the player rather than named cards. */
  wholeSide: boolean;
  /** Short description for the tooltip, e.g. "+2000 power" or "[Rush]". */
  label: string;
  /** Present on power and cost entries. */
  amount?: number;
  /** Present on keyword entries, without brackets. */
  keyword?: string;
  /** Present on attribute entries. */
  attribute?: string;
  duration: BoardEffectDuration;
  source: BoardEffectSource;
}

// ─── Card DB snapshot (loaded at game init) ───────────────────────────────────

// Minimal card data the DO needs at runtime — fetched once from the Next.js API
// on game init and stored in DO storage.
export type CardDb = Record<string, CardData>;

export interface CardData {
  id: string;
  name: string;
  type: "Leader" | "Character" | "Event" | "Stage";
  color: string[];
  cost: number | null;
  power: number | null;
  counter: number | null;
  life: number | null;
  attribute: string[];   // Strike, Slash, Ranged, Special, Wisdom (§2-4)
  types: string[];       // Tribes, e.g. ["Straw Hat Crew"] (§2-5)
  effectText: string;
  triggerText: string | null;
  keywords: KeywordSet;
  effectSchema: unknown | null; // M4: parsed effect JSON
  imageUrl: string | null;
}

export interface KeywordSet {
  rush: boolean;
  rushCharacter: boolean;  // Rush: Character variant
  doubleAttack: boolean;
  banish: boolean;
  blocker: boolean;
  trigger: boolean;        // has a [Trigger] effect on the card
  unblockable: boolean;
}

// ─── Game Actions (Client → Server) ──────────────────────────────────────────

export type GameAction =
  | { type: "ADVANCE_PHASE" }
  | { type: "PLAY_CARD"; cardInstanceId: string; position?: number }
  | { type: "ATTACH_DON"; targetInstanceId: string; count: number }
  | { type: "ACTIVATE_EFFECT"; cardInstanceId: string; effectId: string }
  | { type: "DECLARE_ATTACK"; attackerInstanceId: string; targetInstanceId: string }
  | { type: "DECLARE_BLOCKER"; blockerInstanceId: string }
  | { type: "USE_COUNTER"; cardInstanceId: string; counterTargetInstanceId: string }
  | { type: "USE_COUNTER_EVENT"; cardInstanceId: string; counterTargetInstanceId: string }
  | { type: "REVEAL_TRIGGER"; reveal: boolean; promptId?: string }  // true = reveal and activate, false = add to hand
  | { type: "ARRANGE_TOP_CARDS"; keptCardInstanceId: string; keptCardInstanceIds?: string[]; orderedInstanceIds: string[]; destination: "top" | "bottom"; promptId?: string }
  | { type: "SELECT_TARGET"; selectedInstanceIds: string[]; promptId?: string }
  | {
      type: "REDISTRIBUTE_DON";
      transfers: Array<{
        fromCardInstanceId: string;
        donInstanceId: string;
        toCardInstanceId: string;
      }>;
      promptId?: string;
    }
  | { type: "PLAYER_CHOICE"; choiceId: string; promptId?: string }
  | { type: "PASS"; promptId?: string }
  | { type: "CONCEDE" }
  | { type: "MANUAL_EFFECT"; description: string }
  | { type: "UNDO" }
  /** OPT-1179: ask the opponent to accept undoing the latest step. */
  | { type: "UNDO_REQUEST" }
  /** OPT-1179: withdraw your own pending undo request. */
  | { type: "UNDO_REQUEST_CANCEL" }
  /** OPT-1179: answer the opponent's pending undo request. */
  | { type: "UNDO_RESPONSE"; accept: boolean };

/**
 * Undo modes (OPT-1179, docs/design/UNDO-SPEC.md). LEGACY is the one-step
 * undo from before undo modes existed; games created without a mode use it.
 */
export type UndoMode = "LEGACY" | "UNLIMITED" | "ASK_AFTER_REVEAL";

/** The socket URL capability (`caps=`) a client names to answer undo requests. */
export const UNDO_REQUEST_CAPABILITY = "undo-request";

/** Why undoing a step needs the opponent's OK (UNDO-SPEC §3). */
export type UndoLineReason =
  | "REVEAL"
  | "OPPONENT_ASKED"
  | "OPPONENT_ACTED"
  | "TURN_CHANGED";

/**
 * Per-player undo state, sent with every state message (OPT-1179). `kind`
 * says what the Undo button does for this player now: undo the latest step
 * (`free`), ask the opponent (`ask`) or nothing (`none`).
 */
export interface UndoView {
  mode: UndoMode;
  kind: "free" | "ask" | "none";
  reason?: UndoLineReason;
  stepLabel?: string;
  /** A request waiting for an answer, or null. */
  request: { requester: 0 | 1; stepLabel: string } | null;
}

// ─── WebSocket messages ───────────────────────────────────────────────────────

// Server → Client
export type ServerMessage =
  | { type: "game:state"; state: GameState; canUndo?: boolean; undo?: UndoView }
  | {
      type: "game:update";
      action?: GameAction;
      state: GameState;
      canUndo?: boolean;
      undo?: UndoView;
    }
  | { type: "game:prompt"; promptId?: string; options: PromptOptions }
  | { type: "action:rejected"; action: GameAction; reason: string }
  | { type: "game:error"; message: string }
  | { type: "game:over"; winner: 0 | 1 | null; reason: string }
  | { type: "game:player_disconnected"; playerIndex: 0 | 1 }
  | { type: "game:player_reconnected"; playerIndex: 0 | 1 }
  | { type: "game:spectator_joined"; spectator: SpectatorDisplayIdentity }
  | {
      type: "game:spectator_left";
      spectator: SpectatorDisplayIdentity;
      cause: "DEPARTED" | "EJECTED";
    }
  | { type: "game:undo"; playerIndex: 0 | 1; canUndo: boolean };

export interface SpectatorDisplayIdentity {
  id: string;
  displayName: string;
}

// Client → Server
export type ClientMessage =
  | { type: "game:action"; action: GameAction }
  | { type: "game:leave" };

// ─── Prompt Options — discriminated union keyed by promptType ────────────────

export type PromptType = PromptOptions["promptType"];

export type PromptOptions =
  | SelectBlockerPrompt
  | RevealTriggerPrompt
  | ArrangeTopCardsPrompt
  | SelectTargetPrompt
  | RedistributeDonPrompt
  | PlayerChoicePrompt
  | OptionalEffectPrompt;

/**
 * Origin label of a prompt (OPT-1075, Prompt Spec §5): the source card's kind,
 * "Battle" for the Block and Counter Steps, which have no source card, and
 * "· Cost" appended while a cost is being paid. Never "Your effect": the
 * client adds "Opponent's" for the other player's card.
 */
export type PromptOriginBase =
  | "Leader effect"
  | "Character effect"
  | "Stage effect"
  | "Event effect"
  | "Trigger effect"
  | "Battle";

export type PromptOriginLabel = PromptOriginBase | `${PromptOriginBase} · Cost`;

/**
 * The three pieces of copy every prompt carries (OPT-1075). The worker writes
 * them; the client renders them and falls back to `effectDescription` only for
 * a prompt from a state saved before this.
 */
export interface PromptCopy {
  originLabel?: PromptOriginLabel;
  /** One imperative line, sentence case, under about 60 characters. */
  headline?: string;
  /** "Select {count} from {zone}". Card picks only. */
  helperLine?: string;
}

/**
 * The card whose effect raised a prompt. Attached by the session right before
 * a prompt is sent so every effect modal can name its source card. Absent for
 * pregame decisions and battle-step prompts that have no effect source.
 */
export interface PromptSourceCard {
  cardId: string;
  instanceId: string;
}

export interface SelectBlockerPrompt {
  promptType: "SELECT_BLOCKER";
  /** Prompt copy written by the worker (OPT-1075). */
  originLabel?: PromptOriginLabel;
  headline?: string;
  helperLine?: string;
  validTargets: string[];
  optional: boolean;
  timeoutMs: number;
}

export interface RevealTriggerPrompt {
  promptType: "REVEAL_TRIGGER";
  /** Prompt copy written by the worker (OPT-1075). */
  originLabel?: PromptOriginLabel;
  headline?: string;
  helperLine?: string;
  sourceCard?: PromptSourceCard;
  /** Player-facing action the prompt is for; titles the modal (OPT-779). */
  actionLabel?: string;
  cards: CardInstance[];
  effectDescription: string;
  optional: boolean;
  timeoutMs: number;
}

export interface ArrangeTopCardsPrompt {
  promptType: "ARRANGE_TOP_CARDS";
  /** Prompt copy written by the worker (OPT-1075). */
  originLabel?: PromptOriginLabel;
  headline?: string;
  helperLine?: string;
  sourceCard?: PromptSourceCard;
  /** Player-facing action the prompt is for; titles the modal (OPT-779). */
  actionLabel?: string;
  cards: CardInstance[];
  effectDescription: string;
  canSendToBottom: boolean;
  validTargets?: string[];
  restDestination?: string;
  /** How many cards may be kept/picked ("play up to N"). Defaults to 1. */
  maxKeep?: number;
  /**
   * false when the order of the unpicked cards cannot matter (they are
   * shuffled back, trashed, or rejoin a searched deck), so the client skips
   * the reorder step. Absent = the order matters.
   */
  restOrderMatters?: boolean;
}

export interface SelectTargetPrompt {
  promptType: "SELECT_TARGET";
  /** Prompt copy written by the worker (OPT-1075). */
  originLabel?: PromptOriginLabel;
  headline?: string;
  helperLine?: string;
  sourceCard?: PromptSourceCard;
  /** Player-facing action the prompt is for; titles the modal (OPT-779). */
  actionLabel?: string;
  cards: CardInstance[];
  validTargets: string[];
  effectDescription: string;
  instruction?: string;
  countMin: number;
  countMax: number;
  ctaLabel: string;
  blindSelection?: boolean;
  aggregateConstraint?: { property: "power" | "cost"; operator: "<=" | ">=" | "=="; value: number };
  uniquenessConstraint?: { field: "name" | "color" };
  /**
   * OPT-1107: the pick chooses who receives DON!! — how many each recipient
   * gets and in which state they arrive, so the client can offer dragging
   * DON!! onto a recipient. Derived when the prompt is sent; never stored.
   */
  giveDon?: { amount: number; donState: "ACTIVE" | "RESTED" };
  namedDistribution?: { names: string[] };
  dualTargets?: {
    slots: Array<{
      validIds: string[];
      countMin: number;
      countMax: number;
    }>;
  };
  /**
   * OPT-1080: this pick is the cost that opens an optional effect. Show Skip
   * beside Confirm; Skip declines the effect rather than skipping the pick.
   */
  skipDeclinesEffect?: boolean;
}

export interface RedistributeDonPrompt {
  promptType: "REDISTRIBUTE_DON";
  /** Prompt copy written by the worker (OPT-1075). */
  originLabel?: PromptOriginLabel;
  headline?: string;
  helperLine?: string;
  sourceCard?: PromptSourceCard;
  /** Player-facing action the prompt is for; titles the modal (OPT-779). */
  actionLabel?: string;
  validSourceCardIds: string[];
  validTargetCardIds: string[];
  maxTransfers: number;
  effectDescription: string;
}

/** Where an effect's source card is when its effect is offered (OPT-1108). */
export type TriggerOrderZone =
  | "LEADER"
  | "CHARACTER"
  | "STAGE"
  | "HAND"
  | "DECK"
  | "TRASH"
  | "LIFE"
  | "REMOVED";

/** One effect choice on the "Activate an effect?" row (OPT-1108). */
export interface TriggerOrderEntry {
  /** Matches the `choices[].id` it describes. */
  choiceId: string;
  /** The source card; stable even after it changed zones. */
  cardId: string;
  /** Present only while the source is still on the field. */
  instanceId?: string;
  effectBlockId: string;
  /** Index of this effect among the card's printed effects, when known. */
  effectIndex?: number;
  /** A mandatory effect: it must be activated before the row can be left. */
  required: boolean;
  /** The effect has a cost, so picking it opens a cost step. */
  hasCost: boolean;
  zone: TriggerOrderZone;
}

export interface TriggerOrderView {
  /** The event that fired the effects, e.g. "Nami was played". */
  eventLabel?: string;
  entries: TriggerOrderEntry[];
}

export interface PlayerChoicePrompt {
  promptType: "PLAYER_CHOICE";
  /** Prompt copy written by the worker (OPT-1075). */
  originLabel?: PromptOriginLabel;
  headline?: string;
  helperLine?: string;
  sourceCard?: PromptSourceCard;
  /** Player-facing action the prompt is for; titles the modal (OPT-779). */
  actionLabel?: string;
  choices: { id: string; label: string; disabled?: boolean }[];
  effectDescription: string;
  sourceEffectDescription?: string;
  source?: "PREGAME" | "EFFECT";
  /** Select a row first, then submit it from a Confirm/Skip footer. */
  confirmOrSkip?: boolean;
  /**
   * OPT-1080: this choice is the cost that opens an optional effect. Show Skip
   * beside Confirm; Skip declines the effect rather than skipping the choice.
   */
  skipDeclinesEffect?: boolean;
  /**
   * OPT-1108: on the trigger-order prompt ("Activate an effect?", PROMPT-SPEC
   * §6.5), one entry per effect choice, so the client can draw one tile per
   * card with Required tags and zone labels. Derived when the prompt is sent.
   */
  triggerOrder?: TriggerOrderView;
  /** v7 optional enhancement. Old clients retain the generic choices below;
   * old donReturn bucket metadata/grammar is never repurposed. */
  donIdentityReturn?: {
    countMin: number;
    countMax: number;
    groups: { donIds: string[]; label: string }[];
  };
  donReturn?: {
    count: number;
    sources: Array<{
      id: string;
      label: string;
      max: number;
      kind: "COST_ACTIVE" | "COST_RESTED" | "ATTACHED";
    }>;
  };
}

export interface OptionalEffectPrompt {
  promptType: "OPTIONAL_EFFECT";
  /** Prompt copy written by the worker (OPT-1075). */
  originLabel?: PromptOriginLabel;
  headline?: string;
  helperLine?: string;
  sourceCard?: PromptSourceCard;
  /** Player-facing action the prompt is for; titles the modal (OPT-779). */
  actionLabel?: string;
  effectDescription: string;
  cards?: CardInstance[];
}

/** Identity of the effect source, captured before activation costs can move it. */
export interface EffectSourceIdentity {
  instanceId: string;
  cardId: string;
  cardType: "Leader" | "Character" | "Event" | "Stage";
}

// ─── Waiting player's view of a prompt (OPT-1076) ─────────────────────────────

/**
 * How much the waiting player is told, per Prompt Spec §10.
 *
 * - EFFECT: an effect of a card on the field or a played Event. The source
 *   card, its printed effect text and its origin label come with it.
 * - LIFE_TRIGGER: an Activate-or-add-to-hand decision. Nothing else travels:
 *   a declined Trigger goes to hand unrevealed (rule 10-1-5-2).
 * - BATTLE: the Block or Counter Step. The battle itself is already in both
 *   views; no source card and no selection.
 * - DECISION: a decision with no source the waiting player may see (a pregame
 *   decision, or an effect whose source card they cannot see).
 */
export type WaitingPromptKind = "EFFECT" | "LIFE_TRIGGER" | "BATTLE" | "DECISION";

export interface WaitingPromptSource {
  instanceId: string;
  cardId: string;
  originLabel: EffectOriginLabel;
  /** The player whose card it is; the client words the label from their seat. */
  controller: 0 | 1;
}

/**
 * The redacted prompt view the waiting player's modal renders (OPT-1076).
 * It never carries card faces from a hidden zone, a valid-target list, or any
 * part of a selection in progress.
 */
export interface WaitingPromptView {
  /**
   * The pending prompt's id, so the client can tell two prompts in a row from
   * the same source apart. Opaque: it says nothing about the prompt.
   */
  promptId?: string;
  respondingPlayer: 0 | 1;
  kind: WaitingPromptKind;
  /** Present only on EFFECT, and only for a card in a public zone. */
  source?: WaitingPromptSource;
  /** The source card's printed effect text, where it has one. */
  effectText?: string;
}

// ─── Battle preview (OPT-1077) ────────────────────────────────────────────────

/**
 * What the battle would do if it resolved right now (Prompt Spec §7.4). The
 * engine computes it because it accounts for replacement effects and battle
 * prohibitions, which the client cannot see.
 *
 * - TAKE_DAMAGE: the defending Leader loses `damage` Life cards (2 with
 *   [Double Attack], capped at the Life they have).
 * - LOSE_GAME: the damage would be taken at 0 Life (rules 7-1-4-1-1-1, 9-2-1-1).
 *   A [Double Attack] at 1 Life is TAKE_DAMAGE 1: its second point finds 0
 *   Life but does not defeat (rule 7-1-4-1-1-3, OPT-886), and moves no card.
 * - KO: the defending Character is K.O.'d.
 * - NO_DAMAGE: the attacker's power is lower, so nothing happens.
 * - PREVENTED: a battle prohibition or a mandatory replacement stops the result.
 */
export type BattlePreviewOutcomeKind =
  | "TAKE_DAMAGE"
  | "LOSE_GAME"
  | "KO"
  | "NO_DAMAGE"
  | "PREVENTED";

export interface BattlePreviewOutcome {
  kind: BattlePreviewOutcomeKind;
  /** Life cards lost on TAKE_DAMAGE: 1, or 2 for [Double Attack] with 2+ Life. */
  damage?: 1 | 2;
  /** The card K.O.'d on KO. */
  koInstanceId?: string;
  /** Why the result is prevented, on PREVENTED. */
  preventedBy?: "PROHIBITION" | "REPLACEMENT";
  /**
   * True when the defender holds an optional replacement effect that may
   * still change this outcome. The outcome itself stays as it would be if
   * they declined (rule 8-1-3-4-1).
   */
  mayChange?: boolean;
}

/** One change to a fighter's power in this battle (Prompt Spec §7.4 tooltip). */
export interface BattlePowerChange {
  /**
   * The card the change comes from, or null for the DON!! bonus and for an
   * effect whose source the receiving player cannot see (OPT-1117).
   */
  sourceCardId: string | null;
  sourceInstanceId?: string;
  /** DON!! bonus, a Counter card, or an effect. */
  kind: "DON" | "COUNTER" | "EFFECT";
  /** Signed value for an added amount; the new power for a "becomes" effect. */
  amount: number;
  /** True when `amount` sets the power rather than changing it. */
  sets?: boolean;
}

export interface BattleCombatantPreview {
  instanceId: string;
  cardId: string;
  controller: 0 | 1;
  /** Printed power. */
  basePower: number;
  /** Power right now, Counters included. */
  power: number;
  powerChanges: BattlePowerChange[];
  /** `power` minus `basePower`; the changes always add up to it ("becomes" rows count as their new power minus `basePower`). */
  powerChangeTotal: number;
}

/** A Counter card in the receiving player's hand and what playing it would do. */
export interface BattleCounterOption {
  instanceId: string;
  cardId: string;
  /** Counter value, after COUNTER_GRANT rule modifications. */
  counterPower: number;
  /** The power the battle target would have with it played (§7.3 drag tag). */
  targetPowerAfter: number;
  /** False when the rules do not allow it right now (cost, CANNOT_USE_COUNTER). */
  playable: boolean;
}

export interface BattlePreview {
  battleId: string;
  step?: BattleSubPhase;
  attacker: BattleCombatantPreview;
  target: BattleCombatantPreview;
  /**
   * The battle's result, on the defender's snapshot only (OPT-1117): its
   * replacement checks can depend on the defender's hand.
   */
  outcome?: BattlePreviewOutcome;
  /**
   * The defender's own Counter cards, on the defender's snapshot only and
   * only during the Counter Step: a hand is private.
   */
  counterOptions?: BattleCounterOption[];
}
