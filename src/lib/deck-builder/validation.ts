import { stripVariantSuffix } from "../../../shared/card-parsing";
import { cardNameAliases } from "../../../shared/card-names";
/**
 * OPTCG Deck Validation Engine
 *
 * Validates deck construction rules:
 * - Exactly 1 Leader
 * - Exactly 50 cards in main deck
 * - Max 4 copies of any card, unless card effect schema overrides it
 * - Color affinity: all cards share at least one color with the Leader
 * - Format legality: no banned cards (restricted cards within limits)
 * - Banned pairs: no two cards the ban list forbids in the same deck
 * - Block rotation: if format is block-specific, all cards must be legal
 * - Leader deck restrictions: leader-authored card filters may constrain the main deck
 */

import {
  matchesTargetFilter,
  type SharedTargetFilter,
  type SharedTargetFilterCard,
} from "@shared/target-filter";
import { z } from "zod";
import { BANNED_PAIRS, type BannedPair } from "./banned-pairs";

export const DEFAULT_COPY_LIMIT = 4;
export const MAIN_DECK_SIZE = 50;

const DynamicFilterValueSchema = z.object({
  type: z.string(),
  value: z.number().optional(),
});
const FilterNumberSchema = z.union([z.number(), DynamicFilterValueSchema]);
const FilterRangeSchema = z.object({ min: z.number(), max: z.number() });

const SharedTargetFilterSchema: z.ZodType<SharedTargetFilter> = z.lazy(() =>
  z
    .object({
      controller: z.string().optional(),
      cost_exact: FilterNumberSchema.optional(),
      cost_min: FilterNumberSchema.optional(),
      cost_max: FilterNumberSchema.optional(),
      cost_range: FilterRangeSchema.optional(),
      base_cost_exact: z.number().optional(),
      base_cost_min: z.number().optional(),
      base_cost_max: z.number().optional(),
      power_exact: FilterNumberSchema.optional(),
      power_min: FilterNumberSchema.optional(),
      power_max: FilterNumberSchema.optional(),
      power_range: FilterRangeSchema.optional(),
      base_power_exact: z.number().optional(),
      base_power_min: z.number().optional(),
      base_power_max: z.number().optional(),
      color: z.string().optional(),
      color_includes: z.array(z.string()).optional(),
      color_not_matching_ref: z.string().optional(),
      traits: z.array(z.string()).optional(),
      traits_any_of: z.array(z.string()).optional(),
      traits_contains: z.array(z.string()).optional(),
      traits_exclude: z.array(z.string()).optional(),
      name: z.string().optional(),
      name_any_of: z.array(z.string()).optional(),
      name_includes: z.string().optional(),
      exclude_name: z.string().optional(),
      exclude_self: z.boolean().optional(),
      name_matching_ref: z.string().optional(),
      keywords: z.array(z.string()).optional(),
      keywords_not: z.array(z.string()).optional(),
      has_trigger: z.boolean().optional(),
      attribute: z.string().optional(),
      attribute_not: z.string().optional(),
      has_effect: z.boolean().optional(),
      no_base_effect: z.boolean().optional(),
      lacks_effect_type: z.string().optional(),
      has_counter: z.boolean().optional(),
      card_type: z.union([z.string(), z.array(z.string())]).optional(),
      is_rested: z.boolean().optional(),
      is_active: z.boolean().optional(),
      state: z.string().optional(),
      don_given_count: z
        .object({ operator: z.string(), value: FilterNumberSchema })
        .optional(),
      exclude_ref: z.string().optional(),
      unique_names: z.boolean().optional(),
      any_of: z.array(SharedTargetFilterSchema).optional(),
    })
    .strict()
);

type RuleModificationJson = Record<string, unknown>;
type DeckRestrictionType = "CANNOT_INCLUDE" | "ONLY_INCLUDE";

export interface DeckRestrictionRule {
  restriction: DeckRestrictionType;
  filter: RuleModificationJson;
}

interface DeckRestrictionCard {
  name: string;
  type: string;
  cost: number | null;
  traits: string[];
  color?: string[];
  power?: number | null;
  counter?: number | null;
  attribute?: string[];
  effectText?: string;
  triggerText?: string | null;
  effectSchema?: unknown | null;
}

export interface DeckCard {
  cardId: string;
  quantity: number;
  card: {
    id: string;
    name: string;
    color: string[];
    type: string;
    cost: number | null;
    power: number | null;
    counter: number | null;
    attribute?: string[];
    effectText?: string;
    triggerText?: string | null;
    imageUrl: string;
    banStatus: string;
    blockNumber: number;
    traits: string[];
    rarity: string;
    effectSchema?: unknown | null;
  };
}

export interface DeckLeader {
  id: string;
  banStatus?: string;
  name: string;
  color: string[];
  type: string;
  life: number | null;
  power: number | null;
  imageUrl: string;
  traits: string[];
  effectText: string;
  effectSchema?: unknown | null;
}

export type ValidationSeverity = "error" | "warning";

export interface ValidationResult {
  id: string;
  rule: string;
  message: string;
  severity: ValidationSeverity;
  passed: boolean;
  cardIds?: string[]; // Cards that caused the violation
}

export interface DeckValidation {
  isValid: boolean;
  results: ValidationResult[];
  stats: DeckStats;
}

export interface DeckStats {
  totalCards: number;
  colorBreakdown: Record<string, number>;
  costCurve: Record<number, number>;
  typeBreakdown: Record<string, number>;
  traitBreakdown: Record<string, number>;
}

function computeStats(cards: DeckCard[]): DeckStats {
  const colorBreakdown: Record<string, number> = {};
  const costCurve: Record<number, number> = {};
  const typeBreakdown: Record<string, number> = {};
  const traitBreakdown: Record<string, number> = {};
  let totalCards = 0;

  for (const dc of cards) {
    totalCards += dc.quantity;

    // Color breakdown
    for (const color of dc.card.color) {
      colorBreakdown[color] = (colorBreakdown[color] || 0) + dc.quantity;
    }

    // Cost curve (group 10+ as 10)
    if (dc.card.cost !== null) {
      const costBucket = Math.min(dc.card.cost, 10);
      costCurve[costBucket] = (costCurve[costBucket] || 0) + dc.quantity;
    }

    // Type breakdown
    typeBreakdown[dc.card.type] =
      (typeBreakdown[dc.card.type] || 0) + dc.quantity;

    // Trait breakdown
    for (const trait of dc.card.traits ?? []) {
      traitBreakdown[trait] = (traitBreakdown[trait] || 0) + dc.quantity;
    }
  }

  return {
    totalCards,
    colorBreakdown,
    costCurve,
    typeBreakdown,
    traitBreakdown,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Collect rule modifications from both schema encodings used by authored cards. */
export function collectRuleModifications(
  effectSchema: unknown
): RuleModificationJson[] {
  if (!isRecord(effectSchema)) return [];

  const mods: RuleModificationJson[] = [];
  const topLevelMods = effectSchema.rule_modifications;
  if (Array.isArray(topLevelMods)) {
    for (const mod of topLevelMods) {
      if (isRecord(mod)) mods.push(mod);
    }
  }

  const effects = effectSchema.effects;
  if (Array.isArray(effects)) {
    for (const effect of effects) {
      if (!isRecord(effect)) continue;
      if (effect.category !== "rule_modification") continue;
      if (isRecord(effect.rule)) mods.push(effect.rule);
    }
  }

  return mods;
}

export function allowsUnlimitedCopies(card: {
  effectSchema?: unknown | null;
}): boolean {
  return collectRuleModifications(card.effectSchema).some(
    (mod) =>
      mod.rule_type === "COPY_LIMIT_OVERRIDE" && mod.limit === "UNLIMITED"
  );
}

export function getDeckCardCopyLimit(card: {
  effectSchema?: unknown | null;
}): number {
  return allowsUnlimitedCopies(card) ? MAIN_DECK_SIZE : DEFAULT_COPY_LIMIT;
}

function isDeckRestrictionRule(mod: RuleModificationJson): mod is {
  rule_type: "DECK_RESTRICTION";
  restriction: DeckRestrictionType;
  filter: RuleModificationJson;
} {
  return (
    mod.rule_type === "DECK_RESTRICTION" &&
    (mod.restriction === "CANNOT_INCLUDE" ||
      mod.restriction === "ONLY_INCLUDE") &&
    isRecord(mod.filter)
  );
}

export function collectDeckRestrictionRules(leader: {
  effectSchema?: unknown | null;
}): DeckRestrictionRule[] {
  return collectRuleModifications(leader.effectSchema)
    .filter(isDeckRestrictionRule)
    .map((mod) => ({
      restriction: mod.restriction,
      filter: mod.filter,
    }));
}

export function matchesDeckRestrictionFilter(
  card: DeckRestrictionCard,
  filter: RuleModificationJson
): boolean {
  const parsedFilter = SharedTargetFilterSchema.safeParse(filter);
  if (!parsedFilter.success) return false;
  const effectText = card.effectText ?? "";
  const printedKeywords: Record<string, boolean> = {
    BLOCKER: effectText.includes("[Blocker]"),
    RUSH: effectText.includes("[Rush]"),
    RUSH_CHARACTER: effectText.includes("[Rush: Character]"),
    DOUBLE_ATTACK: effectText.includes("[Double Attack]"),
    BANISH: effectText.includes("[Banish]"),
    UNBLOCKABLE: effectText.includes("[Unblockable]"),
    TRIGGER: Boolean(card.triggerText?.trim()),
  };
  const treatsAsAll = (kind: "names" | "types" | "attributes") =>
    collectRuleModifications(card.effectSchema).some(
      (mod) =>
        mod.rule_type === "TREATED_AS_ALL_IDENTITIES" && mod[kind] === true
    );
  const sharedCard: SharedTargetFilterCard = {
    cost: card.cost ?? 0,
    baseCost: card.cost ?? 0,
    power: card.power ?? 0,
    basePower: card.power ?? 0,
    colors: card.color ?? [],
    traits: card.traits ?? [],
    name: card.name,
    nameAliases: cardNameAliases(card.effectSchema),
    attributes: card.attribute ?? [],
    cardType: card.type,
    attachedDonCount: 0,
    hasTrigger: printedKeywords.TRIGGER,
    hasEffect: effectText.trim().length > 0,
    hasBaseEffect: effectText.trim().length > 0,
    hasCounter: card.counter !== null && card.counter !== undefined,
    treatsAsAllNames: treatsAsAll("names"),
    treatsAsAllTraits: treatsAsAll("types"),
    treatsAsAllAttributes: treatsAsAll("attributes"),
  };

  return matchesTargetFilter(sharedCard, parsedFilter.data, {
    getEffectiveCost: ({ cost }) => cost,
    getEffectivePower: ({ power }) => power,
    hasKeyword: (_candidate, keyword) =>
      keyword === "BLOCKER" ||
      keyword === "RUSH" ||
      keyword === "RUSH_CHARACTER" ||
      keyword === "DOUBLE_ATTACK" ||
      keyword === "BANISH" ||
      keyword === "UNBLOCKABLE"
        ? printedKeywords[keyword]
        : true,
    hasGrantedAttribute: () => false,
    hasEffectKeyword: (_candidate, keyword) => {
      switch (keyword) {
        case "ON_PLAY":
          return effectText.includes("[On Play]");
        case "WHEN_ATTACKING":
          return effectText.includes("[When Attacking]");
        case "ON_KO":
          return effectText.includes("[On K.O.]");
        case "ON_BLOCK":
          return effectText.includes("[On Block]");
        case "COUNTER":
          return effectText.includes("[Counter]");
        case "ACTIVATE_MAIN":
          return effectText.includes("[Activate: Main]");
        default:
          return printedKeywords[keyword] ?? false;
      }
    },
    unknownKeyBehavior: "reject",
  });
}

export function isCardAllowedByDeckRestrictionRules(
  rules: DeckRestrictionRule[],
  card: DeckRestrictionCard
): boolean {
  for (const rule of rules) {
    const matchesFilter = matchesDeckRestrictionFilter(card, rule.filter);
    if (rule.restriction === "CANNOT_INCLUDE" && matchesFilter) return false;
    if (rule.restriction === "ONLY_INCLUDE" && !matchesFilter) return false;
  }

  return true;
}

export function validateBannedPairs(
  leader: Pick<DeckLeader, "id" | "name"> | null,
  cards: readonly {
    cardId: string;
    quantity: number;
    card: { name: string };
  }[],
  pairs: readonly BannedPair[] = BANNED_PAIRS
): ValidationResult {
  // Base number -> display name and the deck rows (or leader) that carry it.
  const present = new Map<string, { name: string; cardIds: string[] }>();
  const note = (cardId: string, name: string) => {
    const number = stripVariantSuffix(cardId);
    const entry = present.get(number);
    if (entry) entry.cardIds.push(cardId);
    else present.set(number, { name, cardIds: [cardId] });
  };
  if (leader) note(leader.id, leader.name);
  for (const dc of cards) {
    if (dc.quantity > 0) note(dc.cardId, dc.card.name);
  }

  const violations: string[] = [];
  const cardIds = new Set<string>();
  for (const pair of pairs) {
    const [a, b] = pair.cardIds.map((id) => present.get(id));
    if (!a || !b) continue;
    violations.push(
      `${a.name} (${pair.cardIds[0]}) and ${b.name} (${pair.cardIds[1]})`
    );
    for (const id of [...a.cardIds, ...b.cardIds]) cardIds.add(id);
  }

  return {
    id: "banned-pair",
    rule: "Banned Pairs",
    message:
      violations.length > 0
        ? `${violations.join("; ")} cannot be in the same deck`
        : "No banned pairs",
    severity: "error",
    passed: violations.length === 0,
    ...(cardIds.size > 0 ? { cardIds: [...cardIds] } : {}),
  };
}

export function validateDeck(
  leader: DeckLeader | null,
  cards: DeckCard[]
): DeckValidation {
  const results: ValidationResult[] = [];
  const stats = computeStats(cards);

  // Rule 1: Must have a leader
  results.push({
    id: "leader",
    rule: "Leader",
    message: leader ? `${leader.name}` : "No leader selected",
    severity: "error",
    passed: !!leader,
  });

  // Rule 2: Exactly 50 cards in main deck
  results.push({
    id: "deck-size",
    rule: "Deck Size",
    message: `${stats.totalCards}/${MAIN_DECK_SIZE} cards`,
    severity: "error",
    passed: stats.totalCards === MAIN_DECK_SIZE,
  });

  // Rule 3: Max 4 copies per card (unless the card's effect lifts the limit)
  const quantitiesByNumber = new Map<string, number>();
  const unlimitedNumbers = new Set<string>();
  for (const dc of cards) {
    const number = stripVariantSuffix(dc.cardId);
    if (allowsUnlimitedCopies(dc.card)) unlimitedNumbers.add(number);
    quantitiesByNumber.set(
      number,
      (quantitiesByNumber.get(number) ?? 0) + dc.quantity
    );
  }
  const overLimitCards = cards.filter(
    (dc) =>
      (quantitiesByNumber.get(stripVariantSuffix(dc.cardId)) ?? 0) >
        DEFAULT_COPY_LIMIT &&
      !unlimitedNumbers.has(stripVariantSuffix(dc.cardId))
  );
  // Alternate-art rows share a number; name each over-limit number once.
  const overLimitNamesByNumber = new Map<string, string>();
  for (const dc of overLimitCards) {
    const number = stripVariantSuffix(dc.cardId);
    if (!overLimitNamesByNumber.has(number))
      overLimitNamesByNumber.set(number, dc.card.name);
  }
  results.push({
    id: "copy-limit",
    rule: "Copy Limit",
    message:
      overLimitCards.length > 0
        ? `${Array.from(overLimitNamesByNumber, ([number, name]) => `${name} (${quantitiesByNumber.get(number)})`).join(", ")} exceed 4-copy limit`
        : "All cards within 4-copy limit",
    severity: "error",
    passed: overLimitCards.length === 0,
    cardIds: overLimitCards.map((dc) => dc.cardId),
  });

  // Rule 4: Color affinity — all cards must share at least one color with the leader
  if (leader) {
    const leaderColors = new Set(leader.color);
    const colorViolations = cards.filter(
      (dc) => !dc.card.color.some((c) => leaderColors.has(c))
    );
    results.push({
      id: "color-affinity",
      rule: "Color Affinity",
      message:
        colorViolations.length > 0
          ? `${colorViolations.length} card(s) don't share a color with ${leader.name}: ${colorViolations.map((dc) => dc.card.name).join(", ")}`
          : "All cards share a color with leader",
      severity: "error",
      passed: colorViolations.length === 0,
      cardIds: colorViolations.map((dc) => dc.cardId),
    });

    const deckRestrictionRules = collectDeckRestrictionRules(leader);
    if (deckRestrictionRules.length > 0) {
      const deckRestrictionViolations = cards.filter(
        (dc) =>
          !isCardAllowedByDeckRestrictionRules(deckRestrictionRules, dc.card)
      );
      results.push({
        id: "leader-deck-restriction",
        rule: "Leader Restriction",
        message:
          deckRestrictionViolations.length > 0
            ? `${deckRestrictionViolations.length} card(s) violate ${leader.name}'s deck restriction: ${deckRestrictionViolations.map((dc) => dc.card.name).join(", ")}`
            : "All cards satisfy leader deck restrictions",
        severity: "error",
        passed: deckRestrictionViolations.length === 0,
        cardIds: deckRestrictionViolations.map((dc) => dc.cardId),
      });
    }
  }

  // Rule 5: Ban status
  const bannedCards = [
    ...(leader?.banStatus === "BANNED"
      ? [{ cardId: leader.id, card: leader }]
      : []),
    ...cards.filter((dc) => dc.card.banStatus === "BANNED"),
  ];
  results.push({
    id: "ban-status",
    rule: "Ban List",
    message:
      bannedCards.length > 0
        ? `${bannedCards.map((dc) => dc.card.name).join(", ")} banned`
        : "No banned cards",
    severity: "error",
    passed: bannedCards.length === 0,
    cardIds: bannedCards.map((dc) => dc.cardId),
  });

  // Rule 5b: Banned pairs — two cards that cannot be in the same deck,
  // matched by base number across alternate arts, Leader included.
  results.push(validateBannedPairs(leader, cards));

  // Rule 6: Restricted cards (max 1 copy across all art variants)
  const restrictedNumbers = new Set(
    cards
      .filter((dc) => dc.card.banStatus === "RESTRICTED")
      .map((dc) => stripVariantSuffix(dc.cardId))
  );
  const restrictedOver = cards.filter(
    (dc) =>
      restrictedNumbers.has(stripVariantSuffix(dc.cardId)) &&
      (quantitiesByNumber.get(stripVariantSuffix(dc.cardId)) ?? 0) > 1
  );
  if (restrictedOver.length > 0) {
    const namesByNumber = new Map<string, string>();
    for (const dc of restrictedOver) {
      const number = stripVariantSuffix(dc.cardId);
      if (!namesByNumber.has(number)) namesByNumber.set(number, dc.card.name);
    }
    results.push({
      id: "restricted",
      rule: "Restricted",
      message: `${Array.from(namesByNumber, ([number, name]) => `${name} (${quantitiesByNumber.get(number)})`).join(", ")} — restricted cards limited to 1 copy`,
      severity: "error",
      passed: false,
      cardIds: restrictedOver.map((dc) => dc.cardId),
    });
  } else {
    results.push({
      id: "restricted",
      rule: "Restricted",
      message: "No restricted card violations",
      severity: "error",
      passed: true,
    });
  }

  // Warning: No leader types in main deck
  const leadersInDeck = cards.filter((dc) => dc.card.type === "Leader");
  if (leadersInDeck.length > 0) {
    results.push({
      id: "no-leaders-in-deck",
      rule: "No Leaders in Main Deck",
      message: `${leadersInDeck.map((dc) => dc.card.name).join(", ")} — Leader cards cannot be in the main deck`,
      severity: "error",
      passed: false,
      cardIds: leadersInDeck.map((dc) => dc.cardId),
    });
  }

  const isValid = results.every((r) => r.passed || r.severity === "warning");

  return { isValid, results, stats };
}
