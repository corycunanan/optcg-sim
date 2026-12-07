/**
 * Battle preview (OPT-1077).
 *
 * The battle line shows what the battle would do if it resolved right now
 * (PROMPT-SPEC.md §7.4). The client must not work that out: the result depends
 * on replacement effects and battle prohibitions it cannot see, and on the
 * value layers only the engine evaluates (§1 principle 6).
 *
 * Everything here is a dry run. Power is read through `getEffectivePower`,
 * prohibitions through the same check the Damage Step uses, and replacements
 * through `scanReplacementsForBatch`, which probes substitutes on a private
 * clone. No state is written and no random number is drawn.
 */

import type {
  BattleCombatantPreview,
  BattleCounterOption,
  BattlePowerChange,
  BattlePreview,
  BattlePreviewOutcome,
} from "../../../../shared/game-types.js";
import type { CardData, CardInstance, GameState } from "../types.js";
import type { RuntimeActiveEffect } from "./effect-types.js";
import { findCardInState } from "./state.js";
import {
  getEffectiveBasePower,
  getEffectivePower,
  resolveModifierParam,
  getEffectiveCost,
  isModifierConditionMet,
  isEffectConditionMet,
  modifierAppliesToCard,
} from "./modifiers.js";
import { hasEffectiveKeyword } from "./keywords.js";
import { checkProhibitions, isRemovalProhibited, isProhibitedForCard } from "./prohibitions.js";
import { getEffectiveCounterValue } from "./counter-value.js";
import { scanReplacementsForBatch } from "./replacements.js";
import { resolverExecutionServices } from "./effect-resolver/resolver.js";

/** DON!! bonus per attached DON!! card, on its controller's turn (rule 6-5-5-2). */
const DON_POWER = 1000;

/**
 * Every change to this card's power in this battle, by source card: the DON!!
 * bonus, each Counter card played on it, and each power modifier that applies
 * to it. Not only Counters (§7.4).
 */
function powerChangesFor(
  card: CardInstance,
  data: CardData,
  printed: number,
  state: GameState,
  cardDb: Map<string, CardData>,
): BattlePowerChange[] {
  const changes: BattlePowerChange[] = [];

  const donCount = card.attachedDon.length;
  if (donCount > 0 && card.controller === state.turn.activePlayerIndex) {
    changes.push({
      sourceCardId: null,
      kind: "DON",
      amount: donCount * DON_POWER,
    });
  }

  // Layer 1: only the highest applicable setting counts (§4-9-2-1), so list
  // the one setter whose resolved value is the effective base, if any.
  const base = getEffectiveBasePower(card, data, state, cardDb);
  let setter: BattlePowerChange | null = null;
  // Layer 2: each additive modifier, with its amount resolved the way the
  // evaluator resolves it (dynamic amounts such as PER_COUNT included).
  const additive: BattlePowerChange[] = [];
  for (const effect of state.activeEffects as RuntimeActiveEffect[]) {
    if (!isEffectConditionMet(effect, state, cardDb)) continue;
    for (const modifier of effect.modifiers ?? []) {
      if (modifier.type !== "MODIFY_POWER" && modifier.type !== "SET_POWER") continue;
      if (!isModifierConditionMet(effect, modifier, state, cardDb)) continue;
      if (!modifierAppliesToCard(effect, modifier, card, state, cardDb)) continue;

      const sets = modifier.type === "SET_POWER";
      const amount = resolveModifierParam(
        modifier,
        sets ? "value" : "amount",
        state,
        effect.controller,
        cardDb,
        effect.sourceEffectBlockId,
      );
      if (amount === undefined) continue;
      const source = findCardInState(state, effect.sourceCardInstanceId)?.card;
      const change: BattlePowerChange = {
        sourceCardId: source?.cardId ?? null,
        ...(source ? { sourceInstanceId: source.instanceId } : {}),
        kind: "EFFECT",
        amount,
        ...(sets ? { sets: true } : {}),
      };
      if (!sets) additive.push(change);
      else if (setter === null && base !== printed && amount === base) setter = change;
    }
  }
  if (setter) changes.push(setter);
  changes.push(...additive);

  changes.push(...counterChangesFor(card, state));
  return changes;
}

/**
 * The Counter cards played on this card in this battle, read from the event
 * log since the attack was declared. Their power is layer P4 of the target's
 * effective power, so it has no active effect of its own to read.
 */
function counterChangesFor(card: CardInstance, state: GameState): BattlePowerChange[] {
  let declaredAt = -1;
  for (let index = state.eventLog.length - 1; index >= 0; index -= 1) {
    if (state.eventLog[index].type === "ATTACK_DECLARED") {
      declaredAt = index;
      break;
    }
  }
  if (declaredAt < 0) return [];

  const changes: BattlePowerChange[] = [];
  for (const event of state.eventLog.slice(declaredAt)) {
    if (event.type !== "COUNTER_USED") continue;
    const { counterTargetInstanceId, counterValue, cardId } = event.payload;
    if (counterTargetInstanceId !== card.instanceId) continue;
    if (!counterValue) continue;
    changes.push({ sourceCardId: cardId ?? null, kind: "COUNTER", amount: counterValue });
  }
  return changes;
}

function combatantPreview(
  card: CardInstance,
  state: GameState,
  cardDb: Map<string, CardData>,
): BattleCombatantPreview | null {
  const data = cardDb.get(card.cardId);
  if (!data) return null;
  const basePower = data.power ?? 0;
  const power = getEffectivePower(card, data, state, cardDb);
  return {
    instanceId: card.instanceId,
    cardId: card.cardId,
    controller: card.controller,
    basePower,
    power,
    powerChanges: powerChangesFor(card, data, basePower, state, cardDb),
    powerChangeTotal: power - basePower,
  };
}

/** Mandatory and optional replacements that would meet this battle result. */
function replacementState(
  state: GameState,
  targetInstanceId: string,
  event: "WOULD_BE_KO" | "WOULD_TAKE_DAMAGE",
  attackingPlayer: 0 | 1,
  cardDb: Map<string, CardData>,
): { mandatory: boolean; optional: boolean } {
  const matches = scanReplacementsForBatch(
    state,
    [targetInstanceId],
    event,
    "battle",
    attackingPlayer,
    cardDb,
    resolverExecutionServices,
  );
  return {
    mandatory: matches.some((match) => !match.optional),
    optional: matches.some((match) => match.optional),
  };
}

function outcomeFor(
  state: GameState,
  attacker: CardInstance,
  target: CardInstance,
  attackerPower: number,
  targetPower: number,
  cardDb: Map<string, CardData>,
): BattlePreviewOutcome {
  // Rule 7-1-4-1: a tie goes to the attacker.
  if (attackerPower < targetPower) return { kind: "NO_DAMAGE" };

  const attackingPlayer = attacker.controller;

  if (target.zone === "LEADER") {
    const attackerData = cardDb.get(attacker.cardId);
    const damage: 1 | 2 =
      attackerData &&
      hasEffectiveKeyword(attacker, attackerData, "DOUBLE_ATTACK", state, cardDb)
        ? 2
        : 1;

    // OPT-1032: a damage replacement replaces the whole instance, so it
    // prevents every point and the 0-Life defeat with it.
    const replacement = replacementState(
      state,
      target.instanceId,
      "WOULD_TAKE_DAMAGE",
      attackingPlayer,
      cardDb,
    );
    if (replacement.mandatory) {
      return { kind: "PREVENTED", preventedBy: "REPLACEMENT" };
    }

    const life = state.players[target.controller].life.length;
    const outcome: BattlePreviewOutcome =
      life < damage ? { kind: "LOSE_GAME" } : { kind: "TAKE_DAMAGE", damage };
    return replacement.optional ? { ...outcome, mayChange: true } : outcome;
  }

  if (target.zone !== "CHARACTER") return { kind: "NO_DAMAGE" };

  if (
    isRemovalProhibited(
      state,
      target.instanceId,
      {
        action: "KO",
        cause: "BATTLE",
        causingController: attackingPlayer,
        sourceCardInstanceId: attacker.instanceId,
      },
      cardDb,
    )
  ) {
    return { kind: "PREVENTED", preventedBy: "PROHIBITION" };
  }

  const replacement = replacementState(
    state,
    target.instanceId,
    "WOULD_BE_KO",
    attackingPlayer,
    cardDb,
  );
  if (replacement.mandatory) {
    return { kind: "PREVENTED", preventedBy: "REPLACEMENT" };
  }
  const outcome: BattlePreviewOutcome = { kind: "KO", koInstanceId: target.instanceId };
  return replacement.optional ? { ...outcome, mayChange: true } : outcome;
}

/**
 * The defender's own Counter cards and the power the target would have with
 * each one played (§7.3). Hand contents are private, so the caller gives this
 * only to the defender.
 */
function counterOptionsFor(
  state: GameState,
  defender: 0 | 1,
  target: CardInstance,
  targetPower: number,
  cardDb: Map<string, CardData>,
): BattleCounterOption[] {
  // The same veto validation applies to the defender's USE_COUNTER action
  // (a player-scoped CANNOT_USE_COUNTER), plus any scoped to the target.
  const cannotUseCounter =
    checkProhibitions(
      state,
      { type: "USE_COUNTER", cardInstanceId: "", counterTargetInstanceId: target.instanceId },
      cardDb,
      defender,
    ) !== null ||
    isProhibitedForCard(state, target.instanceId, "CANNOT_USE_COUNTER", cardDb);
  const options: BattleCounterOption[] = [];

  for (const card of state.players[defender].hand) {
    const data = cardDb.get(card.cardId);
    if (!data) continue;

    if (data.type === "Character" || data.type === "Stage") {
      // OPT-1046: a Stage with a granted Counter is a symbol counter too.
      const counterPower = getEffectiveCounterValue(card, data, state, cardDb);
      if (counterPower <= 0) continue;
      options.push({
        instanceId: card.instanceId,
        cardId: card.cardId,
        counterPower,
        targetPowerAfter: targetPower + counterPower,
        playable: !cannotUseCounter,
      });
      continue;
    }

    if (data.type === "Event" && data.effectText.includes("[Counter]")) {
      // A Counter Event's power is in its effect, not a counter symbol, so the
      // tag shows the target's power unchanged until the effect resolves.
      const cost = getEffectiveCost(
        data,
        state,
        card.instanceId,
        cardDb,
        true,
        undefined,
        "USE_COUNTER_EVENT",
      );
      const activeDon = state.players[defender].donCostArea.filter(
        (don) => don.state === "ACTIVE" && !don.attachedTo,
      ).length;
      options.push({
        instanceId: card.instanceId,
        cardId: card.cardId,
        counterPower: 0,
        targetPowerAfter: targetPower,
        playable: !cannotUseCounter && activeDon >= cost,
      });
    }
  }

  return options;
}

/**
 * Build the open battle's preview for one seat, or null when no battle is
 * open or a combatant has left the field (rule 7-1-3-1-3: the battle ends).
 */
export function buildBattlePreview(
  state: GameState,
  receivingPlayer: 0 | 1,
  cardDb: Map<string, CardData>,
): BattlePreview | null {
  const battle = state.turn.battle;
  if (!battle) return null;

  const attackerCard = findCardInState(state, battle.attackerInstanceId)?.card;
  const targetCard = findCardInState(state, battle.targetInstanceId)?.card;
  if (!attackerCard || !targetCard) return null;
  if (attackerCard.zone !== "LEADER" && attackerCard.zone !== "CHARACTER") return null;
  if (targetCard.zone !== "LEADER" && targetCard.zone !== "CHARACTER") return null;

  const attacker = combatantPreview(attackerCard, state, cardDb);
  const target = combatantPreview(targetCard, state, cardDb);
  if (!attacker || !target) return null;

  const preview: BattlePreview = {
    battleId: battle.battleId,
    ...(battle.step ? { step: battle.step } : {}),
    attacker,
    target,
    outcome: outcomeFor(
      state,
      attackerCard,
      targetCard,
      attacker.power,
      target.power,
      cardDb,
    ),
  };

  const defender = targetCard.controller;
  if (receivingPlayer === defender && state.turn.battleSubPhase === "COUNTER_STEP") {
    preview.counterOptions = counterOptionsFor(
      state,
      defender,
      targetCard,
      target.power,
      cardDb,
    );
  }

  return preview;
}
