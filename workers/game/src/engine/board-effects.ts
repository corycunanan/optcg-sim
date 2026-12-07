/**
 * Board effect summaries (OPT-1074).
 *
 * The board draws one diamond per active buff or debuff on the player's side
 * (BOARD-LAYOUT-SPEC.md §7). The client used to see only modified power and
 * cost values, never the effects behind them, so this module turns the
 * visible `activeEffects` and `prohibitions` into a flat, client-ready list.
 *
 * It runs on an already-filtered view (`visibleStateForPlayer` /
 * `visibleStateForSpectator`), after permanent-aura targets have been resolved
 * against the live field, so:
 *   - affected cards are field cards only, which are public by definition;
 *   - a source card the view hides is reported with a null id, never named.
 *
 * One modifier is one entry. An effect that covers several cards is one entry
 * with several `affectedInstanceIds`; an effect that covers both sides is one
 * entry per side.
 */

import type {
  BoardEffectDuration,
  BoardEffectKind,
  BoardEffectOriginLabel,
  BoardEffectPolarity,
  BoardEffectSummary,
} from "../../../../shared/game-types.js";
import type { CardData, CardInstance, GameState } from "../types.js";
import type {
  Duration,
  Modifier,
  RuntimeActiveEffect,
  RuntimeProhibition,
} from "./effect-types.js";
import { findCardInState } from "./state.js";
import { prohibitionCoversInstanceId } from "./prohibitions.js";
import { resolveModifierParam } from "./modifiers.js";

const PROHIBITION_KINDS: Readonly<Record<string, BoardEffectKind>> = {
  CANNOT_BE_KO: "PROTECTION",
  CANNOT_BE_RESTED: "PROTECTION",
  CANNOT_BE_REMOVED_FROM_FIELD: "PROTECTION",
  CANNOT_LEAVE_FIELD: "PROTECTION",
  CANNOT_BE_RETURNED_TO_HAND: "PROTECTION",
  CANNOT_BE_RETURNED_TO_DECK: "PROTECTION",
  CANNOT_BE_BLOCKED: "CANNOT_BE_BLOCKED",
  CANNOT_ATTACK: "CANNOT_ATTACK",
  CANNOT_BLOCK: "CANNOT_BLOCK",
  CANNOT_ACTIVATE_BLOCKER: "CANNOT_BLOCK",
  CANNOT_USE_BLOCKER: "CANNOT_BLOCK",
  CANNOT_PLAY_FROM_HAND: "CANNOT_PLAY",
  CANNOT_PLAY_CHARACTER: "CANNOT_PLAY",
  CANNOT_PLAY_EVENT: "CANNOT_PLAY",
  CANNOT_BE_PLAYED_BY_EFFECTS: "CANNOT_PLAY",
  CANNOT_USE_COUNTER: "CANNOT_COUNTER",
  CANNOT_ACTIVATE_EFFECT: "CANNOT_ACTIVATE",
  CANNOT_ACTIVATE_ON_PLAY: "CANNOT_ACTIVATE",
  CANNOT_DRAW: "CANNOT_DRAW",
  CANNOT_REFRESH: "CANNOT_REFRESH",
  CANNOT_ADD_LIFE: "LIFE_RESTRICTED",
  CANNOT_ADD_LIFE_TO_HAND: "LIFE_RESTRICTED",
  CANNOT_SET_DON_ACTIVE: "DON_RESTRICTED",
  CANNOT_ATTACH_DON: "DON_RESTRICTED",
};

const PROHIBITION_LABELS: Readonly<Record<string, string>> = {
  CANNOT_BE_KO: "Can't be K.O.'d",
  CANNOT_BE_RESTED: "Can't be rested",
  CANNOT_BE_REMOVED_FROM_FIELD: "Can't be removed from the field",
  CANNOT_LEAVE_FIELD: "Can't leave the field",
  CANNOT_BE_RETURNED_TO_HAND: "Can't be returned to hand",
  CANNOT_BE_RETURNED_TO_DECK: "Can't be returned to the deck",
  CANNOT_BE_BLOCKED: "Can't be blocked",
  CANNOT_ATTACK: "Can't attack",
  CANNOT_BLOCK: "Can't block",
  CANNOT_ACTIVATE_BLOCKER: "Can't activate [Blocker]",
  CANNOT_USE_BLOCKER: "Can't use [Blocker]",
  CANNOT_PLAY_FROM_HAND: "Can't be played from hand",
  CANNOT_PLAY_CHARACTER: "Can't play Characters",
  CANNOT_PLAY_EVENT: "Can't play Events",
  CANNOT_BE_PLAYED_BY_EFFECTS: "Can't be played by effects",
  CANNOT_USE_COUNTER: "Can't use Counters",
  CANNOT_ACTIVATE_EFFECT: "Can't activate effects",
  CANNOT_ACTIVATE_ON_PLAY: "Can't activate [On Play]",
  CANNOT_DRAW: "Can't draw",
  CANNOT_REFRESH: "Won't be set active in the Refresh Phase",
  CANNOT_ADD_LIFE: "Can't add cards to Life",
  CANNOT_ADD_LIFE_TO_HAND: "Can't take Life to hand",
  CANNOT_SET_DON_ACTIVE: "Can't set DON!! active",
  CANNOT_ATTACH_DON: "Can't be given DON!!",
};

/** Restrictions that help the player whose cards they cover. */
const PROTECTIVE_KINDS: ReadonlySet<BoardEffectKind> = new Set<BoardEffectKind>([
  "PROTECTION",
  "CANNOT_BE_BLOCKED",
]);

function other(player: 0 | 1): 0 | 1 {
  return player === 0 ? 1 : 0;
}

function durationSummary(
  duration: Duration | undefined,
  category: RuntimeActiveEffect["category"] | undefined,
): BoardEffectDuration {
  switch (duration?.type) {
    case "THIS_TURN":
      return { kind: "THIS_TURN", label: "This turn" };
    case "THIS_BATTLE":
      return { kind: "THIS_BATTLE", label: "This battle" };
    case "UNTIL_END_OF_OPPONENT_NEXT_END_PHASE":
      return {
        kind: "UNTIL_END_OF_OPPONENT_NEXT_END_PHASE",
        label: "Until the end of your opponent's next End Phase",
      };
    case "UNTIL_END_OF_OPPONENT_NEXT_TURN":
      return {
        kind: "UNTIL_END_OF_OPPONENT_NEXT_TURN",
        label: "Until the end of your opponent's next turn",
      };
    case "UNTIL_END_OF_YOUR_NEXT_TURN":
      return {
        kind: "UNTIL_END_OF_YOUR_NEXT_TURN",
        label: "Until the end of your next turn",
      };
    case "UNTIL_START_OF_YOUR_NEXT_TURN":
      return {
        kind: "UNTIL_START_OF_YOUR_NEXT_TURN",
        label: "Until the start of your next turn",
      };
    case "SKIP_NEXT_REFRESH":
      return { kind: "SKIP_NEXT_REFRESH", label: "Until the next Refresh Phase" };
    case "PERMANENT":
      return {
        kind: "PERMANENT",
        label:
          category === "permanent"
            ? "While the source card is in play"
            : "For the rest of the game",
      };
    case "WHILE_CONDITION":
      return { kind: "WHILE_CONDITION", label: "While its condition holds" };
    default:
      return { kind: "UNKNOWN", label: "Ongoing" };
  }
}

function originLabel(
  sourceCard: CardInstance | null,
  cardDb: Map<string, CardData>,
): BoardEffectOriginLabel {
  const type = sourceCard ? cardDb.get(sourceCard.cardId)?.type : undefined;
  switch (type?.toUpperCase()) {
    case "LEADER":
      return "Leader effect";
    case "CHARACTER":
      return "Character effect";
    case "STAGE":
      return "Stage effect";
    case "EVENT":
      return "Event effect";
    default:
      // A [Trigger] carries no runtime marker, so its effects read as the
      // effect of the card they are printed on (Prompt Spec §5 allows
      // "Trigger effect" only where the engine knows the timing).
      return "Effect";
  }
}

/**
 * The source card as the view may name it: a card the view hides (an opponent's
 * hand, either deck, a face-down Life card) is reported with null ids.
 */
function sourceSummary(
  visible: GameState,
  instanceId: string | undefined,
  controller: 0 | 1,
  cardDb: Map<string, CardData>,
): BoardEffectSummary["source"] {
  const card = instanceId ? findCardInState(visible, instanceId)?.card ?? null : null;
  const named = card && card.cardId !== "hidden" ? card : null;
  return {
    instanceId: named?.instanceId ?? null,
    cardId: named?.cardId ?? null,
    originLabel: originLabel(named, cardDb),
    controller,
  };
}

function fieldCardsOf(player: GameState["players"][number]): CardInstance[] {
  const cards: CardInstance[] = [player.leader];
  for (const character of player.characters) {
    if (character) cards.push(character);
  }
  if (player.stage) cards.push(player.stage);
  return cards;
}

function stringParam(modifier: Modifier, key: string): string | undefined {
  const value = modifier.params?.[key];
  return typeof value === "string" && value ? value : undefined;
}

function signed(amount: number): string {
  return amount >= 0 ? `+${amount}` : `${amount}`;
}

interface ModifierSummary {
  kind: BoardEffectKind;
  polarity: BoardEffectPolarity;
  label: string;
  amount?: number;
  keyword?: string;
  attribute?: string;
}

/**
 * Describe one modifier. `printedBase` is the printed power or cost of the
 * first affected card, used only to tell whether a SET value is a buff.
 */
function summarizeModifier(
  modifier: Modifier,
  effect: RuntimeActiveEffect,
  side: 0 | 1,
  printed: { power?: number; cost?: number },
  // Resolves a numeric or dynamic amount to what it is worth now (PER_COUNT
  // auras such as OP18-005), so a dynamic value is never shown as +0.
  param: (key: "amount" | "value") => number | undefined,
): ModifierSummary {
  switch (modifier.type) {
    case "MODIFY_POWER": {
      const amount = param("amount");
      if (amount === undefined) {
        return { kind: "POWER_UP", polarity: "BUFF", label: "Power changes" };
      }
      return {
        kind: amount < 0 ? "POWER_DOWN" : "POWER_UP",
        polarity: amount < 0 ? "DEBUFF" : "BUFF",
        label: `${signed(amount)} power`,
        amount,
      };
    }
    case "SET_POWER": {
      const amount = param("value");
      if (amount === undefined) {
        return { kind: "POWER_SET", polarity: "BUFF", label: "Power is set" };
      }
      const base = printed.power;
      return {
        kind: "POWER_SET",
        polarity: base !== undefined && amount < base ? "DEBUFF" : "BUFF",
        label: `Power becomes ${amount}`,
        amount,
      };
    }
    case "MODIFY_COST": {
      const amount = param("amount");
      if (amount === undefined) {
        return { kind: "COST_DOWN", polarity: "BUFF", label: "Cost changes" };
      }
      return {
        kind: amount > 0 ? "COST_UP" : "COST_DOWN",
        polarity: amount > 0 ? "DEBUFF" : "BUFF",
        label: `${signed(amount)} cost`,
        amount,
      };
    }
    case "SET_COST": {
      const amount = param("value");
      if (amount === undefined) {
        return { kind: "COST_SET", polarity: "BUFF", label: "Cost is set" };
      }
      const base = printed.cost;
      return {
        kind: "COST_SET",
        polarity: base !== undefined && amount > base ? "DEBUFF" : "BUFF",
        label: `Cost becomes ${amount}`,
        amount,
      };
    }
    case "GRANT_KEYWORD": {
      const keyword = stringParam(modifier, "keyword");
      return {
        kind: "KEYWORD_GRANTED",
        polarity: "BUFF",
        label: keyword ? `[${keyword}]` : "Gains a keyword",
        keyword,
      };
    }
    case "REMOVE_KEYWORD": {
      const keyword = stringParam(modifier, "keyword");
      return {
        kind: "KEYWORD_REMOVED",
        polarity: "DEBUFF",
        label: keyword ? `Loses [${keyword}]` : "Loses a keyword",
        keyword,
      };
    }
    case "GRANT_ATTRIBUTE": {
      const attribute = stringParam(modifier, "attribute");
      return {
        kind: "ATTRIBUTE_GRANTED",
        polarity: "BUFF",
        label: attribute ? `Gains ${attribute}` : "Gains an attribute",
        attribute,
      };
    }
    case "NEGATE_EFFECTS":
    case "NEGATE_EFFECTS_FLAG":
      return {
        kind: "EFFECTS_NEGATED",
        polarity: "DEBUFF",
        label: "Effects negated",
      };
    default:
      // An effect kind the board has no diamond for yet. Its own controller's
      // effects read as a buff on their own side, anything else as a debuff.
      return {
        kind: "OTHER",
        polarity: effect.controller === side ? "BUFF" : "DEBUFF",
        label: "Ongoing effect",
      };
  }
}

function printedValues(
  affected: readonly CardInstance[],
  cardDb: Map<string, CardData>,
): { power?: number; cost?: number } {
  const first = affected[0];
  const data = first ? cardDb.get(first.cardId) : undefined;
  return { power: data?.power ?? undefined, cost: data?.cost ?? undefined };
}

function summarizeEffects(
  visible: GameState,
  // Resolves dynamic amounts. The resolved number reveals nothing new: the
  // card's effective power or cost already reaches the client.
  authoritative: GameState,
  cardDb: Map<string, CardData>,
  fieldCards: readonly CardInstance[],
): BoardEffectSummary[] {
  const summaries: BoardEffectSummary[] = [];

  for (const effect of visible.activeEffects as RuntimeActiveEffect[]) {
    const covered = fieldCards.filter((card) =>
      effect.appliesTo?.includes(card.instanceId),
    );
    if (covered.length === 0) continue;

    const modifiers = effect.modifiers ?? [];
    modifiers.forEach((modifier, modifierIndex) => {
      for (const side of [0, 1] as const) {
        const affected = covered.filter((card) => card.controller === side);
        if (affected.length === 0) continue;
        const described = summarizeModifier(
          modifier,
          effect,
          side,
          printedValues(affected, cardDb),
          (key) =>
            resolveModifierParam(
              modifier,
              key,
              authoritative,
              effect.controller,
              cardDb,
              effect.sourceEffectBlockId,
            ),
        );
        summaries.push({
          id: `${effect.id}:${modifierIndex}:${side}`,
          kind: described.kind,
          polarity: described.polarity,
          side,
          affectedInstanceIds: affected.map((card) => card.instanceId),
          wholeSide: false,
          label: described.label,
          ...(described.amount === undefined ? {} : { amount: described.amount }),
          ...(described.keyword === undefined ? {} : { keyword: described.keyword }),
          ...(described.attribute === undefined
            ? {}
            : { attribute: described.attribute }),
          duration: durationSummary(effect.duration, effect.category),
          source: sourceSummary(
            visible,
            effect.sourceCardInstanceId,
            effect.controller,
            cardDb,
          ),
        });
      }
    });
  }

  return summaries;
}

/** The side a player-scoped prohibition restricts (rule 6-6-2 scope). */
function restrictedSide(prohibition: RuntimeProhibition): 0 | 1 {
  return prohibition.scope?.controller === "OPPONENT"
    ? other(prohibition.controller)
    : prohibition.controller;
}

function summarizeProhibitions(
  visible: GameState,
  authoritative: GameState,
  cardDb: Map<string, CardData>,
  fieldCards: readonly CardInstance[],
): BoardEffectSummary[] {
  const summaries: BoardEffectSummary[] = [];

  for (const prohibition of visible.prohibitions as RuntimeProhibition[]) {
    if (
      prohibition.usesRemaining !== null &&
      prohibition.usesRemaining !== undefined &&
      prohibition.usesRemaining <= 0
    ) {
      continue;
    }

    const kind = PROHIBITION_KINDS[prohibition.prohibitionType] ?? "OTHER";
    const label =
      PROHIBITION_LABELS[prohibition.prohibitionType] ?? "Ongoing restriction";
    // Every PERMANENT prohibition is removed when its source leaves the field
    // (expireSourceLeftZone, duration-tracker.ts), so it is source-bound.
    const duration = durationSummary(prohibition.duration, "permanent");
    const source = sourceSummary(
      visible,
      prohibition.sourceCardInstanceId,
      prohibition.controller,
      cardDb,
    );

    // A card-scoped prohibition names its cards (statically or through a
    // population target); anything else restricts the player.
    const cardScoped =
      (prohibition.appliesTo?.some((entry) =>
        fieldCards.some((card) => card.instanceId === entry),
      ) ??
        false) ||
      prohibition.target !== undefined;

    if (cardScoped) {
      const covered = fieldCards.filter((card) =>
        prohibitionCoversInstanceId(
          prohibition,
          card.instanceId,
          authoritative,
          cardDb,
        ),
      );
      for (const side of [0, 1] as const) {
        const affected = covered.filter((card) => card.controller === side);
        if (affected.length === 0) continue;
        summaries.push({
          id: `${prohibition.id}:${side}`,
          kind,
          polarity: PROTECTIVE_KINDS.has(kind) ? "BUFF" : "DEBUFF",
          side,
          affectedInstanceIds: affected.map((card) => card.instanceId),
          wholeSide: false,
          label,
          duration,
          source,
        });
      }
      continue;
    }

    const side = restrictedSide(prohibition);
    summaries.push({
      id: `${prohibition.id}:${side}`,
      kind,
      polarity: PROTECTIVE_KINDS.has(kind) ? "BUFF" : "DEBUFF",
      side,
      affectedInstanceIds: [],
      wholeSide: true,
      label,
      duration,
      source,
    });
  }

  return summaries;
}

/**
 * Build the board's buff and debuff list from a visible state.
 *
 * `visible` must already be filtered for its recipient and have permanent-aura
 * targets resolved; `authoritative` is used only to resolve a prohibition's
 * population target against the real field.
 */
export function buildBoardEffectSummaries(
  visible: GameState,
  authoritative: GameState,
  cardDb: Map<string, CardData>,
): BoardEffectSummary[] {
  const fieldCards = visible.players.flatMap(fieldCardsOf);
  return [
    ...summarizeEffects(visible, authoritative, cardDb, fieldCards),
    ...summarizeProhibitions(visible, authoritative, cardDb, fieldCards),
  ];
}
