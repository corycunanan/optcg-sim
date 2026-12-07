import { cardHasName, cardNameAliases } from "../../../../shared/card-names.js";
/**
 * Modifier Layer System
 *
 * Power and cost are computed fresh via an ordered layer stack.
 * They are never stored as mutated values on the card.
 *
 * Layer 0: Base printed value (from card DB)
 * Layer 1: Base-setting effects (SET_POWER; highest applicable setting)
 * Layer 2: Additive/subtractive modifiers (MODIFY_POWER from effect resolver)
 * DON!! bonus: +1000 × attachedDon, owner's turn only (rules §6-5-5-2)
 */

import type { CardInstance, CardData, GameState } from "../types.js";
import type {
  RuntimeActiveEffect,
  RuntimeOneTimeModifier,
  Modifier,
  EffectBlock,
  TargetFilter,
  EffectResult,
} from "./effect-types.js";
import type { CardData as CardDataType } from "../types.js";
import {
  cardTreatsAsAll,
  evaluateCondition as evaluateConditionQuery,
  matchesFilter as matchesFilterQuery,
  type ConditionContext as QueryConditionContext,
  type ConditionQueryServices,
} from "./condition-queries.js";
import {
  isKeywordEffective,
  type EffectiveKeyword,
} from "./effective-keyword.js";
import { findCardInstance } from "./state.js";
import { resolvePermanentDynamicValue } from "./dynamic-values.js";

type ConditionContext = Omit<QueryConditionContext, "queries">;

/**
 * Modifier types an authored permanent block may carry, and the param each
 * value-layer modifier reads. Anything else in a permanent `modifiers` list is
 * never read by this module, so `schema-permanent-modifier-lint.ts` rejects it
 * (OPT-953: OP15-070/071 authored an inert `SET_BASE_POWER` aura).
 */
export const PERMANENT_MODIFIER_PARAM: Readonly<Record<string, "value" | "amount" | null>> = {
  SET_POWER: "value",
  MODIFY_POWER: "amount",
  SET_COST: "value",
  MODIFY_COST: "amount",
  GRANT_KEYWORD: null,
  REMOVE_KEYWORD: null,
  GRANT_ATTRIBUTE: null,
  NEGATE_EFFECTS: null,
};

export interface CostEvaluationDiagnostics {
  layer2Iterations: number;
}

const modifierConditionQueries: ConditionQueryServices = {
  getEffectiveBasePower,
  getEffectivePower: (card, data, state, cardDb) =>
    getEffectivePower(card, data, state, cardDb),
  getEffectiveCostForRead: (card, data, state, cardDb) =>
    getEffectiveCostForRead(card, data, state, cardDb),
  getEffectiveFieldCost: (data, state, instanceId, cardDb) =>
    getEffectiveFieldCost(data, state, instanceId, cardDb),
  hasGrantedAttribute: (card, attribute, state, cardDb) =>
    hasGrantedAttribute(card, attribute, state, cardDb),
  hasEffectiveKeyword: (card, data, keyword, state, cardDb) =>
    isKeywordEffective(
      data,
      keyword as EffectiveKeyword,
      isCardNegated(card, state, cardDb),
      hasGrantedKeyword(card, keyword, state, cardDb)
    ),
};
Object.freeze(modifierConditionQueries);

function evaluateCondition(
  state: GameState,
  condition: import("./effect-types.js").Condition,
  ctx: ConditionContext
): boolean {
  return evaluateConditionQuery(state, condition, {
    ...ctx,
    queries: modifierConditionQueries,
  });
}

function matchesFilter(
  card: CardInstance,
  filter: TargetFilter,
  cardDb: Map<string, CardData>,
  state: GameState,
  resultRefs?: Map<string, EffectResult>,
  costOverride?: number,
  filterController?: 0 | 1
): boolean {
  return matchesFilterQuery(
    card,
    filter,
    cardDb,
    state,
    resultRefs,
    costOverride,
    filterController,
    modifierConditionQueries
  );
}

function isLeaderInstance(card: CardInstance, state: GameState): boolean {
  return state.players[card.controller].leader.instanceId === card.instanceId;
}

function isCharacterOnField(
  card: CardInstance,
  state: GameState,
  cardDb: Map<string, CardData>
): boolean {
  const data = cardDb.get(card.cardId);
  return (
    data?.type?.toUpperCase() === "CHARACTER" &&
    state.players[card.controller].characters.some(
      (character) => character?.instanceId === card.instanceId
    )
  );
}

function numericModifierParam(
  modifier: Modifier,
  key: "amount" | "value"
): number | undefined {
  const value = modifier.params?.[key];
  return typeof value === "number" ? value : undefined;
}

function permanentModifierParam(
  modifier: Modifier,
  key: "amount" | "value",
  state: GameState,
  controller: 0 | 1,
  cardDb: Map<string, CardData> | undefined,
  sourceLabel: string,
): number | undefined {
  const value = modifier.params?.[key];
  if (typeof value === "number") return value;
  if (!value || typeof value !== "object") return undefined;

  // Without card data, permanent modifier gates cannot be evaluated. Do not
  // trust a dynamic value that happens not to need card data when every gate
  // was skipped; omitting it preserves the pre-dynamic-modifier behavior.
  if (!cardDb) return undefined;

  const resolution = resolvePermanentDynamicValue(value, {
    state,
    controller,
    cardDb,
    matchesFilter,
    getEffectiveBasePower,
  });
  if (resolution.resolved) return resolution.value;
  if (resolution.reason === "MISSING_CARD_DB") return undefined;

  throw new Error(
    `Unable to resolve permanent modifier ${sourceLabel}.${key}: ${resolution.detail}`,
  );
}

/**
 * The number a MODIFY/SET modifier applies right now, resolving a dynamic
 * amount (OP18-005's PER_COUNT aura) the same way the value layers do.
 * Returns undefined instead of throwing when the value cannot be resolved,
 * for readers that describe a modifier rather than apply it (OPT-1074).
 */
export function resolveModifierParam(
  modifier: Modifier,
  key: "amount" | "value",
  state: GameState,
  controller: 0 | 1,
  cardDb: Map<string, CardData> | undefined,
  sourceLabel: string,
): number | undefined {
  try {
    return permanentModifierParam(modifier, key, state, controller, cardDb, sourceLabel);
  } catch {
    return undefined;
  }
}

/**
 * Check whether a card is targeted by a permanent effect's modifiers.
 * For SELF targets (or no target), uses the static appliesTo array.
 * For non-SELF targets (e.g., CHARACTER with filter), dynamically resolves
 * against the card's properties using the modifier's target filter.
 */
export function modifierAppliesToCard(
  effect: RuntimeActiveEffect,
  modifier: Modifier,
  card: CardInstance,
  state: GameState,
  cardDb?: Map<string, CardDataType>,
  costOverride?: number
): boolean {
  // SELF (or implicit SELF) targets are resolved statically at registration.
  if (!modifier.target || modifier.target.type === "SELF") {
    return effect.appliesTo?.includes(card.instanceId) ?? false;
  }

  // Resolver-created effects may pre-resolve arbitrary targets into appliesTo.
  // A permanent block can also place its source there for a sibling SELF
  // modifier, but that membership must not leak into this dynamic modifier.
  if (
    card.instanceId !== effect.sourceCardInstanceId &&
    effect.appliesTo?.includes(card.instanceId)
  ) {
    return true;
  }

  // Dynamic match — check non-SELF modifier targets against the card
  if (!cardDb) return false;
  const targetType = modifier.target.type?.toUpperCase();

  if (targetType === "YOUR_LEADER" || targetType === "OPPONENT_LEADER") {
    const wantSelf = targetType === "YOUR_LEADER";
    if ((card.controller === effect.controller) !== wantSelf) return false;
    if (!isLeaderInstance(card, state)) return false;
  }

  const controller =
    modifier.target.controller ??
    (targetType === "ALL_YOUR_CHARACTERS"
      ? "SELF"
      : targetType === "ALL_OPPONENT_CHARACTERS"
        ? "OPPONENT"
        : undefined);
  if (controller === "SELF" && card.controller !== effect.controller)
    return false;
  if (controller === "OPPONENT" && card.controller === effect.controller)
    return false;

  switch (targetType) {
    case "CHARACTER":
    case "ALL_YOUR_CHARACTERS":
    case "ALL_OPPONENT_CHARACTERS": {
      const data = cardDb.get(card.cardId);
      if (!data || data.type?.toUpperCase() !== "CHARACTER") return false;
      break;
    }
    case "LEADER_OR_CHARACTER":
      if (
        !isLeaderInstance(card, state) &&
        !isCharacterOnField(card, state, cardDb)
      ) {
        return false;
      }
      break;
    case "YOUR_LEADER":
    case "OPPONENT_LEADER":
      break;
    case "CARD_IN_HAND":
      if (card.zone !== "HAND") return false;
      break;
    case "CHARACTER_CARD":
      if (modifier.target.source_zone === "HAND" && card.zone !== "HAND")
        return false;
      break;
    case "SELF":
      return false;
    default:
      // Unknown permanent targets fail closed so a new target cannot become a
      // wildcard across both fields before this resolver explicitly supports it.
      return false;
  }

  // OPT-882: "other than this Character" auras (OP04-012, OP04-118) put
  // exclude_self on the target filter. matchesFilter never sees the source,
  // so the dynamic aura enforces it here, as action targets and costs do.
  if (
    modifier.target.filter?.exclude_self &&
    card.instanceId === effect.sourceCardInstanceId
  ) {
    return false;
  }

  return (
    !modifier.target.filter ||
    matchesFilter(
      card,
      modifier.target.filter,
      cardDb,
      state,
      undefined,
      costOverride
    )
  );
}

/**
 * Is this card currently effect-negated by a resolved flag or permanent aura?
 *
 * True when any activeEffect carries a NEGATE_EFFECTS_FLAG modifier that lists
 * the card in its appliesTo set and whose duration condition (if any) currently
 * holds, or a live permanent NEGATE_EFFECTS modifier targets it. Permanent
 * auras honor block/modifier gates and pause when their source is negated.
 * The resolved flag is source-independent: we deliberately skip the normal
 * `isEffectConditionMet` path on the negation effect itself to avoid recursion
 * (and to prevent an attacker mutually-negating their way out of a negation).
 */
// Synchronous query scopes include keyword/filter/condition and effective-stat
// callbacks, not just direct aura-source traversal. Only explicitly identified
// internal SET_POWER views share their parent's root; even independent shallow
// state snapshots and different databases retain their own guard.
const negationEvaluationRoots = new WeakMap<GameState, GameState>();
interface NegationQueryContext {
  state: GameState;
  cardDb: Map<string, CardDataType> | undefined;
  /** Cards whose permanent-aura negation is being decided (OPT-1008). */
  visiting: Set<string>;
  /** Resolved negation flags whose own duration is being decided (OPT-1012). */
  excludedFlags: Set<string>;
}
const negationQueryContexts: NegationQueryContext[] = [];

/** Run `query` inside the negation query scope for this state root and db,
 * opening one when none is active. Nested queries share the scope's guards. */
function withNegationQueryContext<T>(
  state: GameState,
  cardDb: Map<string, CardDataType> | undefined,
  query: (context: NegationQueryContext) => T,
): T {
  const queryState = negationEvaluationRoots.get(state) ?? state;
  const active = negationQueryContexts.find(context =>
    context.state === queryState && context.cardDb === cardDb);
  if (active) return query(active);
  const context: NegationQueryContext = {
    state: queryState, cardDb, visiting: new Set(), excludedFlags: new Set(),
  };
  negationQueryContexts.push(context);
  try {
    return query(context);
  } finally {
    negationQueryContexts.pop();
  }
}

export function isCardNegated(
  card: CardInstance,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): boolean {
  return withNegationQueryContext(state, cardDb, context =>
    isCardNegatedWithGuard(card, state, cardDb, context));
}

export function isNegationFlagEffect(effect: Pick<RuntimeActiveEffect, "modifiers">): boolean {
  return effect.modifiers?.some((m) => m.type === "NEGATE_EFFECTS_FLAG") ?? false;
}

/**
 * OPT-1012: decide a gate of an already-resolved negation flag. The flag's
 * WHILE_CONDITION decides whether that flag still applies, so it is read
 * against the game with that one flag set aside: a duration cannot depend on
 * its own result. Other flags, auras, and grants stay in view. Every reader of
 * a flag's duration (negation queries, modifier gates, step-6 expiry, and the
 * visibility view) uses this helper so they agree on one answer.
 */
export function evaluateNegationFlagGate(
  effect: RuntimeActiveEffect,
  state: GameState,
  cardDb: Map<string, CardDataType> | undefined,
  gate: () => boolean,
): boolean {
  return withNegationQueryContext(state, cardDb, context => {
    if (context.excludedFlags.has(effect.id)) return false;
    context.excludedFlags.add(effect.id);
    try {
      return gate();
    } finally {
      context.excludedFlags.delete(effect.id);
    }
  });
}

function isCardNegatedWithGuard(
  card: CardInstance,
  state: GameState,
  cardDb: Map<string, CardDataType> | undefined,
  context: NegationQueryContext,
): boolean {
  const { visiting, excludedFlags } = context;
  const effects = state.activeEffects;
  for (const effect of effects) {
    if (!isNegationFlagEffect(effect)) continue;
    if (!effect.appliesTo?.includes(card.instanceId)) continue;
    if (excludedFlags.has(effect.id)) continue;

    const duration = effect.duration;
    if (duration?.type === "WHILE_CONDITION" && duration.condition) {
      if (!cardDb) return true;
      const condition = duration.condition;
      const condCtx: ConditionContext = {
        sourceCardInstanceId: effect.sourceCardInstanceId,
        controller: effect.controller,
        cardDb,
      };
      if (!evaluateNegationFlagGate(effect, state, cardDb, () =>
        evaluateCondition(state, condition, condCtx))) continue;
    }
    return true;
  }
  // Accepted OPT-1008 apply-once policy: an in-progress card still exposes its
  // pre-negation effects to the condition that is deciding that negation. This
  // matches OPT-242 self-falsifying cost thresholds; it is not a general ordered
  // solver for mutually dependent multi-source permanent effects.
  if (!cardDb || visiting.has(card.instanceId)) return false;
  visiting.add(card.instanceId);
  try {
    for (const effect of effects) {
      if (effect.category !== "permanent") continue;
      const source = findCardInstance(state, effect.sourceCardInstanceId);
      if (!source) continue;
      for (const modifier of effect.modifiers ?? []) {
        if (modifier.type !== "NEGATE_EFFECTS") continue;
        if (!modifierAppliesToCard(effect, modifier, card, state, cardDb)) continue;
        if (!isModifierGateMet(effect, modifier, state, {
          sourceCardInstanceId: effect.sourceCardInstanceId,
          controller: effect.controller,
          cardDb,
        })) continue;
        // Unlike a resolved flag, a permanent aura stops when its source is
        // negated. Share the traversal guard so cyclic auras terminate.
        if (isCardNegatedWithGuard(source, state, cardDb, context)) continue;
        return true;
      }
    }
    return false;
  } finally {
    visiting.delete(card.instanceId);
  }
}

/**
 * Ongoing effects depend on a live effective source; resolved action output
 * is independent of later source negation.
 */
function isEffectSourceNegated(
  effect: RuntimeActiveEffect,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): boolean {
  // Current action handlers persist already-resolved output with this exact
  // signature. Later source negation cannot undo it (rule 8-2-3). Ongoing and
  // unproven historical rows retain the source gate; no provenance is inferred.
  if (effect.category === "auto" && effect.sourceEffectBlockId === "") return false;
  if (!effect.sourceCardInstanceId) return false;
  // SET_POWER excludes its own output only to test setter eligibility. Source
  // negation still observes the real query root, including that output as a
  // pre-negation witness under the apply-once contract.
  const sourceState = negationEvaluationRoots.get(state) ?? state;
  const source = findCardInstance(sourceState, effect.sourceCardInstanceId);
  if (!source) return false;
  return isCardNegated(source, sourceState, cardDb);
}

/**
 * Evaluate the permanent block's conditions and block-level duration.
 */
export function isPermanentBlockGateMet(
  state: GameState,
  block: Pick<EffectBlock, "conditions" | "duration">,
  conditionContext: ConditionContext
): boolean {
  if (
    block.conditions &&
    !evaluateCondition(state, block.conditions, conditionContext)
  ) {
    return false;
  }

  const blockDuration = block.duration;
  if (
    blockDuration?.type === "WHILE_CONDITION" &&
    blockDuration.condition &&
    !evaluateCondition(state, blockDuration.condition, conditionContext)
  ) {
    return false;
  }

  return true;
}

function isModifierGateMet(
  block: Pick<EffectBlock, "conditions" | "duration">,
  modifier: Modifier | undefined,
  state: GameState,
  ctx: ConditionContext
): boolean {
  if (!isPermanentBlockGateMet(state, block, ctx)) return false;

  const modifierDuration = modifier?.duration;
  if (
    modifierDuration?.type === "WHILE_CONDITION" &&
    modifierDuration.condition &&
    !evaluateCondition(state, modifierDuration.condition, ctx)
  ) {
    return false;
  }

  return true;
}

/**
 * Check whether a permanent WHILE_CONDITION effect's condition is currently met.
 * Returns true for effects that have no WHILE_CONDITION duration (always active).
 *
 * Ongoing and unproven effects pause when their source is negated. Current
 * resolved action output remains effective under rule 8-2-3. The existing
 * negation-flag exception stays independent of both provenance and source.
 */
export function isEffectConditionMet(
  effect: RuntimeActiveEffect,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): boolean {
  if (!cardDb) return true; // can't evaluate without cardDb — assume active

  // Suppress ongoing/unproven effects whose source is negated. The
  // NEGATE_EFFECTS_FLAG modifier itself is exempt to keep the negation
  // itself resolvable even if the negator is later negated.
  const isNegationFlag = isNegationFlagEffect(effect);
  if (!isNegationFlag && isEffectSourceNegated(effect, state, cardDb))
    return false;

  const condCtx: ConditionContext = {
    sourceCardInstanceId: effect.sourceCardInstanceId,
    controller: effect.controller,
    cardDb,
  };

  if (isNegationFlag) {
    return evaluateNegationFlagGate(effect, state, cardDb, () =>
      isModifierGateMet(effect, undefined, state, condCtx));
  }
  return isModifierGateMet(effect, undefined, state, condCtx);
}

/**
 * A modifier-level duration narrows its containing block. It can never make a
 * modifier active when the block's conditions or duration are false.
 */
export function isModifierConditionMet(
  effect: RuntimeActiveEffect,
  modifier: Modifier,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): boolean {
  if (!cardDb) return true; // can't evaluate without cardDb — assume active

  const isNegationFlag = isNegationFlagEffect(effect);
  if (!isNegationFlag && isEffectSourceNegated(effect, state, cardDb))
    return false;

  const gate = () => isModifierGateMet(effect, modifier, state, {
    sourceCardInstanceId: effect.sourceCardInstanceId,
    controller: effect.controller,
    cardDb,
  });
  return isNegationFlag ? evaluateNegationFlagGate(effect, state, cardDb, gate) : gate();
}

/**
 * OPT-241: Within a single modifier layer, simultaneous effects resolve
 * turn-player-first, non-turn-player-second. For "last wins" layers
 * (SET_COST) this places the non-turn-player's effect last. Base-power
 * setters instead use highest-value precedence under §4-9-2-1.
 */
function sortByTurnPlayerPriority<T extends { controller: 0 | 1 }>(
  items: T[],
  turnPlayerIndex: 0 | 1
): T[] {
  const turnPlayer: T[] = [];
  const nonTurnPlayer: T[] = [];
  for (const item of items) {
    if (item.controller === turnPlayerIndex) turnPlayer.push(item);
    else nonTurnPlayer.push(item);
  }
  return [...turnPlayer, ...nonTurnPlayer];
}

/**
 * Returns field base power after setting effects, before additive power or DON!!.
 * Off-field identities read printed power. Values may be negative (§1-3-6-1).
 */
export function getEffectiveBasePower(
  card: CardInstance,
  cardData: CardData,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): number {
  // Layer 0: base printed value
  let power = cardData.power ?? 0;

  // OPT-455: power modifiers are field phenomena. A card in the trash, deck,
  // hand, or life reads its printed power — a field aura ("all your
  // Characters gain +1000") must not shift a trash candidate's eligibility
  // for filters like OP10-026's "[Kin'emon] with 0 power from your trash"
  // (effectAppliesToCard's dynamic matching has no zone gate, so without
  // this early return broad auras leak into non-field reads).
  const onField =
    card.zone === "CHARACTER" ||
    card.zone === "LEADER" ||
    card.zone === "STAGE";
  if (!onField) return power;

  // Layer 1: base-setting effects
  const effects = state.activeEffects;
  // §4-9-2-1: the highest applicable setting replaces printed power,
  // independent of registration order and controller. Printed power is not
  // a competing setter (a lone zero setting must still reduce a 10000 base).
  let highestSetting: number | undefined;
  for (const effect of effects) {
    for (const mod of effect.modifiers ?? []) {
      if (mod.type !== "SET_POWER") continue;
      // Evaluate a setting without feeding its own output back into eligibility.
      // This immutable, query-local view also bounds nested dependency reads;
      // other modifiers remain visible, independent of registration order.
      const sourceCardId = findCardInstance(state, effect.sourceCardInstanceId)?.cardId;
      const evaluationState = {
        ...state,
        activeEffects: state.activeEffects.map((candidate) => {
          // Duplicate copies of one authored aura are the same setting. They
          // must not invalidate one another (e.g. two OP17-112 Linlins).
          const sameAuthoredAura = effect.category === "permanent" &&
            candidate.category === "permanent" && sourceCardId !== undefined &&
            candidate.controller === effect.controller &&
            candidate.sourceEffectBlockId === effect.sourceEffectBlockId &&
            findCardInstance(state, candidate.sourceCardInstanceId)?.cardId === sourceCardId;
          if (candidate !== effect && !sameAuthoredAura) return candidate;
          return { ...candidate, modifiers: candidate.modifiers?.filter((item) =>
            item !== mod && !(sameAuthoredAura && JSON.stringify(item) === JSON.stringify(mod))
          ) };
        }),
      };
      // This fresh eligibility-only view belongs to its parent's query. A
      // WeakMap alias keeps unrelated shallow snapshots isolated and does not
      // retain the temporary view after evaluation.
      negationEvaluationRoots.set(evaluationState, negationEvaluationRoots.get(state) ?? state);
      if (!modifierAppliesToCard(effect, mod, card, evaluationState, cardDb)) continue;
      if (!isModifierConditionMet(effect, mod, evaluationState, cardDb)) continue;
      const value = permanentModifierParam(
        mod,
        "value",
        evaluationState,
        effect.controller,
        cardDb,
        effect.sourceEffectBlockId,
      );
      if (value !== undefined) {
        highestSetting = highestSetting === undefined
          ? value
          : Math.max(highestSetting, value);
      }
    }
  }
  if (highestSetting !== undefined) power = highestSetting;

  return power;
}

/**
 * The one power evaluator. Total field power is the effective base (layers
 * 0-1), plus additive modifiers (layer 2), DON!! (layer 3), and the current
 * battle's Counter power on its target (layer 4). See
 * docs/game-engine/VALUE-LAYER-CONTRACT.md.
 */
export function getEffectivePower(
  card: CardInstance,
  cardData: CardData,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): number {
  let power = getEffectiveBasePower(card, cardData, state, cardDb);
  if (!["CHARACTER", "LEADER", "STAGE"].includes(card.zone)) return power;
  const effects = state.activeEffects;
  const turnPlayerIndex = state.turn.activePlayerIndex;

  // Layer 2: additive/subtractive modifiers (commutative, but sort for
  // determinism and to make ordering visible in event traces).
  const additiveEffects = sortByTurnPlayerPriority(
    effects.filter(
      (e) =>
        e.modifiers?.some(
          (m) =>
            m.type === "MODIFY_POWER" &&
            modifierAppliesToCard(e, m, card, state, cardDb) &&
            isModifierConditionMet(e, m, state, cardDb)
        )
    ),
    turnPlayerIndex
  );
  for (const effect of additiveEffects) {
    for (const mod of effect.modifiers ?? []) {
      if (mod.type !== "MODIFY_POWER") continue;
      if (!modifierAppliesToCard(effect, mod, card, state, cardDb)) continue;
      if (!isModifierConditionMet(effect, mod, state, cardDb)) continue;
      const amount = permanentModifierParam(
        mod,
        "amount",
        state,
        effect.controller,
        cardDb,
        effect.sourceEffectBlockId,
      );
      if (amount !== undefined) {
        power += amount;
      }
    }
  }

  // DON!! bonus: +1000 per attached DON!!, owner's turn only
  const isOwnersTurn = state.turn.activePlayerIndex === card.owner;
  if (isOwnersTurn) {
    power += card.attachedDon.length * 1000;
  }

  return power + getCounterStepPower(card, state);
}

/**
 * Layer 4 of the value-layer contract (docs/game-engine/VALUE-LAYER-CONTRACT.md):
 * the [Symbol Counter] power the current battle added to its target.
 *
 * Rules §7-1-3-1-1 makes it a power increase on the attacked Leader or
 * Character "during that battle". It is additive, so it sits above any base
 * setting: OP06-009 Shuraiya's On Block "base power becomes 8000" can still
 * be raised by a Counter (qa_op06.md, OP06-009 second ruling). The engine
 * keeps it on `BattleContext.counterPowerAdded`; folding it in here gives
 * every power read (filters, conditions, aggregates, set-to-0, copy, the
 * battle result, and the client projection) the same value (OPT-1035).
 */
function getCounterStepPower(card: CardInstance, state: GameState): number {
  const battle = state.turn.battle;
  if (!battle) return 0;
  if (card.zone !== "CHARACTER" && card.zone !== "LEADER") return 0;
  // OPT-1110: a Counter can raise one of the defender's other cards for the
  // battle (rules §7-1-3-1-1 names "your Leader or Character", not the target).
  const offTarget = battle.counterPowerByInstance?.[card.instanceId] ?? 0;
  if (battle.targetInstanceId !== card.instanceId) return offTarget;
  return battle.counterPowerAdded + offTarget;
}

/**
 * Returns the effective cost for playing a card.
 * Clamped to minimum 0 for payment purposes (rules §1-3-5-1).
 *
 * @param cardDb - Optional card database, required for hand-zone modifier evaluation
 */
export function getEffectiveCost(
  cardData: CardData,
  state?: GameState,
  cardInstanceId?: string,
  cardDb?: Map<string, CardData>,
  playTimeAdjustments = true,
  diagnostics?: CostEvaluationDiagnostics,
  costAction: "PLAY_CARD" | "USE_COUNTER_EVENT" = "PLAY_CARD"
): number {
  // Layer 0
  let cost = cardData.cost ?? 0;
  if (diagnostics) diagnostics.layer2Iterations = 0;

  // Layer 1 & 2: Cost modifiers from active effects
  if (state && cardInstanceId) {
    const card = findCardInstance(state, cardInstanceId);
    const effects = state.activeEffects;
    const turnPlayerIndex = state.turn.activePlayerIndex;

    // Pass `cost` (base Layer 0 at this point) as override so any cost_* filter
    // inside a modifier's target filter resolves against base — this also
    // breaks recursion: OPT-247 made cost_* default to getEffectiveCost(), and
    // without an override the filter would call back into us.
    // Layer 1: SET_COST — last wins after turn-player-first sort.
    const setters = sortByTurnPlayerPriority(
      effects.filter((e) =>
        e.modifiers?.some(
          (m) =>
            m.type === "SET_COST" &&
            (card && cardDb
              ? modifierAppliesToCard(e, m, card, state, cardDb, cost)
              : e.appliesTo?.includes(cardInstanceId)) &&
            isModifierConditionMet(e, m, state, cardDb)
        )
      ),
      turnPlayerIndex
    );
    for (const effect of setters) {
      for (const mod of effect.modifiers ?? []) {
        if (mod.type !== "SET_COST") continue;
        const applies =
          card && cardDb
            ? modifierAppliesToCard(effect, mod, card, state, cardDb, cost)
            : effect.appliesTo?.includes(cardInstanceId);
        if (!applies || !isModifierConditionMet(effect, mod, state, cardDb))
          continue;
        const value = permanentModifierParam(
          mod,
          "value",
          state,
          effect.controller,
          cardDb,
          effect.sourceEffectBlockId,
        );
        if (value !== undefined) {
          cost = value;
        }
      }
    }

    // Layer 2: MODIFY_COST — OPT-242: include-once fixed-point iteration.
    // A threshold filter (e.g., cost_min: 2) re-evaluates against the cost
    // accumulated so far. Per Bandai ruling, once an effect is applied it
    // stays applied (even if its own contribution pushes the card past the
    // threshold). We therefore only add new effects, never remove included
    // ones — this also guarantees termination (cycle-free).
    cost = applyLayer2CostModifiers(
      cost,
      cardInstanceId,
      card,
      state,
      cardDb,
      effects,
      turnPlayerIndex,
      diagnostics
    );

    // Play-time-only adjustments (OPT-444: skipped for on-field cost reads —
    // a pending "next time you play X" discount or hand-zone self-reduction
    // must not change the cost of a permanent already in play).
    if (playTimeAdjustments) {
      // One-time modifiers (unconsumed, matching cost modification for this play action)
      const oneTimeModifiers = state.oneTimeModifiers;
      for (const otm of oneTimeModifiers) {
        if (otm.consumed) continue;
        if (otm.modification.type !== "MODIFY_COST") continue;
        if (!matchesOneTimeFilter(otm, cardData, card, costAction)) continue;

        const amount = numericModifierParam(otm.modification, "amount");
        if (amount !== undefined) cost += amount;
      }

      // Hand-zone permanent modifiers (self-cost-reduction while in hand)
      if (cardDb) {
        cost += getHandZoneSelfCostModifier(
          cardData,
          state,
          cardInstanceId,
          cardDb
        );
      }
    }
  }

  return Math.max(0, cost);
}

/**
 * OPT-444: effective cost of a card already on the field — base cost plus
 * SET_COST / MODIFY_COST active effects only. Play-time adjustments (pending
 * one-time "next play" discounts, hand-zone self-reductions) are excluded.
 */
export function getEffectiveFieldCost(
  cardData: CardData,
  state: GameState,
  cardInstanceId: string,
  cardDb?: Map<string, CardData>
): number {
  return getEffectiveCost(cardData, state, cardInstanceId, cardDb, false);
}

/**
 * OPT-450: zone-aware cost read for predicates and filters.
 *
 * One-time "next play" discounts modify what you PAY when playing a card —
 * never the card's cost property (CR 1-3-9-1 defines cost as the printed
 * value; 2-7-6 lets effects change it, but e.g. OP02-025's discount is
 * expressly scoped to "play ... from your hand"). Legacy modifiers can lack
 * a zone restriction, so without this gate a pending discount shifted cost
 * predicates in EVERY zone: a cost-5 permanent matched "K.O. cost ≤ 4", and
 * a printed-cost-4 deck card matched Oden's "play a cost-3 from your deck".
 *
 * Reads therefore use layers 0–2 only (base + SET_COST/MODIFY_COST), plus —
 * for cards actually in hand — the continuous while-in-hand self-reductions,
 * which genuinely change a hand card's cost while it is there.
 *
 * Play/validation/payment paths intentionally do NOT use this — they read
 * getEffectiveCost directly so play-time discounts apply to what you pay.
 */
export function getEffectiveCostForRead(
  card: CardInstance,
  cardData: CardData,
  state: GameState,
  cardDb?: Map<string, CardData>
): number {
  let cost = getEffectiveCost(cardData, state, card.instanceId, cardDb, false);
  if (card.zone === "HAND" && cardDb) {
    cost += getHandZoneSelfCostModifier(
      cardData,
      state,
      card.instanceId,
      cardDb
    );
  }
  return Math.max(0, cost);
}

/**
 * Layer 2 of cost (docs/game-engine/VALUE-LAYER-CONTRACT.md): MODIFY_COST.
 *
 * OP10-042 Usopp (qa_op10.md, Bartolomeo rulings): permanent effects are
 * processed first, then resolved auto effects in the order they resolved.
 * A permanent whose threshold no longer holds after the auto effects drops
 * off: base 3, Usopp "+1 to cost 2 or more", Kaku −3 → 0 (Usopp lost);
 * with Tsuru −2 instead → 2 (Usopp kept).
 *
 * Permanents use include-once fixed-point iteration (OPT-242, §8-1-3-3-5:
 * turn player's first, repeated until nothing changes). A permanent is never
 * removed by its own contribution (a "cost 4 or less → +1" stays on a base-4
 * card at 5); it is removed only when the value without its contribution also
 * fails its filter. Intermediate values may be negative (§1-3-6-2, OP02-121
 * Kuzan); only the caller clamps the final value.
 */
const MAX_COST_LAYER2_ITERATIONS = 16;

function applyLayer2CostModifiers(
  startingCost: number,
  cardInstanceId: string,
  card: CardInstance | null,
  state: GameState,
  cardDb: Map<string, CardData> | undefined,
  effects: RuntimeActiveEffect[],
  turnPlayerIndex: 0 | 1,
  diagnostics?: CostEvaluationDiagnostics
): number {
  const rawCandidates = effects.filter(
    (e) => e.modifiers?.some((m) => m.type === "MODIFY_COST")
  );
  // §8-1-3-3-5: the turn player's permanents first, then the non-turn player's.
  const permanents = sortByTurnPlayerPriority(
    rawCandidates.filter((e) => e.category === "permanent"),
    turnPlayerIndex
  );
  // Resolved (one-shot) cost changes keep the order they resolved in.
  const resolved = rawCandidates.filter((e) => e.category !== "permanent");

  const appliesAt = (
    effect: RuntimeActiveEffect,
    mod: Modifier,
    cost: number,
  ): boolean =>
    (card && cardDb
      ? modifierAppliesToCard(effect, mod, card, state, cardDb, cost)
      : effect.appliesTo?.includes(cardInstanceId) ?? false) &&
    isModifierConditionMet(effect, mod, state, cardDb);
  const amountOf = (effect: RuntimeActiveEffect, mod: Modifier) =>
    permanentModifierParam(
      mod,
      "amount",
      state,
      effect.controller,
      cardDb,
      effect.sourceEffectBlockId,
    );

  // Running total = start + included permanents + applied resolved changes.
  let resolvedTotal = 0;
  const included = new Map<string, number>();
  const dropped = new Set<string>();
  const current = () =>
    startingCost + resolvedTotal + [...included.values()].reduce((a, b) => a + b, 0);

  const includePermanents = (countPasses: boolean): boolean => {
    let changed = false;
    for (let iter = 0; iter < MAX_COST_LAYER2_ITERATIONS; iter++) {
      if (countPasses && diagnostics) diagnostics.layer2Iterations = iter + 1;
      let addedThisPass = false;
      for (const effect of permanents) {
        for (const [modifierIndex, mod] of (effect.modifiers ?? []).entries()) {
          if (mod.type !== "MODIFY_COST") continue;
          const key = `${effect.id}:${modifierIndex}`;
          if (included.has(key) || dropped.has(key)) continue;
          if (!appliesAt(effect, mod, current())) continue;
          const amount = amountOf(effect, mod);
          if (amount === undefined) continue;
          included.set(key, amount);
          addedThisPass = true;
          changed = true;
        }
      }
      if (!addedThisPass) break;
    }
    return changed;
  };

  // Step 1: permanent effects.
  includePermanents(true);

  // Step 2: resolved auto effects, in resolution order.
  for (const effect of resolved) {
    for (const mod of effect.modifiers ?? []) {
      if (mod.type !== "MODIFY_COST") continue;
      if (!appliesAt(effect, mod, current())) continue;
      const amount = amountOf(effect, mod);
      if (amount !== undefined) resolvedTotal += amount;
    }
  }
  if (resolved.length === 0) return current();

  // Step 3: re-check the permanents against the post-auto value (OP10-042
  // Kaku ruling), then let newly eligible permanents in, until stable.
  for (let iter = 0; iter < MAX_COST_LAYER2_ITERATIONS; iter++) {
    let changed = false;
    for (const effect of permanents) {
      for (const [modifierIndex, mod] of (effect.modifiers ?? []).entries()) {
        const key = `${effect.id}:${modifierIndex}`;
        const amount = included.get(key);
        if (amount === undefined) continue;
        const total = current();
        if (appliesAt(effect, mod, total) || appliesAt(effect, mod, total - amount)) continue;
        included.delete(key);
        dropped.add(key);
        changed = true;
      }
    }
    if (includePermanents(false)) changed = true;
    if (!changed) break;
  }

  return current();
}

// ─── Hand-Zone Modifiers ────────────────────────────────────────────────────

/**
 * Evaluate hand-zone permanent blocks on a card's own schema.
 * Returns the total cost adjustment (negative = cheaper).
 *
 * These are permanent effect blocks with `zone: "HAND"` and MODIFY_COST modifiers
 * that reduce the card's own cost while it sits in hand, conditioned on game state.
 */
function getHandZoneSelfCostModifier(
  cardData: CardData,
  state: GameState,
  cardInstanceId: string,
  cardDb: Map<string, CardData>
): number {
  const card = findCardInstance(state, cardInstanceId);
  if (!card || card.zone !== "HAND") return 0;

  const schema = cardData.effectSchema;
  if (!schema?.effects) return 0;

  const ctx: ConditionContext = {
    sourceCardInstanceId: cardInstanceId,
    controller: card.controller,
    cardDb,
  };

  let adjustment = 0;

  for (const block of schema.effects) {
    if (block.category !== "permanent") continue;
    if (block.zone !== "HAND") continue;
    if (!block.modifiers) continue;

    for (const mod of block.modifiers) {
      if (mod.type !== "MODIFY_COST") continue;
      if (!isModifierGateMet(block, mod, state, ctx)) continue;
      const amount = permanentModifierParam(
        mod,
        "amount",
        state,
        card.controller,
        cardDb,
        block.id,
      );
      if (amount !== undefined)
        adjustment += amount;
    }
  }

  return adjustment;
}

/**
 * Check if a card has a specific granted keyword from active effects.
 */
export function hasGrantedKeyword(
  card: CardInstance,
  keyword: string,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): boolean {
  const effects = state.activeEffects;
  return effects.some(
    (e) =>
      e.modifiers?.some(
        (m) =>
          m.type === "GRANT_KEYWORD" &&
          m.params?.keyword === keyword &&
          modifierAppliesToCard(e, m, card, state, cardDb) &&
          isModifierConditionMet(e, m, state, cardDb)
      )
  );
}

/**
 * Check if a card has a specific granted attribute from active effects
 * (GRANT_ATTRIBUTE modifiers, e.g. OP15-093 "gains the Slash attribute").
 * Attribute values are compared case-insensitively — schemas use uppercase
 * ("SLASH") while card data stores title-case (["Slash"]).
 */
export function hasGrantedAttribute(
  card: CardInstance,
  attribute: string,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): boolean {
  const want = attribute.toUpperCase();
  const effects = state.activeEffects;
  return effects.some(
    (e) =>
      e.modifiers?.some(
        (m) =>
          m.type === "GRANT_ATTRIBUTE" &&
          typeof m.params?.attribute === "string" &&
          m.params.attribute.toUpperCase() === want &&
          modifierAppliesToCard(e, m, card, state, cardDb) &&
          isModifierConditionMet(e, m, state, cardDb)
      )
  );
}

/**
 * Every attribute (uppercase) that active GRANT_ATTRIBUTE effects give the
 * card now, in first-granted order. OPT-1016: recorded on CHARACTER_BATTLES so
 * "battles Strike attribute Characters" sees a grant on a combatant that is
 * K.O.'d in the battle (its grant ends when it leaves the field).
 */
export function getGrantedAttributes(
  card: CardInstance,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): string[] {
  const granted: string[] = [];
  for (const e of state.activeEffects) {
    for (const m of e.modifiers ?? []) {
      if (m.type !== "GRANT_ATTRIBUTE" || typeof m.params?.attribute !== "string") continue;
      const attribute = m.params.attribute.toUpperCase();
      if (!granted.includes(attribute) && hasGrantedAttribute(card, attribute, state, cardDb)) granted.push(attribute);
    }
  }
  return granted;
}

/**
 * Check if a card has a specific removed keyword from active effects.
 */
export function hasRemovedKeyword(
  card: CardInstance,
  keyword: string,
  state: GameState,
  cardDb?: Map<string, CardDataType>
): boolean {
  const effects = state.activeEffects;
  return effects.some(
    (e) =>
      e.modifiers?.some(
        (m) =>
          m.type === "REMOVE_KEYWORD" &&
          m.params?.keyword === keyword &&
          modifierAppliesToCard(e, m, card, state, cardDb) &&
          isModifierConditionMet(e, m, state, cardDb)
      )
  );
}

// ─── One-Time Modifiers ──────────────────────────────────────────────────────

/**
 * Consume all matching one-time modifiers when a card is played.
 * Returns a new GameState with consumed modifiers marked.
 */
export function consumeOneTimeModifiers(
  state: GameState,
  cardData: CardData,
  controller: 0 | 1,
  sourceCard?: CardInstance
): GameState {
  const modifiers = state.oneTimeModifiers;
  let changed = false;

  const updated = modifiers.map((otm) => {
    if (otm.consumed) return otm;
    if (otm.controller !== controller) return otm;
    if (otm.modification.type !== "MODIFY_COST") return otm;
    if (!matchesOneTimeFilter(otm, cardData, sourceCard, "PLAY_CARD")) return otm;

    changed = true;
    return { ...otm, consumed: true };
  });

  if (!changed) return state;
  return { ...state, oneTimeModifiers: updated };
}

/**
 * Remove all consumed one-time modifiers from state.
 */
export function cleanupConsumedOneTimeModifiers(state: GameState): GameState {
  const modifiers = state.oneTimeModifiers;
  const remaining = modifiers.filter((m) => !m.consumed);
  if (remaining.length === modifiers.length) return state;
  return { ...state, oneTimeModifiers: remaining };
}

/**
 * Remove expired one-time modifiers (by turn number for THIS_TURN duration).
 */
export function expireOneTimeModifiers(state: GameState): GameState {
  const modifiers = state.oneTimeModifiers;
  const remaining = modifiers.filter((m) => {
    if (m.consumed) return false;
    if (m.expires.type === "THIS_TURN") return false; // End of turn = expired
    return true;
  });
  if (remaining.length === modifiers.length) return state;
  return { ...state, oneTimeModifiers: remaining };
}

function matchesOneTimeFilter(
  otm: RuntimeOneTimeModifier,
  cardData: CardData,
  sourceCard: CardInstance | null | undefined,
  costAction: "PLAY_CARD" | "USE_COUNTER_EVENT"
): boolean {
  // The original instance is read before payment moves it. Free effect plays
  // never enter this paid-play calculation or consumption path (OP12 FAQ).
  const scope = otm.appliesTo;
  if (scope.action === "PLAY_CARD") {
    if (costAction !== "PLAY_CARD" || !sourceCard || sourceCard.controller !== otm.controller)
      return false;
  } else if (scope.action !== undefined && scope.action !== "MODIFY_COST") {
    return false;
  }
  if (scope.source_zone !== undefined &&
      (scope.source_zone !== "HAND" || sourceCard?.zone !== "HAND")) return false;
  const filter = scope.filter;
  if (!filter) return true;

  if (typeof filter.cost_max === "number") {
    if ((cardData.cost ?? 0) > filter.cost_max) return false;
  }
  if (typeof filter.cost_min === "number") {
    if ((cardData.cost ?? 0) < filter.cost_min) return false;
  }
  if (filter.traits) {
    const traits = filter.traits;
    const cardTraits = cardData.types ?? [];
    if (!traits.every((t: string) => cardTraits.includes(t))) return false;
  }
  if (filter.color) {
    if (!cardData.color.some((color) => color.toUpperCase() === filter.color))
      return false;
  }
  if (filter.name) {
    if (!cardHasName({
      name: cardData.name,
      nameAliases: cardNameAliases(cardData.effectSchema),
      treatsAsAllNames: cardTreatsAsAll(cardData, "names"),
    }, filter.name)) return false;
  }
  if (filter.card_type) {
    const allowedTypes = Array.isArray(filter.card_type)
      ? filter.card_type
      : [filter.card_type];
    if (
      !allowedTypes.some(
        (type) => cardData.type.toUpperCase() === type.toUpperCase()
      )
    )
      return false;
  }
  return true;
}
