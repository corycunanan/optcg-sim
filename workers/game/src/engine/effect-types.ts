/**
 * M4 Effect Engine — Complete TypeScript Types
 *
 * Translated from docs/game-engine/ spec files 01-11.
 * This is the canonical type system for the effect schema.
 */

import type { SharedTargetFilter } from "../../../../shared/target-filter.js";

// ─── Core Enums ───────────────────────────────────────────────────────────────

export type EffectCategory =
  | "auto"
  | "activate"
  | "permanent"
  | "replacement"
  | "rule_modification";

export type EffectZone = "FIELD" | "HAND" | "ANY";

export type Controller = "SELF" | "OPPONENT" | "EITHER" | "ANY";

export type CardColor = "RED" | "BLUE" | "GREEN" | "PURPLE" | "BLACK" | "YELLOW";

export type Attribute = "SLASH" | "STRIKE" | "RANGED" | "SPECIAL" | "WISDOM";

export type NumericOperator = "==" | "!=" | "<" | "<=" | ">" | ">=";

export type CardState = "ACTIVE" | "RESTED";

export type ChainConnector = "THEN" | "IF_DO" | "AND";

// ─── Top-Level Schema ─────────────────────────────────────────────────────────

export interface EffectSchema {
  card_id?: string;
  card_name?: string;
  card_type?: string;
  effects: EffectBlock[];
  rule_modifications?: RuleModification[];
}

export interface EffectBlock {
  id: string;
  category: EffectCategory;

  /** Verbatim clause of the card's effectText this block encodes. Enables
   * exact clause↔block mapping in the UI; falls back to the bracket heuristic
   * when absent. Must be a contiguous substring of the sanitized effectText
   * (or triggerText for TRIGGER blocks). */
  source_text?: string;

  // Activation (auto / activate)
  trigger?: Trigger;
  costs?: Cost[];

  // Conditions (all categories) — evaluated BEFORE optional activation and
  // cost payment. Use only for pre-colon/pre-cost predicates.
  conditions?: Condition;

  // OPT-437: post-colon "If ..." gate — evaluated exactly ONCE after costs
  // are fully paid, immediately before the action chain starts. When false,
  // every action in the block is skipped (Rules 8-3-1/8-3-3/4-10-1: the cost
  // is still paid; the entire post-colon remainder cannot resolve). Never
  // re-evaluated on mid-chain resumes.
  post_cost_conditions?: Condition;

  // Resolution (auto / activate)
  actions?: Action[];

  // Continuous (permanent)
  modifiers?: Modifier[];
  prohibitions?: Prohibition[];

  // Interception (replacement)
  replaces?: ReplacementTrigger;
  replacement_actions?: Action[];

  // Game rules (rule_modification)
  rule?: RuleModification;

  // Metadata
  flags?: EffectFlags;
  duration?: Duration;
  zone?: EffectZone;
}

/**
 * Block-level [Once Per Turn]. Canonical home is `flags.once_per_turn`, but
 * many schemas across sets declare it on the trigger object (the trigger
 * types also allow it) — the engine honors both placements.
 */
export function isOncePerTurnBlock(block: EffectBlock): boolean {
  if (block.flags?.once_per_turn) return true;
  const trigger = block.trigger as { once_per_turn?: boolean } | undefined;
  return trigger?.once_per_turn === true;
}

export interface EffectFlags {
  once_per_turn?: boolean;
  optional?: boolean;
  // Per-card lockout: declining this optional effect marks it used for the
  // rest of the turn (PRB02-004 Bonney ruling). Without this flag, declining
  // is a no-op and the trigger remains eligible on subsequent events.
  lock_on_decline?: boolean;
  keywords?: Keyword[];
}

// ─── Keywords ─────────────────────────────────────────────────────────────────

export type Keyword =
  | "RUSH"
  | "BLOCKER"
  | "DOUBLE_ATTACK"
  | "BANISH"
  | "UNBLOCKABLE"
  | "RUSH_CHARACTER"
  | "CAN_ATTACK_ACTIVE";

// ─── Triggers (02-TRIGGERS) ──────────────────────────────────────────────────

export type Trigger = KeywordTrigger | CustomTrigger | CompoundTrigger;

export interface KeywordTrigger {
  keyword: KeywordTriggerType;
  /**
   * Observe an attack event's subject instead of requiring the schema host.
   * WHEN_ATTACKING filters the attacker; WHEN_ATTACKED filters the final target.
   */
  source_filter?: TargetFilter;
  turn_restriction?: TurnRestriction;
  once_per_turn?: boolean;
  don_requirement?: number;
  cause?: KOCause;
}

export interface CustomTrigger {
  event: CustomEventType;
  filter?: EventFilter;
  turn_restriction?: TurnRestriction;
  once_per_turn?: boolean;
  don_requirement?: number;
  quantity_threshold?: number;
}

export interface CompoundTrigger {
  any_of: Trigger[];
}

export type TurnRestriction = "YOUR_TURN" | "OPPONENT_TURN";

export type KeywordTriggerType =
  | "ON_PLAY"
  | "WHEN_ATTACKING"
  | "WHEN_ATTACKED"
  | "ON_KO"
  | "ON_BLOCK"
  | "ON_OPPONENT_ATTACK"
  | "ACTIVATE_MAIN"
  | "MAIN_EVENT"
  | "COUNTER"
  | "COUNTER_EVENT"
  | "TRIGGER"
  | "END_OF_YOUR_TURN"
  | "END_OF_OPPONENT_TURN"
  | "START_OF_TURN";

export type CustomEventType =
  | "OPPONENT_CHARACTER_KO"
  | "ANY_CHARACTER_KO"
  | "ANY_CHARACTER_TRASHED"
  | "OPPONENT_CHARACTER_TRASHED"
  | "CHARACTER_REMOVED_FROM_FIELD"
  | "DON_RETURNED_TO_DON_DECK"
  | "DON_GIVEN_TO_CARD"
  | "EVENT_ACTIVATED_FROM_HAND"
  | "EVENT_MAIN_RESOLVED_FROM_TRASH"
  | "EVENT_TRIGGER_RESOLVED"
  | "CHARACTER_PLAYED"
  | "CARD_REMOVED_FROM_LIFE"
  | "TRIGGER_ACTIVATED"
  | "COMBAT_VICTORY"
  | "CHARACTER_BATTLES"
  | "END_OF_BATTLE"
  | "BATTLE_ABORTED"
  | "LIFE_COUNT_BECOMES_ZERO"
  | "CARD_ADDED_TO_HAND_FROM_LIFE"
  | "CARD_TRASHED_FROM_HAND"
  | "DRAW_OUTSIDE_DRAW_PHASE"
  | "CHARACTER_BECOMES_RESTED"
  | "CHARACTER_RETURNED_TO_HAND"
  | "DAMAGE_TAKEN"
  | "BLOCKER_ACTIVATED"
  | "ATTACK_DEALS_DAMAGE";

export type KOCause = "ANY" | "BATTLE" | "EFFECT" | "OPPONENT_EFFECT";

export interface EventFilter {
  /** Scope the event subject to the Character hosting this trigger. */
  target?: "SELF";
  /**
   * OPT-796: ATTACK_DEALS_DAMAGE only — bind to attacks by the card hosting
   * this trigger ("When this Leader's/Character's attack deals damage").
   * Omitted, any attack by the host's controller matches ("When you deal
   * damage", OP03-043).
   */
  attacker?: "SELF";
  controller?: Controller;
  cause?: EventCause;
  /** Causal effect source, distinct from the discarded card. */
  /**
   * OPT-1052: `name` and `card_type` narrow the source card ("by your
   * [Marshall.D.Teach] Leader's effect", OP18-080); the name honors aliases
   * and the all-names Leader rule as target filters do.
   */
  effect_source?: { controller?: Controller; traits?: string[]; name?: string; card_type?: "LEADER" | "CHARACTER" | "STAGE" | "EVENT" };
  source_card_type?: "CHARACTER";
  target_filter?: TargetFilter;
  source_zone?: string;
  includes_trigger_keyword?: boolean;
  includes_blocker_keyword?: boolean;
  attribute?: Attribute;
  /**
   * "…this Character battles your opponent's Character/Leader". On
   * END_OF_BATTLE (OPT-797) it binds the trigger to a completed battle the
   * hosting card fought in (attacker or final, post-Blocker target) and checks
   * the card on the other side; `target_filter` is then evaluated against that
   * opposing card, not the payload's target. Elsewhere it reads the live
   * battle's target.
   */
  battle_target_type?: "CHARACTER" | "LEADER";
  no_base_effect?: boolean;
  // OPT-238: filter EVENT_ACTIVATED_FROM_HAND by whether the Event's cost was
  // reduced by an effect. `true` requires costReducedAmount > 0 on the event
  // payload. Only meaningful on EVENT_ACTIVATED_FROM_HAND-matching triggers.
  cost_reduced?: boolean;
}

export type EventCause =
  | "BY_EFFECT"
  | "BY_YOUR_EFFECT"
  | "BY_OPPONENT_EFFECT"
  | "BY_CHARACTER_EFFECT"
  | "IN_BATTLE"
  | "ANY";

// ─── Conditions (03-CONDITIONS) ──────────────────────────────────────────────

export type Condition =
  | SimpleCondition
  | { all_of: Condition[] }
  | { any_of: Condition[] }
  | { not: Condition };

export type SimpleCondition =
  | LifeCountCondition
  | CharacterTotalCostCondition
  | HandCountCondition
  | TrashCountCondition
  | DeckCountCondition
  | DonFieldCountCondition
  | ActiveDonCountCondition
  | AllDonStateCondition
  | CardOnFieldCondition
  | MultipleNamedCardsCondition
  | NamedCardWithPropertyCondition
  | FieldPurityCondition
  | LeaderPropertyCondition
  | SelfPowerCondition
  | SelfCostCondition
  | SelfStateCondition
  | NoBaseEffectCondition
  | HasEffectTypeCondition
  | LacksEffectTypeCondition
  | ComparativeCondition
  | CombinedTotalCondition
  | WasPlayedThisTurnCondition
  | ActionPerformedThisTurnCondition
  | PlayMethodCondition
  | FaceUpLifeCondition
  | CardTypeInZoneCondition
  | CombinedZoneCountCondition
  | BoardWideExistenceCondition
  | RestedCardCountCondition
  | DonGivenCondition
  | TurnCountCondition
  | IsMyTurnCondition
  | SourcePropertyCondition
  | RevealedCardPropertyCondition;

export interface LifeCountCondition {
  type: "LIFE_COUNT";
  controller: Controller;
  operator: NumericOperator;
  value: number;
}

/**
 * OPT-444: sum of the controller's on-field Characters' costs (effective,
 * post-modifier — unqualified "cost" per the OPT-247 convention).
 * OP10-022 Law: "If the total cost of your Characters is 5 or more".
 */
export interface CharacterTotalCostCondition {
  type: "CHARACTER_TOTAL_COST";
  controller: Controller;
  operator: NumericOperator;
  value: number;
}

export interface HandCountCondition {
  type: "HAND_COUNT";
  controller: Controller;
  operator: NumericOperator;
  value: number;
}

export interface TrashCountCondition {
  type: "TRASH_COUNT";
  filter?: TargetFilter;
  controller: Controller;
  operator: NumericOperator;
  value: number;
}

export interface DeckCountCondition {
  type: "DECK_COUNT";
  controller: Controller;
  operator: NumericOperator;
  value: number;
}

export interface DonFieldCountCondition {
  type: "DON_FIELD_COUNT";
  controller: Controller;
  /** When present, count matching DON!! in the cost area only. */
  state?: CardState;
  operator: NumericOperator;
  value: number;
}

export interface ActiveDonCountCondition {
  type: "ACTIVE_DON_COUNT";
  controller: Controller;
  operator: NumericOperator;
  value: number;
}

export interface AllDonStateCondition {
  type: "ALL_DON_STATE";
  controller: Controller;
  required_state: CardState;
}

export interface CardOnFieldCondition {
  type: "CARD_ON_FIELD";
  controller: Controller;
  filter: TargetFilter;
  count?: { operator: NumericOperator; value: number };
  exclude_self?: boolean;
}

export interface MultipleNamedCardsCondition {
  type: "MULTIPLE_NAMED_CARDS";
  controller: Controller;
  names: string[];
}

export interface NamedCardWithPropertyCondition {
  type: "NAMED_CARD_WITH_PROPERTY";
  controller: Controller;
  name: string;
  property: {
    power?: NumericRange;
    cost?: NumericRange;
  };
}

export interface FieldPurityCondition {
  type: "FIELD_PURITY";
  controller: Controller;
  filter: TargetFilter;
}

export interface LeaderPropertyCondition {
  type: "LEADER_PROPERTY";
  controller: Controller;
  property: LeaderPropertyCheck;
}

export type LeaderPropertyCheck =
  | { power: NumericRange }
  | { color_includes: CardColor }
  | { color: CardColor }
  | { trait: string }
  | { trait_contains: string }
  | { attribute: Attribute }
  | { name: string }
  | { name_includes: string }
  | { multicolored: boolean };

export interface SelfPowerCondition {
  type: "SELF_POWER";
  operator: NumericOperator;
  value: number;
}

export interface SelfCostCondition {
  type: "SELF_COST";
  operator: NumericOperator;
  value: number;
}

export interface SelfStateCondition {
  type: "SELF_STATE";
  required_state: CardState;
}

export interface NoBaseEffectCondition {
  type: "NO_BASE_EFFECT";
}

export interface HasEffectTypeCondition {
  type: "HAS_EFFECT_TYPE";
  effect_type: EffectKeyword;
}

export interface LacksEffectTypeCondition {
  type: "LACKS_EFFECT_TYPE";
  effect_type: EffectKeyword;
}

export type EffectKeyword =
  | "ON_PLAY"
  | "WHEN_ATTACKING"
  | "ON_KO"
  | "ON_BLOCK"
  | "COUNTER"
  | "TRIGGER"
  | "ACTIVATE_MAIN"
  | "BLOCKER"
  | "RUSH"
  | "DOUBLE_ATTACK"
  | "BANISH";

export interface ComparativeCondition {
  type: "COMPARATIVE";
  metric: ComparativeMetric;
  operator: NumericOperator;
  margin?: number;
}

export type ComparativeMetric = "LIFE_COUNT" | "DON_FIELD_COUNT" | "CHARACTER_COUNT" | "HAND_COUNT";

export interface CombinedTotalCondition {
  type: "COMBINED_TOTAL";
  metric: ComparativeMetric;
  operator: NumericOperator;
  value: number;
}

export interface WasPlayedThisTurnCondition {
  type: "WAS_PLAYED_THIS_TURN";
}

export interface ActionPerformedThisTurnCondition {
  type: "ACTION_PERFORMED_THIS_TURN";
  controller: Controller;
  action: ActionReference;
  filter?: TargetFilter;
  // Card-scoping (OPT-424): when "SELF_CARD", the recorded action must have
  // been performed by the effect's own source card, not merely by a card the
  // `controller` owns. Currently honored for the ATTACKED action — OP12-020
  // Zoro's "If THIS Leader battles..." must not fire when a friendly Character
  // did the battling. Omit for player-scoped conditions (e.g. "if YOU
  // activated an Event this turn").
  source?: "SELF_CARD";
}

// CARD_TRASHED_FROM_HAND_BY_EFFECT (OPT-1034): a card left `controller`'s hand
// for the trash because of an effect (the CARD_TRASHED_FROM_HAND event's
// predicate, so activation-cost discards count and Counter/rule disposal does
// not). `controller` scopes whose hand it was; the causing player is ignored
// (ST33-004 FAQ: an opponent's effect counts). Read from this turn's event
// log rather than actionsPerformedThisTurn, so saved state is unchanged.
export type ActionReference = "ACTIVATED_EVENT" | "PLAYED_CHARACTER" | "USED_BLOCKER" | "ATTACKED" | "CHARACTER_KO" | "CARD_TRASHED_FROM_HAND_BY_EFFECT";

export interface PlayMethodCondition {
  type: "PLAY_METHOD";
  method: PlaySource;
}

export type PlaySource = "FROM_HAND" | "BY_CHARACTER_EFFECT" | "BY_EVENT_EFFECT" | "BY_EFFECT";

export interface FaceUpLifeCondition {
  type: "FACE_UP_LIFE";
  controller: Controller;
  operator?: NumericOperator;
  value?: number;
}

export interface CardTypeInZoneCondition {
  type: "CARD_TYPE_IN_ZONE";
  controller: Controller;
  card_type: "CHARACTER" | "EVENT" | "STAGE" | "LEADER";
  zone: string;
  operator: NumericOperator;
  value: number;
}

export interface CombinedZoneCountCondition {
  type: "COMBINED_ZONE_COUNT";
  controller: Controller;
  zones: string[];
  operator: NumericOperator;
  value: number;
}

export interface BoardWideExistenceCondition {
  type: "BOARD_WIDE_EXISTENCE";
  filter: TargetFilter;
  count?: { operator: NumericOperator; value: number };
}

export interface RestedCardCountCondition {
  type: "RESTED_CARD_COUNT";
  controller: Controller;
  operator: NumericOperator;
  value: number;
}

export interface DonGivenCondition {
  type: "DON_GIVEN";
  controller: Controller;
  mode: "ANY_CARD_HAS_DON" | "SPECIFIC_CARD" | "TOTAL_GIVEN";
  operator?: NumericOperator;
  value?: number;
}

export interface TurnCountCondition {
  type: "TURN_COUNT";
  controller: Controller;
  operator: NumericOperator;
  value: number;
}

export interface IsMyTurnCondition {
  type: "IS_MY_TURN";
  controller: Controller;
}

export interface SourcePropertyCondition {
  type: "SOURCE_PROPERTY";
  context: SourceContext;
  source_filter: TargetFilter;
}

export type SourceContext = "KO_BY_EFFECT" | "KO_IN_BATTLE" | "REMOVAL_BY_EFFECT" | "REST_BY_EFFECT";

export interface RevealedCardPropertyCondition {
  type: "REVEALED_CARD_PROPERTY";
  result_ref: string;
  filter?: TargetFilter;
  compare?: {
    property: "COST";
    operator: NumericOperator;
    value: number | DynamicValue;
  };
}

// ─── Numeric Ranges ───────────────────────────────────────────────────────────

export type NumericRange =
  | { operator: NumericOperator; value: number | DynamicValue }
  | { min: number; max: number }
  | { any_of: NumericRange[] };

// ─── Dynamic Values ───────────────────────────────────────────────────────────

export type DynamicValue =
  | { type: "FIXED"; value: number }
  | {
      type: "PER_COUNT";
      source: DynamicSource;
      multiplier: number;
      divisor?: number;
      filter?: TargetFilter;
      ref?: string;
    }
  | { type: "GAME_STATE"; source: GameStateSource; controller?: Controller }
  | { type: "ACTION_RESULT"; ref: string }
  | { type: "CHOSEN_VALUE"; ref: string }
  | { type: "DRAW_TO"; target_count: number };

export type DynamicSource =
  | "CARDS_TRASHED_THIS_WAY"
  | "DON_RESTED_THIS_WAY"
  | "CHARACTERS_RETURNED_THIS_WAY"
  | "CHARACTERS_KO_THIS_WAY"
  | "CARDS_PLACED_TO_DECK_THIS_WAY"
  | "EVENTS_IN_TRASH"
  | "CARDS_IN_TRASH"
  | "REVEALED_CARD_COST"
  | "DON_GIVEN_TO_TARGET"
  | "MATCHING_CARDS_ON_FIELD"
  | "MATCHING_CHARACTERS_ON_FIELD"
  | "HAND_COUNT"
  | "CHARACTERS_ON_FIELD"
  | "OPPONENT_CHARACTERS_ON_FIELD"
  | "DON_FIELD_COUNT"
  | "RESTED_DON_COUNT";

export type GameStateSource =
  | "LIFE_COUNT"
  | "OPPONENT_LIFE_COUNT"
  | "COMBINED_LIFE_COUNT"
  | "DON_FIELD_COUNT"
  | "OPPONENT_DON_FIELD_COUNT"
  | "HAND_COUNT"
  | "DECK_COUNT"
  | "RESTED_CARD_COUNT"
  | "MATCHING_CARD_COUNT"
  | "LEADER_BASE_POWER";

// ─── Actions (04-ACTIONS) ────────────────────────────────────────────────────

export interface ActionBase {
  target?: Target;
  duration?: Duration;
  chain?: ChainConnector;
  target_ref?: string;
  result_ref?: string;
  conditions?: Condition;
  requires?: ActionFeasibilityRequirement;
  /**
   * OPT-799: clause-level "you may" ("Then, you may trash 2 cards…"). After
   * the chain connector and inline `conditions` pass, the resolver asks the
   * chain's controller an OPTIONAL_EFFECT prompt scoped to this clause.
   * Declining skips only this action: later THEN clauses still resolve and an
   * IF_DO dependent is skipped (Rules 4-10-1 / 4-10-2). Top-level block
   * actions only; never combined with a selection that already allows zero
   * (`target.count` up_to / any_number, `params.optional`, `params.up_to`).
   * Block-level "you may" (before a cost, or covering the whole effect) stays
   * `flags.optional`.
   */
  optional?: true;
}

export interface ActionFeasibilityRequirement {
  type: "FULL_TARGET_COUNT";
}

/** Exhaustive action union keyed by type with its exact parameter contract. */
export type Action = {
  [K in ActionType]: ActionBase & {
    type: K;
    params?: ActionParamsMap[K];
  };
}[ActionType];

export type ActionOf<K extends ActionType> = Extract<Action, { type: K }>;

export type ActionType =
  // Card Movement
  | "DRAW"
  | "SEARCH_DECK"
  | "TRASH_CARD"
  | "KO"
  | "RETURN_TO_HAND"
  | "RETURN_TO_DECK"
  | "PLAY_CARD"
  | "ADD_TO_LIFE"
  | "MILL"
  | "REVEAL"
  | "FULL_DECK_SEARCH"
  | "DECK_SCRY"
  | "SEARCH_TRASH_THE_REST"
  | "SEARCH_AND_PLAY"
  | "PLACE_HAND_TO_DECK"
  | "REVEAL_HAND"
  | "SHUFFLE_DECK"
  // Power & Stats
  | "MODIFY_POWER"
  | "SET_BASE_POWER"
  | "MODIFY_COST"
  | "SET_POWER_TO_ZERO"
  | "SWAP_BASE_POWER"
  | "COPY_POWER"
  | "SET_COST"
  // Keywords
  | "GRANT_KEYWORD"
  | "NEGATE_EFFECTS"
  // DON!!
  | "GIVE_DON"
  | "RETURN_DON_TO_DECK"
  | "ADD_DON_FROM_DECK"
  | "SET_DON_ACTIVE"
  | "REST_DON"
  | "REDISTRIBUTE_DON"
  | "FORCE_OPPONENT_DON_RETURN"
  | "REST_OPPONENT_DON"
  | "GIVE_OPPONENT_DON_TO_OPPONENT"
  | "DISTRIBUTE_DON"
  | "RETURN_ATTACHED_DON_TO_COST"
  // State Change
  | "SET_ACTIVE"
  | "SET_REST"
  | "APPLY_PROHIBITION"
  | "REMOVE_PROHIBITION"
  // Meta / Flow
  | "PLAYER_CHOICE"
  | "OPPONENT_CHOICE"
  | "CHOOSE_VALUE"
  | "WIN_GAME"
  | "OPPONENT_ACTION"
  | "EXTRA_TURN"
  | "SCHEDULE_ACTION"
  // Life Card
  | "TURN_LIFE_FACE_UP"
  | "TURN_LIFE_FACE_DOWN"
  | "TURN_ALL_LIFE_FACE_DOWN"
  | "LIFE_SCRY"
  | "REORDER_ALL_LIFE"
  | "ADD_TO_LIFE_FROM_DECK"
  | "ADD_TO_LIFE_FROM_HAND"
  | "ADD_TO_LIFE_FROM_FIELD"
  | "PLAY_FROM_LIFE"
  | "LIFE_TO_HAND"
  | "TRASH_FROM_LIFE"
  | "DRAIN_LIFE_TO_THRESHOLD"
  | "LIFE_CARD_TO_DECK"
  | "TRASH_FACE_UP_LIFE"
  // Battle
  | "REDIRECT_ATTACK"
  | "DEAL_DAMAGE"
  | "SELF_TAKE_DAMAGE"
  // Effect / Meta
  | "ACTIVATE_EVENT_FROM_HAND"
  | "ACTIVATE_EVENT_FROM_TRASH"
  | "REUSE_EFFECT"
  | "NEGATE_TRIGGER_TYPE"
  | "GRANT_ATTRIBUTE"
  | "TRASH_FROM_HAND"
  | "RETURN_HAND_TO_DECK"
  | "GRANT_COUNTER"
  // One-time modifier
  | "APPLY_ONE_TIME_MODIFIER"
  // Effect-granted replacement
  | "APPLY_REPLACEMENT"
  // Self-play
  | "PLAY_SELF";

// Runtime-iterable mirror of the `ActionType` union — needed because TS types
// vanish at runtime and `schema-registry.ts` / `resolver.ts` both want to
// loop over every member. The two `_AllActionTypes*` checks below force the
// array and the union to stay in lockstep at compile time, so adding to
// either without the other breaks the build.
export const ALL_ACTION_TYPES = [
  // Card Movement
  "DRAW", "SEARCH_DECK", "TRASH_CARD", "KO", "RETURN_TO_HAND", "RETURN_TO_DECK",
  "PLAY_CARD", "ADD_TO_LIFE", "MILL", "REVEAL", "FULL_DECK_SEARCH", "DECK_SCRY",
  "SEARCH_TRASH_THE_REST", "SEARCH_AND_PLAY", "PLACE_HAND_TO_DECK",
  "REVEAL_HAND", "SHUFFLE_DECK",
  // Power & Stats
  "MODIFY_POWER", "SET_BASE_POWER", "MODIFY_COST", "SET_POWER_TO_ZERO",
  "SWAP_BASE_POWER", "COPY_POWER", "SET_COST",
  // Keywords
  "GRANT_KEYWORD", "NEGATE_EFFECTS",
  // DON
  "GIVE_DON", "RETURN_DON_TO_DECK", "ADD_DON_FROM_DECK", "SET_DON_ACTIVE",
  "REST_DON", "REDISTRIBUTE_DON", "FORCE_OPPONENT_DON_RETURN", "REST_OPPONENT_DON",
  "GIVE_OPPONENT_DON_TO_OPPONENT", "DISTRIBUTE_DON", "RETURN_ATTACHED_DON_TO_COST",
  // State Change
  "SET_ACTIVE", "SET_REST", "APPLY_PROHIBITION", "REMOVE_PROHIBITION",
  // Meta / Flow
  "PLAYER_CHOICE", "OPPONENT_CHOICE", "CHOOSE_VALUE", "WIN_GAME",
  "OPPONENT_ACTION", "EXTRA_TURN", "SCHEDULE_ACTION",
  // Life Card
  "TURN_LIFE_FACE_UP", "TURN_LIFE_FACE_DOWN", "TURN_ALL_LIFE_FACE_DOWN",
  "LIFE_SCRY", "REORDER_ALL_LIFE", "ADD_TO_LIFE_FROM_DECK",
  "ADD_TO_LIFE_FROM_HAND", "ADD_TO_LIFE_FROM_FIELD", "PLAY_FROM_LIFE",
  "LIFE_TO_HAND", "TRASH_FROM_LIFE", "DRAIN_LIFE_TO_THRESHOLD",
  "LIFE_CARD_TO_DECK", "TRASH_FACE_UP_LIFE",
  // Battle
  "REDIRECT_ATTACK", "DEAL_DAMAGE", "SELF_TAKE_DAMAGE",
  // Effect / Meta
  "ACTIVATE_EVENT_FROM_HAND", "ACTIVATE_EVENT_FROM_TRASH", "REUSE_EFFECT",
  "NEGATE_TRIGGER_TYPE", "GRANT_ATTRIBUTE", "TRASH_FROM_HAND",
  "RETURN_HAND_TO_DECK", "GRANT_COUNTER",
  // One-time modifier
  "APPLY_ONE_TIME_MODIFIER",
  // Effect-granted replacement
  "APPLY_REPLACEMENT",
  // Self-play
  "PLAY_SELF",
] as const satisfies readonly ActionType[];

/**
 * Action union members that intentionally do not have resolver handlers yet.
 * Authored schemas must not reference these; keeping the list in the canonical
 * type module lets boot validation and resolver drift checks share one source.
 */
export const ACTION_TYPES_WITHOUT_RESOLVER_HANDLER = [
  "RETURN_ATTACHED_DON_TO_COST",
  "GRANT_COUNTER",
  "REMOVE_PROHIBITION",
] as const satisfies readonly ActionType[];

type _AllActionTypesCovers = Exclude<ActionType, typeof ALL_ACTION_TYPES[number]> extends never ? true : never;
const _allActionTypesCovers: _AllActionTypesCovers = true;
void _allActionTypesCovers;

// ─── Action Params Map ──────────────────────────────────────────────────────
// Maps each ActionType to its typed params shape. Used by getActionParams()
// to provide type-safe access in action handlers without per-site untyped assertions.

export interface ActionParamsMap {
  DRAW: { amount: number | DynamicValue };
  SEARCH_DECK: {
    look_at?: number;
    pick?: CountMode;
    filter?: TargetFilter;
    rest_destination?: string;
    pick_destination?: string;
    face?: "UP" | "DOWN";
    /**
     * Whether the picked cards are revealed to both players. Defaults to true:
     * rule 11-2-1 requires a secret-to-secret move to be revealed, and printed
     * searches say "reveal". Set false only when the card or its FAQ says the
     * pick is not revealed (OP16-119); the owner still sees it privately.
     */
    reveal?: boolean;
  };
  TRASH_CARD: Record<string, never>;
  KO: Record<string, never>;
  RETURN_TO_HAND: Record<string, never>;
  RETURN_TO_DECK: { position?: "TOP" | "BOTTOM" };
  PLAY_CARD: {
    source_zone?: string;
    entry_state?: CardState | "PLAYER_CHOICE";
    state_distribution?: { ACTIVE?: number; RESTED?: number };
  };
  ADD_TO_LIFE: { face?: "UP" | "DOWN"; position?: "TOP" | "BOTTOM" };
  MILL: { amount?: number | DynamicValue };
  REVEAL: {
    amount?: number;
    source?: string;
    visibility?: "BOTH" | "CONTROLLER_ONLY";
  };
  FULL_DECK_SEARCH: {
    filter?: TargetFilter;
    pick?: CountMode;
    shuffle_after?: boolean;
  };
  DECK_SCRY: {
    look_at?: number;
    /** Legacy alias for look_at (OP02-056); look_at wins when both are set. */
    count?: number;
    /**
     * Where the whole looked-at group goes. The group is never split
     * (OP17-050 FAQ). Defaults to TOP_OR_BOTTOM, the printed wording of every
     * consumer except ST17-003 ("place them at the top of your deck").
     */
    destination?: "TOP" | "BOTTOM" | "TOP_OR_BOTTOM";
  };
  SEARCH_TRASH_THE_REST: {
    look_at?: number;
    pick?: CountMode;
    filter?: TargetFilter;
    rest_destination?: string;
    pick_destination?: string;
    /** Same contract as SEARCH_DECK.reveal (default true). */
    reveal?: boolean;
  };
  SEARCH_AND_PLAY: {
    look_at?: number;
    filter?: TargetFilter;
    rest_destination?: string;
    search_full_deck?: boolean;
    shuffle_after?: boolean;
    /**
     * Printed "reveal N card(s) from the top of your deck" (OPT-916): the
     * looked-at group is revealed to both players before the play choice.
     * Defaults to false, the "look at" wording, which stays controller-only.
     * The schema lint requires it exactly when the canonical text says reveal.
     */
    reveal?: boolean;
    entry_state?: CardState;
    pick?: CountMode;
    destination?: string;
  };
  PLACE_HAND_TO_DECK: {
    amount?: number;
    position?: "TOP" | "BOTTOM" | "TOP_OR_BOTTOM";
  };
  REVEAL_HAND: { amount?: number };
  SHUFFLE_DECK: Record<string, never>;

  MODIFY_POWER: { amount: number | DynamicValue };
  SET_BASE_POWER: { value: number | DynamicValue };
  MODIFY_COST: { amount: number | DynamicValue };
  SET_POWER_TO_ZERO: Record<string, never>;
  SWAP_BASE_POWER: Record<string, never>;
  COPY_POWER: {
    source?:
      | "OPPONENT_LEADER"
      | "ATTACKING_CARD"
      | "SELECTED_CHARACTER"
      | Target;
    source_target?: Target;
    source_power?: "BASE" | "EFFECTIVE";
  };
  SET_COST: { value: number | DynamicValue };

  GRANT_KEYWORD: { keyword: Keyword };
  NEGATE_EFFECTS: Record<string, never>;

  GIVE_DON: { amount?: number; don_state?: CardState };
  RETURN_DON_TO_DECK: {
    amount?: number | DynamicValue;
    /**
     * "Return DON!! … until you have N DON!! on your field" (OP08-074): return
     * max(0, field DON!! − N), resolved when the action resolves. The whole
     * field (cost area + attached) is eligible; the controller chooses.
     * Replaces `amount`.
     */
    until_count?: number | DynamicValue;
  };
  ADD_DON_FROM_DECK: { amount?: number | DynamicValue; target_state?: CardState; up_to?: boolean };
  SET_DON_ACTIVE: { amount?: number | DynamicValue; up_to?: boolean };
  REST_DON: { amount?: number };
  REDISTRIBUTE_DON: { amount?: number };
  FORCE_OPPONENT_DON_RETURN: { amount?: number };
  REST_OPPONENT_DON: { amount?: number };
  GIVE_OPPONENT_DON_TO_OPPONENT: {
    amount?: number;
    source?: "COST_AREA";
    source_filter?: TargetFilter;
  };
  DISTRIBUTE_DON: {
    /** Legacy alias of `amount_per_target`. */
    amount?: number;
    /** Each chosen target receives this many DON!! (as many as the pool allows). */
    amount_per_target?: number;
    /**
     * OPT-955: "give up to N DON!! to each of" — each target may receive 0..N
     * from one shared pool, and the controller chooses the split. Replaces
     * `amount`/`amount_per_target`.
     */
    max_per_target?: number;
    /** OPT-955: with `max_per_target`, at most this many DON!! in total. */
    max_total?: number;
    don_state?: CardState;
  };
  RETURN_ATTACHED_DON_TO_COST: Record<string, never>;

  SET_ACTIVE: Record<string, never>;
  SET_REST: Record<string, never>;
  APPLY_PROHIBITION: {
    prohibition_type: ProhibitionType;
    scope?: ProhibitionScope;
    conditional_override?: ConditionalOverride;
  };
  REMOVE_PROHIBITION: Record<string, never>;

  PLAYER_CHOICE: {
    options: Action[][];
    /** Eligibility evaluated once before choosing; must match options length. */
    option_conditions?: Condition[];
    labels?: string[];
  };
  OPPONENT_CHOICE: {
    options: Action[][];
    /** Eligibility evaluated once before choosing; must match options length. */
    option_conditions?: Condition[];
    labels?: string[];
  };
  CHOOSE_VALUE: {
    domain: "COST" | "POWER" | "NUMBER";
    constraints?: NumericRange;
    step?: number;
  };
  WIN_GAME: Record<string, never>;
  OPPONENT_ACTION: { action: Action };
  EXTRA_TURN: Record<string, never>;
  SCHEDULE_ACTION: {
    timing?: ScheduleTiming;
    action: Action;
    bound_to?: string | null;
  };

  TURN_LIFE_FACE_UP: { amount?: number; position?: "TOP" | "BOTTOM" | "ALL" };
  TURN_LIFE_FACE_DOWN: { amount?: number };
  TURN_ALL_LIFE_FACE_DOWN: Record<string, never>;
  LIFE_SCRY: { look_at?: number };
  REORDER_ALL_LIFE: Record<string, never>;
  ADD_TO_LIFE_FROM_DECK: {
    amount?: number | DynamicValue;
    face?: "UP" | "DOWN";
    position?: "TOP" | "BOTTOM";
    up_to?: boolean;
  };
  ADD_TO_LIFE_FROM_HAND: {
    amount?: number;
    face?: "UP" | "DOWN";
    position?: "TOP" | "BOTTOM";
  };
  ADD_TO_LIFE_FROM_FIELD: {
    amount?: number;
    face?: "UP" | "DOWN";
    position?: "TOP" | "BOTTOM" | "TOP_OR_BOTTOM";
  };
  PLAY_FROM_LIFE: { position?: "TOP" | "BOTTOM"; entry_state?: CardState };
  LIFE_TO_HAND: {
    amount?: number;
    position?: "TOP" | "BOTTOM" | "TOP_OR_BOTTOM";
  };
  TRASH_FROM_LIFE: {
    amount?: number | DynamicValue;
    /**
     * `ANY` (OPT-917): the chooser picks Life cards by position through the
     * target's count (`OPPONENT_LIFE`, `count: { up_to: N }`); `amount` is
     * unused. Face-down identities stay hidden in the prompt.
     */
    position?: "TOP" | "BOTTOM" | "ANY";
    controller?: Controller;
    up_to?: boolean;
  };
  DRAIN_LIFE_TO_THRESHOLD: { threshold?: number };
  LIFE_CARD_TO_DECK: { amount?: number; position?: "TOP" | "BOTTOM" };
  TRASH_FACE_UP_LIFE: Record<string, never>;

  REDIRECT_ATTACK: Record<string, never>;
  DEAL_DAMAGE: { amount?: number | DynamicValue };
  SELF_TAKE_DAMAGE: { amount?: number | DynamicValue };

  ACTIVATE_EVENT_FROM_HAND: Record<string, never>;
  ACTIVATE_EVENT_FROM_TRASH: Record<string, never>;
  REUSE_EFFECT: {
    target_effect: string;
    /**
     * OPT-1049: reuse a block of the single card in this result ref instead of
     * the source card's own block ("Activate the [Trigger] effect of the
     * revealed card", OP18-105). The card is the reused block's source and
     * stays where it is unless the reused block itself moves it.
     */
    source_ref?: string;
  };
  NEGATE_TRIGGER_TYPE: {
    trigger_type: KeywordTriggerType;
    affected_controller?: "SELF" | "OPPONENT";
  };
  GRANT_ATTRIBUTE: { attribute: Attribute };
  TRASH_FROM_HAND: {
    /** Relative to the effect controller; defaults to the hand owner. Cross-hand choices are blind. */
    chooser?: "SELF" | "OPPONENT";
    amount?: number | DynamicValue;
    optional?: boolean;
    /**
     * "Trash cards from your hand until you have N": trash exactly
     * max(0, hand − N) from the hand owner's hand, counted at resolution.
     * Replaces `amount`; the hand owner chooses (OP14-054, OP05-058).
     */
    until_count?: number;
    filter?: TargetFilter;
    _comment?: string;
  };
  RETURN_HAND_TO_DECK: { position?: "TOP" | "BOTTOM" };
  GRANT_COUNTER: Record<string, never>;

  APPLY_ONE_TIME_MODIFIER: {
    modification: Modifier;
    applies_to: RuntimeOneTimeModifier["appliesTo"];
  };
  /**
   * A resolving effect grants a replacement for the action's duration
   * ("if any of your Characters would be K.O.'d in battle during this turn,
   * you may ... instead", EB02-030). `replaces` and `replacement_actions` read
   * like a `category: "replacement"` block. The protected cards are the
   * on-field cards matching `replaces.target_filter` when the action resolves;
   * cards that arrive later are not covered (qa_eb02 EB02-030).
   */
  APPLY_REPLACEMENT: {
    replaces: ReplacementTrigger;
    replacement_actions: Action[];
    optional?: boolean;
    once_per_turn?: boolean;
  };
  PLAY_SELF: Record<string, never>;
}

/**
 * Type-safe params accessor for action handlers.
 * Replaces scattered untyped assertions with a single auditable assertion.
 */
export function getActionParams<T extends ActionType>(
  action: ActionOf<T>,
  type: T
): ActionParamsMap[T] {
  if (action.type !== type) {
    throw new Error(`Expected ${type} action params, received ${action.type}`);
  }
  return (action.params ?? {}) as ActionParamsMap[T];
}

/** Nested action branches carried by the action variants that support them. */
export function getNestedActions(action: Action): Action[] {
  switch (action.type) {
    case "PLAYER_CHOICE":
    case "OPPONENT_CHOICE":
      return action.params?.options.flat() ?? [];
    case "OPPONENT_ACTION":
    case "SCHEDULE_ACTION":
      return action.params?.action ? [action.params.action] : [];
    case "APPLY_REPLACEMENT":
      return action.params?.replacement_actions ?? [];
    case "APPLY_PROHIBITION": {
      const override = action.params?.conditional_override;
      return override && "action" in override && typeof override.action === "object"
        ? [override.action]
        : [];
    }
    default:
      return [];
  }
}

// ─── Targeting (05-TARGETING) ────────────────────────────────────────────────

export interface Target {
  type?: TargetType;
  controller?: Controller;
  count?: CountMode;
  filter?: TargetFilter;
  source_zone?: SourceZone | SourceZone[];
  self_ref?: boolean;

  // Result ref (for SELECTED_CARDS target type)
  ref?: string;

  // Advanced patterns
  aggregate_constraint?: AggregateConstraint;
  uniqueness_constraint?: UniquenessConstraint;
  dual_targets?: DualTarget[];
  named_distribution?: NamedCardDistribution;
  per_type_selection?: PerTypeSelection;
  mixed_pool?: MixedPool;
}

export type TargetType =
  | "SELF"
  | "YOUR_LEADER"
  | "OPPONENT_LEADER"
  | "CHARACTER"
  | "STAGE"
  | "LEADER_OR_CHARACTER"
  | "FIELD_CARD"
  | "ALL_YOUR_CHARACTERS"
  | "ALL_OPPONENT_CHARACTERS"
  | "CHARACTER_CARD"
  | "STAGE_CARD"
  | "EVENT_CARD"
  | "CARD_IN_HAND"
  | "CARD_IN_TRASH"
  | "CARD_ON_TOP_OF_DECK"
  | "CARD_IN_DECK"
  | "LIFE_CARD"
  | "DON_IN_COST_AREA"
  | "DON_ATTACHED"
  | "DON_IN_DON_DECK"
  | "PLAYER"
  | "SELECTED_CARDS"
  | "OPPONENT_LIFE"
  | "TRIGGERING_CARD"
  // OPT-432: the triggering card resolved in the TRASH — "play this Character
  // card from your trash" targets the exact source instance; empty (the play
  // is skipped, Rule 1-3-2) when that instance is no longer in the trash.
  | "TRIGGERING_CARD_IN_TRASH"
  // OPT-797: "the opponent's Character you battled with" — the card on the
  // other side of the battle from this effect's source, seeded from the
  // battle event (END_OF_BATTLE / COMBAT_VICTORY / CHARACTER_BATTLES).
  // Empty once that card has left the field (Rule 3-1-6).
  | "BATTLE_TARGET"
  // OPT-797: the card(s) a replacement effect is replacing the event for
  // ("you may add it to ... instead"). Seeded only inside replacement_actions.
  | "REPLACED_CARD";

/**
 * Runtime mirror of TargetType. Keep this next to the union so semantic
 * validation uses the same contract as the resolver instead of scraping the
 * TypeScript source.
 */
export const ALL_TARGET_TYPES = [
  "SELF",
  "YOUR_LEADER",
  "OPPONENT_LEADER",
  "CHARACTER",
  "STAGE",
  "LEADER_OR_CHARACTER",
  "FIELD_CARD",
  "ALL_YOUR_CHARACTERS",
  "ALL_OPPONENT_CHARACTERS",
  "CHARACTER_CARD",
  "STAGE_CARD",
  "EVENT_CARD",
  "CARD_IN_HAND",
  "CARD_IN_TRASH",
  "CARD_ON_TOP_OF_DECK",
  "CARD_IN_DECK",
  "LIFE_CARD",
  "DON_IN_COST_AREA",
  "DON_ATTACHED",
  "DON_IN_DON_DECK",
  "PLAYER",
  "SELECTED_CARDS",
  "OPPONENT_LIFE",
  "TRIGGERING_CARD",
  "TRIGGERING_CARD_IN_TRASH",
  "BATTLE_TARGET",
  "REPLACED_CARD",
] as const satisfies readonly TargetType[];

type _AllTargetTypesCoverUnion = Exclude<TargetType, typeof ALL_TARGET_TYPES[number]> extends never ? true : never;
const _allTargetTypesCoverUnion: _AllTargetTypesCoverUnion = true;
void _allTargetTypesCoverUnion;

/**
 * Well-known result_ref key holding the card that triggered the currently
 * resolving auto effect (e.g. the character played from trash for OP16-079).
 * Seeded by resolveEffect; consumed by the TRIGGERING_CARD target type.
 */
export const TRIGGERING_CARD_REF = "__triggering_card";
/**
 * OPT-797: result_ref holding the opposing combatant of the battle that
 * triggered the resolving auto effect. Seeded by resolveEffect from a battle
 * event payload; consumed by the BATTLE_TARGET target type.
 */
export const BATTLE_TARGET_REF = "__battle_target";
/**
 * OPT-797: result_ref holding the card(s) whose event a replacement effect is
 * replacing. Seeded by applyReplacement; consumed by REPLACED_CARD.
 */
export const REPLACED_CARD_REF = "__replaced_card";
/** OPT-797: trigger events whose payload names both combatants of a battle. */
export const BATTLE_TARGET_TRIGGER_EVENTS = [
  "END_OF_BATTLE",
  "COMBAT_VICTORY",
  "CHARACTER_BATTLES",
] as const;
/** Reserved provenance reference; never a selectable target result. */
export const EFFECT_SOURCE_SNAPSHOT_REF = "__effect_source_snapshot";

export type CountMode =
  | { exact: number }
  | { up_to: number }
  | { all: true }
  | { any_number: true };

export type SourceZone = "HAND" | "TRASH" | "DECK" | "DECK_TOP" | "LIFE" | "FIELD" | "DON_DECK";

export interface TargetFilter {
  // Controller scoping for filters used outside Target.controller, especially
  // replacement target_filter ("your Character would be...").
  controller?: Controller;

  // Cost filters
  cost_exact?: number | DynamicValue;
  cost_min?: number | DynamicValue;
  cost_max?: number | DynamicValue;
  cost_range?: { min: number; max: number };
  base_cost_exact?: number;
  base_cost_min?: number;
  base_cost_max?: number;

  // Power filters
  power_exact?: number | DynamicValue;
  power_min?: number | DynamicValue;
  power_max?: number | DynamicValue;
  power_range?: { min: number; max: number };
  base_power_exact?: number;
  base_power_min?: number;
  base_power_max?: number;

  // Color filters
  color?: CardColor;
  color_includes?: CardColor[];
  color_not_matching_ref?: string;

  // Trait filters
  traits?: string[];
  traits_any_of?: string[];
  traits_contains?: string[];
  traits_exclude?: string[];

  // Name filters
  name?: string;
  name_any_of?: string[];
  name_includes?: string;
  exclude_name?: string;
  exclude_self?: boolean;
  name_matching_ref?: string;

  // Keyword / ability filters
  keywords?: Keyword[];
  /**
   * "without [Keyword]" (OPT-1033): fails when the card has any listed
   * keyword at runtime — a negated printed or self-granted keyword is absent,
   * an externally granted one is present. On a K.O. watcher the K.O.'d
   * card's keywords are read as they were when it left the field.
   */
  keywords_not?: Exclude<Keyword, "CAN_ATTACK_ACTIVE">[];
  has_trigger?: boolean;
  attribute?: Attribute;
  attribute_not?: Attribute;
  has_effect?: boolean;
  no_base_effect?: boolean;
  lacks_effect_type?: string;
  has_counter?: boolean;

  // Card type filter
  card_type?: "CHARACTER" | "EVENT" | "STAGE" | "LEADER" | "DON" | string[];

  // State filters
  is_rested?: boolean;
  is_active?: boolean;
  state?: CardState;

  // DON-given filters
  don_given_count?: DonGivenFilter;

  // Ref filters
  exclude_ref?: string;

  // Play filter
  unique_names?: boolean;

  // Disjunctive (OR)
  any_of?: TargetFilter[];
}

type TargetFilterMatchesShared = TargetFilter extends SharedTargetFilter
  ? [
      Exclude<keyof TargetFilter, keyof SharedTargetFilter>,
      Exclude<keyof SharedTargetFilter, keyof TargetFilter>,
    ] extends [never, never]
    ? true
    : never
  : never;
const targetFilterMatchesShared: TargetFilterMatchesShared = true;
void targetFilterMatchesShared;

export interface DonGivenFilter {
  operator: NumericOperator;
  value: number | DynamicValue;
}

export interface AggregateConstraint {
  property: "power" | "cost";
  operator: "<=" | ">=" | "==";
  value: number | DynamicValue;
}

export interface UniquenessConstraint {
  field: "name" | "color";
}

export interface DualTarget {
  /** Overrides the parent target controller for this slot; inherits it when omitted. */
  controller?: Controller;
  filter: TargetFilter;
  count: CountMode;
}

export interface NamedCardDistribution {
  names: string[];
  shared_filter?: TargetFilter;
}

export interface PerTypeSelection {
  types: TargetType[];
  count_per_type: CountMode;
}

/**
 * OPT-792: one selection pool spanning several target types ("rest up to a
 * total of 2 of your opponent's Characters or DON!! cards"). The resolver
 * resolves each listed type as its own sub-target under the parent
 * `controller`, unions the ids, and bounds the whole selection by
 * `total_count`.
 *
 * Per-type qualifiers live in `filters`, keyed by pool type, and apply only to
 * that type — a Character cost cap never excludes DON!!, and a DON!! state
 * filter never excludes Characters. The parent `Target.filter` is not used for
 * mixed pools (schema lint rejects it). The parent `type` must be one of
 * `types` (schema lint enforces it) and is the primary type seen by consumers
 * that only read `Target.type`; the parent `count`, when present, must equal
 * `total_count`.
 */
export interface MixedPool {
  types: TargetType[];
  total_count: CountMode;
  filters?: Partial<Record<TargetType, TargetFilter>>;
}

/**
 * Target types a `mixed_pool` may union. Each is a field-presence type whose
 * sub-target resolution honors the parent controller; anything else is
 * rejected by schema lint and skipped (fail-closed) by the resolver.
 */
export const MIXED_POOL_TYPES: ReadonlySet<TargetType> = new Set<TargetType>([
  "CHARACTER",
  "LEADER_OR_CHARACTER",
  "YOUR_LEADER",
  "OPPONENT_LEADER",
  "STAGE",
  "FIELD_CARD",
  "DON_IN_COST_AREA",
]);

/** Filter keys the DON_IN_COST_AREA resolver honors; any other key is inert. */
export const DON_POOL_FILTER_KEYS: ReadonlySet<string> = new Set([
  "is_active",
  "is_rested",
]);

// ─── Costs (01-SCHEMA-OVERVIEW) ──────────────────────────────────────────────

export type Cost = SimpleCost | ChoiceCost;

interface SimpleCostFields {
  amount?: number | "ANY_NUMBER" | DynamicValue;
  filter?: TargetFilter;
  target?: Target;
  position?: "TOP" | "BOTTOM" | "TOP_OR_BOTTOM";
  // OPT-455: face for Life-destination costs (ST13-001 places face-up).
  face?: "UP" | "DOWN";
  options?: Cost[];
  card_name?: string;
}

type SimpleCostType = Exclude<CostType, "CHOICE">;

/**
 * Distribute the simple-cost shape over its type so Cost is a true
 * discriminated union. Runtime data is unchanged; TypeScript can now narrow
 * every branch without assertions and enforce exhaustive dispatch.
 */
export type SimpleCost = {
  [Type in SimpleCostType]: SimpleCostFields & { type: Type } & (
    Type extends "PLACE_OWN_CHARACTER_TO_DECK"
      ? PlaceCharacterToDeckCostFields
      : Type extends "PLACE_STAGE_TO_DECK"
        ? PlaceStageToDeckCostFields
        : Type extends "GIVE_DON" | "GIVE_OPPONENT_DON_TO_OPPONENT"
          ? GiveDonCostFields
          : Type extends "ADD_OWN_CHARACTER_TO_LIFE"
            ? AddCharacterToLifeCostFields
            : Type extends "LIFE_TO_HAND" | "TRASH_FROM_LIFE"
              ? LifeCostFields
              : Type extends "REST_CARDS"
                ? RestCardsCostFields
                : unknown
  );
}[SimpleCostType];

/**
 * OPT-1105: "rest 4 of your cards" (OP17-038) counts DON!! cards too. With
 * `include_don`, the active DON!! in the cost area join the field cards the
 * filter allows, in one pick of `amount`.
 */
interface RestCardsCostFields {
  include_don?: boolean;
}

/**
 * OPT-798: "place 1 Character ... at the bottom of the owner's deck" (no
 * "your") selects either player's Character (OP04-055, OP06-043). Omitted or
 * "SELF" keeps the historical own-Characters-only candidate set. The card
 * always moves to its OWNER's deck (rule 4-2-1-1); the paying player chooses.
 * Only this cost type accepts the field.
 */
interface PlaceCharacterToDeckCostFields {
  controller?: "SELF" | "EITHER";
}

/**
 * OPT-866: "place 1 Stage with a cost of 1 at the bottom of the owner's deck"
 * (OP06-102, OP06-111, OP06-114; no "your") selects either player's Stage
 * (qa_op06.md). Omitted or "SELF" keeps the fixed own-Stage payment. EITHER
 * makes the cost a selection: the paying player chooses, the Stage moves to
 * its OWNER's deck (rule 4-2-1-1), and the opponent's Stage honors removal
 * protections against effects.
 */
interface PlaceStageToDeckCostFields {
  controller?: "SELF" | "EITHER";
}

/**
 * OPT-828: "place 1 of your opponent's Characters ... at the top or bottom of
 * your opponent's Life cards face-up" before the colon (OP09-101). "OPPONENT"
 * offers only the opponent's Characters (removal protections honored) and the
 * card always moves to its OWNER's Life — the opponent's (rule 3-10-2-1 for
 * face-up Life). `position: "TOP_OR_BOTTOM"` lets the paying player choose the
 * end after choosing the Character. Omitted or "SELF" keeps the historical
 * own-Characters-only ST13-001 cost. Only this cost type accepts the field.
 */
interface LifeCostFields {
  /**
   * OPT-1047: "add all of your Life cards to your hand" / "trash all of your
   * Life cards" (OP18-020, OP18-117). Moves every Life card; payable only with
   * at least 1 (qa_op18.md). Replaces `amount` and never takes TOP_OR_BOTTOM.
   */
  all?: true;
}

interface AddCharacterToLifeCostFields {
  controller?: "SELF" | "OPPONENT";
}

/**
 * OPT-824: "give N active DON!! cards to 1 of your <recipient>" before the
 * colon (OP13-007, EB04-009, OP12-016/017/019). `amount` DON!! come from the
 * paying player's cost area and must be ACTIVE and unattached (rule 6-5-5-1);
 * `target` is the single recipient — one of the payer's Leader or Characters,
 * narrowed by its filter (e.g. name "Silvers Rayleigh"). The recipient is the
 * only choice: active cost-area DON!! are interchangeable. The chosen card is
 * exposed to post-colon actions as the `__cost_don_given` result ref.
 */
interface GiveDonCostFields {
  target: Target;
}

// OPT-868: GIVE_OPPONENT_DON_TO_OPPONENT reuses GiveDonCostFields — "give 1 of
// your opponent's rested DON!! cards to 1 of your opponent's Characters"
// before the colon (OP15-003/017/023). The DON!! is 1 RESTED, unattached DON!!
// from the OPPONENT's cost area (rested is intrinsic to the cost); `target` is
// the single recipient — one of the opponent's Characters. The paying player
// chooses the Character and, when the rested DON!! are distinguishable by the
// effects applied to them, which DON!! (faq_op15-eb04.md OP15-017).

export interface ChoiceCost {
  type: "CHOICE";
  options: Cost[][];
  labels?: string[];
}

export type CostType =
  | "DON_MINUS"
  | "DON_REST"
  | "VARIABLE_DON_RETURN"
  | "REST_SELF"
  | "TRASH_SELF"
  | "TRASH_FROM_HAND"
  | "TRASH_NAMED_CARD_FROM_HAND_OR_STAGE"
  | "TRASH_FROM_LIFE"
  | "PLACE_HAND_TO_DECK"
  | "REVEAL_FROM_HAND"
  | "PLAY_NAMED_CARD_FROM_HAND"
  | "REST_CARDS"
  | "REST_NAMED_CARD"
  | "KO_OWN_CHARACTER"
  | "TRASH_OWN_CHARACTER"
  | "RETURN_OWN_CHARACTER_TO_HAND"
  | "PLACE_OWN_CHARACTER_TO_DECK"
  // OPT-798: "trash N cards from the top of your deck" before the colon —
  // the paying player's deck must hold at least N cards (rule 8-3-1-3).
  | "MILL"
  // OPT-454: "place this Character at the bottom of the owner's deck" —
  // fixed to the source card, auto-pays like TRASH_SELF (no selection).
  | "PLACE_SELF_TO_DECK"
  // OPT-1051: "return this Character to the owner's hand" — fixed to the
  // source card, auto-pays like PLACE_SELF_TO_DECK (no selection).
  | "RETURN_SELF_TO_HAND"
  | "PLACE_STAGE_TO_DECK"
  // OPT-455: "add 1 of your Characters ... to the top of your Life cards"
  // OPT-828: controller "OPPONENT" — "place 1 of your opponent's Characters
  // ... at the top or bottom of your opponent's Life cards".
  | "ADD_OWN_CHARACTER_TO_LIFE"
  | "TRASH_OWN_STAGE"
  // OPT-1050: "K.O. 1 of your Stages [with a cost of N or less]" — fixed to
  // your Stage (at most one), K.O. rather than trash.
  | "KO_OWN_STAGE"
  | "PLACE_FROM_TRASH_TO_DECK"
  | "LEADER_POWER_REDUCTION"
  | "GIVE_OPPONENT_DON"
  // OPT-824: give N of your active DON!! to 1 of your Leader or Characters.
  | "GIVE_DON"
  // OPT-868: give 1 of the opponent's rested DON!! to 1 of their Characters.
  | "GIVE_OPPONENT_DON_TO_OPPONENT"
  | "RETURN_ATTACHED_DON_TO_COST"
  | "PLACE_SELF_AND_HAND_TO_DECK"
  | "PLACE_SELF_AND_TRASH_TO_DECK"
  | "LIFE_TO_HAND"
  | "REST_DON"
  | "TURN_LIFE_FACE_UP"
  | "TURN_LIFE_FACE_DOWN"
  | "CHOOSE_ONE_COST"
  | "CHOICE";

/** Runtime mirror used by authored-schema validation. */
export const ALL_COST_TYPES = [
  "DON_MINUS", "DON_REST", "VARIABLE_DON_RETURN", "REST_SELF", "TRASH_SELF",
  "TRASH_FROM_HAND", "TRASH_NAMED_CARD_FROM_HAND_OR_STAGE", "TRASH_FROM_LIFE", "PLACE_HAND_TO_DECK", "REVEAL_FROM_HAND",
  "PLAY_NAMED_CARD_FROM_HAND", "REST_CARDS", "REST_NAMED_CARD", "KO_OWN_CHARACTER",
  "TRASH_OWN_CHARACTER", "RETURN_OWN_CHARACTER_TO_HAND", "PLACE_OWN_CHARACTER_TO_DECK",
  "MILL", "PLACE_SELF_TO_DECK", "RETURN_SELF_TO_HAND", "PLACE_STAGE_TO_DECK", "ADD_OWN_CHARACTER_TO_LIFE",
  "TRASH_OWN_STAGE", "KO_OWN_STAGE", "PLACE_FROM_TRASH_TO_DECK", "LEADER_POWER_REDUCTION",
  "GIVE_OPPONENT_DON", "GIVE_DON", "GIVE_OPPONENT_DON_TO_OPPONENT", "RETURN_ATTACHED_DON_TO_COST", "PLACE_SELF_AND_HAND_TO_DECK",
  "PLACE_SELF_AND_TRASH_TO_DECK", "LIFE_TO_HAND", "REST_DON", "TURN_LIFE_FACE_UP",
  "TURN_LIFE_FACE_DOWN", "CHOOSE_ONE_COST", "CHOICE",
] as const satisfies readonly CostType[];

type _AllCostTypesCoverUnion = Exclude<CostType, typeof ALL_COST_TYPES[number]> extends never ? true : never;
const _allCostTypesCoverUnion: _AllCostTypesCoverUnion = true;
void _allCostTypesCoverUnion;

// ─── Durations (01-SCHEMA-OVERVIEW) ──────────────────────────────────────────

export type Duration =
  | { type: "THIS_TURN" }
  | { type: "THIS_BATTLE" }
  | { type: "UNTIL_END_OF_OPPONENT_NEXT_END_PHASE" }
  | { type: "UNTIL_END_OF_OPPONENT_NEXT_TURN" }
  | { type: "UNTIL_END_OF_YOUR_NEXT_TURN" }
  | { type: "UNTIL_START_OF_YOUR_NEXT_TURN" }
  | { type: "SKIP_NEXT_REFRESH" }
  | { type: "PERMANENT" }
  | { type: "WHILE_CONDITION"; condition: Condition };

export type ScheduleTiming =
  | "END_OF_THIS_TURN"
  | "END_OF_THIS_BATTLE"
  | "START_OF_NEXT_MAIN_PHASE"
  | "START_OF_OPPONENT_NEXT_MAIN_PHASE";

// ─── Modifiers (08-ENGINE-ARCHITECTURE) ──────────────────────────────────────

export type ModifierType =
  | ActionType
  | "SET_POWER"
  | "MODIFY_POWER"
  | "SET_COST"
  | "MODIFY_COST"
  | "GRANT_KEYWORD"
  | "REMOVE_KEYWORD"
  | "REPLACEMENT_EFFECT"
  | "NEGATE_EFFECTS_FLAG";

export interface Modifier {
  type: ModifierType;
  target?: Target;
  params?: Record<string, unknown>;
  duration?: Duration;
}

// ─── Prohibitions (06-PROHIBITIONS-AND-REPLACEMENTS) ─────────────────────────

export interface Prohibition {
  type: ProhibitionType;
  target?: Target;
  scope?: ProhibitionScope;
  duration?: Duration;
  conditional_override?: ConditionalOverride;
  conditions?: Condition;
}

export type ProhibitionType =
  | "CANNOT_BE_KO"
  | "CANNOT_BE_RESTED"
  | "CANNOT_BE_REMOVED_FROM_FIELD"
  | "CANNOT_ATTACK"
  | "CANNOT_BLOCK"
  | "CANNOT_BE_BLOCKED"
  | "CANNOT_PLAY_FROM_HAND"
  | "CANNOT_PLAY_CHARACTER"
  | "CANNOT_PLAY_EVENT"
  | "CANNOT_USE_COUNTER"
  | "CANNOT_USE_BLOCKER"
  | "CANNOT_ACTIVATE_EFFECT"
  | "CANNOT_ACTIVATE_ON_PLAY"
  | "CANNOT_ADD_LIFE"
  // OPT-876: enforced by isDrawProhibitedByEffect (prohibitions.ts). The bound
  // player is the drawer; BY_YOUR_EFFECT = the causing effect's controller is the
  // drawer. Draw Phase draws are exempt. Accepted scope.cause values are
  // CANNOT_DRAW_CAUSES (prohibitions.ts); others fail schema lint.
  | "CANNOT_DRAW"
  | "CANNOT_BE_PLAYED_BY_EFFECTS"
  | "CANNOT_ACTIVATE_BLOCKER"
  | "CANNOT_ADD_LIFE_TO_HAND"
  | "CANNOT_SET_DON_ACTIVE"
  | "CANNOT_LEAVE_FIELD"
  | "CANNOT_REFRESH"
  | "CANNOT_ATTACH_DON"
  | "CANNOT_BE_RETURNED_TO_HAND"
  | "CANNOT_BE_RETURNED_TO_DECK";

/**
 * OPT-864 / OPT-961 (Decision 11, rule 1-3-3): which prohibitions gate
 * feasibility before an action or cost is offered.
 *
 * - ACTIVATION: the prohibition vetoes a player's declaration (play,
 *   activate, attack, block, counter, give DON!!) or makes a cost unpayable
 *   because paying it would do the prohibited thing (8-3-1-3: a cost that
 *   cannot be paid in full cannot be paid at all). Readers:
 *   `activationProhibitionVeto` (availability, ACTIVATE_EFFECT validation),
 *   `isCostMovementProhibited` (field-exit cost targets and fixed field-exit
 *   costs) and `isLifeToHandProhibited` (LIFE_TO_HAND costs and effects), all in
 *   prohibitions.ts. CANNOT_BE_RESTED and CANNOT_ATTACH_DON are also read by
 *   their own cost checks (payability.ts, payment.ts, cost/targets.ts) and
 *   by pipeline step 2, independent of this table; named-play.ts reads
 *   CANNOT_BE_PLAYED_BY_EFFECTS directly.
 * - RESOLUTION: the prohibition only restricts what happens while an effect
 *   or rule process resolves. Rule 1-3-2 skips the impossible part, so it
 *   never vetoes an activation or a cost (CANNOT_DRAW stops the draw after
 *   the colon, not the activation).
 *
 * Every prohibition still applies when the prohibited thing would happen at
 * resolution. `opt-961-prohibition-timing-contract.test.ts` checks each
 * entry against the engine's matchers. Entries marked "assumed" have no
 * ruling in docs/rules or docs/FAQs.
 */
export type ProhibitionFeasibilityTiming = "ACTIVATION" | "RESOLUTION";

export const PROHIBITION_FEASIBILITY_TIMING: Readonly<
  Record<ProhibitionType, ProhibitionFeasibilityTiming>
> = {
  // 6-5-4: activating an effect is the prohibited declaration.
  CANNOT_ACTIVATE_EFFECT: "ACTIVATION",
  // 6-5-3: playing a card is the prohibited declaration.
  CANNOT_PLAY_FROM_HAND: "ACTIVATION",
  CANNOT_PLAY_CHARACTER: "ACTIVATION",
  CANNOT_PLAY_EVENT: "ACTIVATION",
  // 7-1-1: declaring an attack is the prohibited declaration.
  CANNOT_ATTACK: "ACTIVATION",
  // 7-1-2: activating [Blocker] is the prohibited declaration.
  CANNOT_BLOCK: "ACTIVATION",
  CANNOT_ACTIVATE_BLOCKER: "ACTIVATION",
  CANNOT_USE_BLOCKER: "ACTIVATION",
  // 7-1-3-1: activating a Counter is the prohibited declaration.
  CANNOT_USE_COUNTER: "ACTIVATION",
  // 6-5-5 (manual give) and the GIVE_DON cost (OPT-869 cost targets).
  CANNOT_ATTACH_DON: "ACTIVATION",
  // docs/FAQs/qa_rules.md:268-278: "cannot be rested" Characters cannot
  // attack, activate rest-cost effects, or activate [Blocker].
  CANNOT_BE_RESTED: "ACTIVATION",
  // 1-3-3 + 8-3-1-3: a K.O. / removal / return cost cannot be paid with a
  // card protected against that movement (cost cause; see
  // isCostMovementProhibited for the scope reading).
  CANNOT_BE_KO: "ACTIVATION",
  CANNOT_BE_REMOVED_FROM_FIELD: "ACTIVATION",
  CANNOT_LEAVE_FIELD: "ACTIVATION",
  CANNOT_BE_RETURNED_TO_HAND: "ACTIVATION",
  CANNOT_BE_RETURNED_TO_DECK: "ACTIVATION",
  // docs/FAQs/qa_op02.md:24-26, :82-84: a "Life card to hand" cost cannot be
  // paid under this prohibition. (Effect-path enforcement: see the OPT-961
  // PR Follow-ups.)
  CANNOT_ADD_LIFE_TO_HAND: "ACTIVATION",
  // 7-1-2: whether an attack can be blocked is decided in the Block Step.
  CANNOT_BE_BLOCKED: "RESOLUTION",
  // Stops the [On Play] auto effect when it would activate; the play itself
  // (6-5-3) stays legal. Assumed: no ruling names this prohibition.
  CANNOT_ACTIVATE_ON_PLAY: "RESOLUTION",
  // 4-5 + 1-3-2: the draw is skipped; activation is not vetoed.
  CANNOT_DRAW: "RESOLUTION",
  // 1-3-2: the Life addition is skipped at resolution. No cost adds Life
  // from the deck.
  CANNOT_ADD_LIFE: "RESOLUTION",
  // 1-3-3 + 8-3-1-3: a PLAY_NAMED_CARD_FROM_HAND cost cannot play a card
  // that cannot be played by effects (named-play.ts reads it directly).
  // Assumed: no ruling found for the cost case.
  CANNOT_BE_PLAYED_BY_EFFECTS: "ACTIVATION",
  // 6-2-4 Refresh Phase and set-active instructions: the state change is
  // skipped when it would happen. Assumed: no ruling found. No cost sets
  // cards active.
  CANNOT_SET_DON_ACTIVE: "RESOLUTION",
  CANNOT_REFRESH: "RESOLUTION",
};

export const REMOVAL_PROHIBITION_CAUSES = [
  "ANY", "BATTLE", "IN_BATTLE", "EFFECT", "BY_EFFECT",
  "OPPONENT_EFFECT", "BY_OPPONENT_EFFECT",
] as const;

export interface ProhibitionScope {
  cause?: KOCause | EventCause;
  controller?: Controller;
  filter?: TargetFilter;
  source_filter?: TargetFilter;
  uses_per_turn?: number;
  card_type_filter?: string;
  cost_filter?: { operator: NumericOperator; value: number };
  from_zone?: string;
  /**
   * CANNOT_ATTACK: the attack target the prohibition applies to.
   * CANNOT_ACTIVATE_BLOCKER (OPT-826): `{ type: "SELECTED_CARDS", ref? }`
   * binds the prohibition to the exact attacker(s) — the cards in result ref
   * `ref`, or, without `ref`, this action's own `target` selection.
   * OPT-899: `{ type: "YOUR_LEADER" }` binds it to the applying player's
   * Leader, resolved at apply time. Any other Target shape on a Blocker
   * prohibition is not enforced by the engine.
   */
  when_attacking?: Target;
  // OPT-260: keyword trigger type negated by NEGATE_TRIGGER_TYPE (OP09-081).
  triggerType?: KeywordTriggerType;
}

export type ConditionalOverride = Condition | { action: Action };

// ─── Replacement Effects (06-PROHIBITIONS-AND-REPLACEMENTS) ──────────────────

export interface ReplacementTrigger {
  event: ReplacementEvent;
  target_filter?: TargetFilter;
  cause_filter?: CauseFilter;
}

export type ReplacementEvent =
  | "WOULD_BE_KO"
  | "WOULD_BE_REMOVED_FROM_FIELD"
  | "WOULD_LEAVE_FIELD"
  | "WOULD_BE_RESTED"
  | "WOULD_LOSE_GAME"
  | "WOULD_TAKE_DAMAGE"
  | "LIFE_ADDED_TO_HAND";

/**
 * What caused the replaced event (rules §8-1-3-4). `BATTLE` is the battle-result
 * K.O. of rules §7-1-4-1-2 ("K.O.'d in battle"); an effect that K.O.s a card
 * while a battle is in progress is still an effect K.O. (OPT-825).
 */
export type CauseFilterBy = "OPPONENT_EFFECT" | "ANY_EFFECT" | "BATTLE" | "ANY";

/** Runtime mirror used by replacement-parameter validation. */
export const ALL_CAUSE_FILTER_BY = [
  "OPPONENT_EFFECT", "ANY_EFFECT", "BATTLE", "ANY",
] as const satisfies readonly CauseFilterBy[];

type _AllCauseFilterByCoverUnion = Exclude<CauseFilterBy, typeof ALL_CAUSE_FILTER_BY[number]> extends never ? true : never;
const _allCauseFilterByCoverUnion: _AllCauseFilterByCoverUnion = true;
void _allCauseFilterByCoverUnion;

export interface CauseFilter {
  by: CauseFilterBy;
  source_card_type?: "CHARACTER";
}

// ─── Rule Modifications (07-RULE-MODIFICATIONS) ─────────────────────────────

export type RuleModification =
  | NameAlias
  | CounterGrant
  | DeckRestriction
  | CopyLimitOverride
  | DonDeckSizeOverride
  | DonPhaseBehavior
  | LossConditionMod
  | StartOfGameEffect
  | TriggerTypeNegation
  | PlayStateMod
  | DamageRuleMod
  | TreatedAsAllIdentities;

export interface NameAlias {
  rule_type: "NAME_ALIAS";
  aliases: string[];
}

export interface CounterGrant {
  rule_type: "COUNTER_GRANT";
  value: number;
  filter: TargetFilter;
}

export interface DeckRestriction {
  rule_type: "DECK_RESTRICTION";
  restriction: "CANNOT_INCLUDE" | "ONLY_INCLUDE";
  filter: TargetFilter;
}

export interface CopyLimitOverride {
  rule_type: "COPY_LIMIT_OVERRIDE";
  limit: "UNLIMITED";
}

export interface DonDeckSizeOverride {
  rule_type: "DON_DECK_SIZE_OVERRIDE";
  size: number;
}

export interface DonPhaseBehavior {
  rule_type: "DON_PHASE_BEHAVIOR";
  condition?: Condition;
  count: number;
  destination: "GIVEN_TO_LEADER" | "GIVEN_TO_CHARACTER" | "PLACED_RESTED";
}

export interface LossConditionMod {
  rule_type: "LOSS_CONDITION_MOD";
  trigger_event: "DECK_OUT";
  modification: "WIN_INSTEAD" | "DELAYED_LOSS";
}

export interface StartOfGameEffect {
  rule_type: "START_OF_GAME_EFFECT";
  actions: Action[];
  /** Player-facing clause shown on prompts raised by these actions.
   * Prompt-only. Unlike EffectBlock.source_text this may be a sub-clause
   * fragment and is never used for clause highlighting. */
  prompt_text?: string;
}

export interface TriggerTypeNegation {
  rule_type: "TRIGGER_TYPE_NEGATION";
  trigger_type: KeywordTriggerType;
  affected_controller: Controller;
}

export interface PlayStateMod {
  rule_type: "PLAY_STATE_MOD";
  card_type: "CHARACTER" | "STAGE" | "ANY";
  entry_state: "RESTED";
}

export interface DamageRuleMod {
  rule_type: "DAMAGE_RULE_MOD";
  applies_to: "FACE_UP_LIFE";
  destination: "DECK_BOTTOM" | "TRASH";
  instead_of: "HAND";
}

/**
 * OPT-227: Leaders (typically OP-15 Enel archetype) whose effect reads
 * "This Leader is treated as a card with all card names, types, and attributes."
 *
 * The blanket satisfies positive identity checks and — per Bandai rulings — is
 * NOT asymmetric: when the blanket Leader attacks into "cannot be K.O.'d by
 * Slash" it still counts as Slash, so the defender's protection applies (i.e.
 * Leader cannot KO). Positive filters like `{ name: "X" }`, `{ traits: [...] }`,
 * `{ attribute: "Y" }` match; negative filters like `exclude_name`,
 * `attribute_not`, `traits_exclude` exclude such cards for the same reason.
 */
export interface TreatedAsAllIdentities {
  rule_type: "TREATED_AS_ALL_IDENTITIES";
  names?: boolean;
  types?: boolean;
  attributes?: boolean;
}

// ─── Runtime Effect State (08-ENGINE-ARCHITECTURE) ───────────────────────────

export interface RuntimeActiveEffect {
  id: string;
  sourceCardInstanceId: string;
  sourceEffectBlockId: string;
  category: EffectCategory;
  modifiers: Modifier[];
  conditions?: Condition;  // block-level conditions, re-evaluated at runtime
  duration: Duration;
  expiresAt: ExpiryTiming;
  controller: 0 | 1;
  appliesTo: string[];  // target CardInstance.instanceIds
  timestamp: number;
}

// `player` marks whose turn (or refresh) the expiry is anchored to. With
// per-round turn numbering (OPT-366) both seats share a turn.number, so a bare
// turn can't distinguish the two turns of a round — seatless entries (legacy
// persisted state) fall back to a turn-only comparison in shouldExpire.
export type ExpiryTiming =
  | { wave: "END_OF_END_PHASE"; turn: number; player?: 0 | 1 }
  | { wave: "END_OF_TURN"; turn: number; player?: 0 | 1 }
  | { wave: "REFRESH_PHASE"; turn: number; player?: 0 | 1 }
  | { wave: "END_OF_BATTLE"; battleId: string }
  | { wave: "SOURCE_LEAVES_ZONE" }
  | { wave: "CONDITION_FALSE" }
  | { wave: "NEVER" };

export interface RuntimeProhibition {
  id: string;
  sourceCardInstanceId: string;
  sourceEffectBlockId: string;
  prohibitionType: ProhibitionType;
  scope: ProhibitionScope;
  duration: Duration;
  /**
   * Expiry stamped at creation (OPT-408) — "next turn" anchors can't be
   * recomputed at check time. Optional: legacy persisted prohibitions fall
   * back to a check-time computation in expireProhibitions.
   */
  expiresAt?: ExpiryTiming;
  controller: 0 | 1;
  /**
   * OPT-924: the player who controls the effect that created this
   * prohibition, when it differs from `controller`. Only NEGATE_TRIGGER_TYPE
   * writes it: it stores the affected player in `controller` (the trigger
   * negation check reads it), while the End Phase expiry step belongs to the
   * owner (rule 6-6-1-2). Read through `prohibitionOwner` (duration-tracker.ts).
   */
  ownerController?: 0 | 1;
  appliesTo: string[];  // CardInstance.instanceIds or player indices
  /**
   * OPT-826: attacker binding of a Blocker prohibition authored with
   * `scope.when_attacking: { type: "SELECTED_CARDS" }` ("if the selected
   * card attacks during this turn, your opponent cannot activate
   * [Blocker]"). Frozen at APPLY_PROHIBITION time from the result ref (or the
   * action's own selection), so it survives serialization and expires with
   * the prohibition. The Blocker check compares the current battle's attacker
   * against it — a card that leaves and returns is a new instance (§3-1-6)
   * and is not covered. OPT-899: also set by `when_attacking: { type:
   * "YOUR_LEADER" }` (OP13-057), which freezes the applying player's Leader
   * instance id. Absent on every other prohibition.
   */
  attackerInstanceIds?: string[];
  /**
   * OPT-451: Population target carried from the authored prohibition (e.g.
   * P-084's "all Characters with a cost of 3 or 4"). When `appliesTo` is
   * empty and this is set, coverage re-resolves against the live board at
   * match time — like modifier auras — so cards entering play later are
   * still covered.
   */
  target?: Target;
  /**
   * OPT-451: Block-level (and prohibition-level) conditions, re-evaluated at
   * match time — mirrors RuntimeActiveEffect.conditions.
   */
  conditions?: Condition;
  usesRemaining: number | null;
  conditionalOverride?: ConditionalOverride | null;
}

export interface RuntimeScheduledAction {
  /** Immutable pre-cost origin; absent on historical obligations. */
  sourceCardSnapshot?: import("../types.js").CardInstance;
  sourceIdentity?: import("../types.js").QueuedSourceSnapshot;
  id: string;
  timing: ScheduleTiming;
  action: Action;
  boundToInstanceId: string | null;
  sourceEffectId: string;
  controller: 0 | 1;
}

export interface RuntimeOneTimeModifier {
  id: string;
  appliesTo: {
    // PLAY_CARD is an explicit paid-play scope; MODIFY_COST remains a legacy scope.
    action?: ModifierType | "PLAY_CARD";
    source_zone?: "HAND";
    filter?: TargetFilter;
    controller?: Controller;
    card_type?: "CHARACTER" | "EVENT" | "STAGE" | "LEADER";
  };
  modification: Modifier;
  expires: Duration;
  consumed: boolean;
  controller: 0 | 1;
}

export interface RuntimeRegisteredTrigger {
  id: string;
  sourceCardInstanceId: string;
  effectBlockId: string;
  trigger: Trigger;
  effectBlock: EffectBlock;
  zone: EffectZone;
  controller: 0 | 1;
}

// ─── Effect Resolution Context ───────────────────────────────────────────────

export interface EffectResolutionContext {
  sourceCardInstanceId: string;
  sourceEffectBlockId: string;
  controller: 0 | 1;
  resultRefs: Map<string, EffectResult>;
  costResults: CostResult;
}

/**
 * Last-known identity of a card an action exposed. REVEAL snapshots the card
 * in place (a deck/Life top card, or the chosen hand cards for a CARD_IN_HAND
 * target, OPT-999); MILL snapshots the card it actually moved, using its new trash
 * instance id (ZONE-TRANSITION-CONTRACT), so a later REVEALED_CARD_PROPERTY condition reads
 * the milled card's printed properties even if it has since changed zone and
 * never matches an unrelated trash or field card.
 */
export interface RevealedCardSnapshot {
  instanceId: string;
  cardId: string;
  source: "DECK" | "DECK_TOP" | "LIFE_TOP" | "MILL" | "HAND";
  controller: 0 | 1;
}

export interface EffectResult {
  /** Immutable queued source identity, retained after activation. */
  sourceIdentity?: import("../types.js").QueuedSourceSnapshot;
  /** Last-known effect source, retained across cost payment and prompts. */
  sourceCardSnapshot?: import("../types.js").CardInstance;
  targetInstanceIds: string[];
  count: number;
  value?: unknown;
  revealedCards?: RevealedCardSnapshot[];
}

export interface CostResult {
  donRestedCount: number;
  cardsTrashedCount: number;
  cardsReturnedCount: number;
  cardsPlacedToDeckCount: number;
  charactersKoCount: number;
  cardsTrashedInstanceIds: string[];
  cardsReturnedInstanceIds: string[];
  charactersKoInstanceIds: string[];
  /** OPT-824: DON!! given by a GIVE_DON cost, and the card(s) that received them. */
  donGivenCount: number;
  donGivenInstanceIds: string[];
}
