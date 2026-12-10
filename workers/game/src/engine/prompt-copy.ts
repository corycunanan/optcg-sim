/**
 * Prompt copy (OPT-1075).
 *
 * Every prompt leaves the worker with the three pieces of copy the effect
 * modal shows, so the client stops assembling titles of its own:
 *
 *   - the origin label ("Leader effect", "Battle", "… · Cost" while a cost is
 *     being paid — never "Your effect"; the client adds "Opponent's");
 *   - the headline: one imperative line, sentence case, under about 60
 *     characters, counts written "a", "2" or "up to 2", and "K.O." never "KO";
 *   - the helper line on a card pick: "Select {count} from {zone}", with two
 *     zones joined by "or", and never on an option, yes/no or waiting prompt.
 *
 * The rules are PROMPT-SPEC.md §5; the wording follows the copy tables in
 * "Effect modal copy: every prompt". Buttons are the client's job.
 *
 * It runs where `withPromptSourceCard` runs, once, as a prompt is sent, so no
 * prompt builder has to carry copy.
 */

import type {
  CardInstance,
  PromptOptions,
  PromptOriginLabel,
} from "../../../../shared/game-types.js";
import type {
  CardData,
  EffectStackFrame,
  GameState,
  PendingPromptState,
} from "../types.js";
import type { Action, Target } from "./effect-types.js";
import { findCardInState } from "./state.js";
import {
  actionTitle,
  generateHeadline,
} from "./effect-resolver/target-instruction.js";
import { resolvePromptSourceCard } from "./prompt-source.js";

/** The Block Step's headline; transport builds that prompt without a frame. */
export const BLOCK_STEP_HEADLINE = "Block with a [Blocker] Character?";

/** Headline of a prompt the engine words itself, whatever raised it. */
const FIXED_HEADLINES = {
  SELECT_BLOCKER: BLOCK_STEP_HEADLINE,
  REVEAL_TRIGGER: "Activate this Life card's Trigger?",
  OPTIONAL_EFFECT: "Activate this effect?",
  TRIGGER_ORDER: "Choose which effect to activate first",
  PLAYER_CHOICE: "Choose one of the following actions",
  COST_CHOICE: "Choose a cost to pay",
} as const;

function originFromCardType(type: string | undefined): PromptOriginLabel {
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
      return "Character effect";
  }
}

/** True while the frame that raised the prompt is still collecting costs. */
function isPayingCosts(frame: EffectStackFrame | undefined): boolean {
  if (!frame) return false;
  return (frame.costs?.length ?? 0) > 0 && !frame.costsPaid;
}

function frameOf(
  state: GameState,
  prompt: PendingPromptState,
): EffectStackFrame | undefined {
  const context = prompt.resumeContext;
  if (typeof context === "string") {
    return state.effectStack.find((candidate) => candidate.id === context);
  }
  return state.effectStack[state.effectStack.length - 1];
}

function pausedAction(frame: EffectStackFrame | undefined): Action | null | undefined {
  return frame?.pausedAction;
}

/**
 * The origin label: the source card's type, plus "· Cost" on a cost step.
 * "Battle" for the Block and Counter Steps, which have no source card, and
 * "Trigger effect" for a Life card's [Trigger].
 */
function originLabelFor(
  state: GameState,
  prompt: PendingPromptState,
  cardDb: Map<string, CardData>,
): PromptOriginLabel | undefined {
  const options = prompt.options;
  if (options.promptType === "SELECT_BLOCKER") return "Battle";
  if (options.promptType === "REVEAL_TRIGGER") return "Trigger effect";
  if (options.promptType === "PLAYER_CHOICE" && options.source === "PREGAME") {
    return undefined;
  }

  const sourceCard = options.sourceCard ?? resolvePromptSourceCard(state, prompt);
  if (!sourceCard) return undefined;
  const found = findCardInState(state, sourceCard.instanceId)?.card;
  const data = cardDb.get(found?.cardId ?? sourceCard.cardId);
  const base = originFromCardType(data?.type);
  return isPayingCosts(frameOf(state, prompt)) ? (`${base} · Cost` as PromptOriginLabel) : base;
}

/** Zone wording for the helper line, from the copy doc's zone table. */
function zonePhrase(
  cards: readonly CardInstance[],
  respondingPlayer: 0 | 1,
): string | undefined {
  const zones = new Set(cards.map((card) => card.zone));
  const owners = new Set(cards.map((card) => card.controller));
  const bothSides = owners.size > 1;
  const mine = owners.has(respondingPlayer) && !bothSides;
  const owner = bothSides ? "" : mine ? "your " : "your opponent's ";

  const fieldZones = ["LEADER", "CHARACTER", "STAGE"] as const;
  const onlyField = [...zones].every((zone) =>
    (fieldZones as readonly string[]).includes(zone),
  );

  if (onlyField) {
    if (zones.has("LEADER") && zones.has("CHARACTER") && zones.has("STAGE")) {
      return bothSides ? "the cards on the field" : `${owner}cards on the field`;
    }
    if (zones.has("LEADER") && zones.has("CHARACTER")) {
      return bothSides
        ? "the Leaders and Characters on the field"
        : `${owner}Leader or Characters`;
    }
    if (zones.has("CHARACTER")) {
      return bothSides ? "the Characters on the field" : `${owner}Characters`;
    }
    if (zones.has("STAGE")) return `${owner}Stage`;
    if (zones.has("LEADER")) return `${owner}Leader`;
  }

  if (zones.size !== 1) return undefined;
  switch ([...zones][0]) {
    case "HAND":
      return `${owner}hand`;
    case "TRASH":
      return `${owner}trash`;
    case "LIFE":
      return `${owner}Life`;
    case "DECK":
      // A deck pick lays out the top N; a whole-deck search has no count to
      // name, so it reads as the deck itself.
      return cards.length > 1
        ? `the top ${cards.length} of ${owner}deck`
        : `${owner}deck`;
    case "COST_AREA":
      return `${owner}DON!! cards`;
    default:
      return undefined;
  }
}

/** "1", "2", "up to 2", "1 to 3" — the helper line's count (§5). */
function helperCount(countMin: number, countMax: number): string {
  if (countMin === countMax) return String(countMin);
  if (countMin === 0) return `up to ${countMax}`;
  return `${countMin} to ${countMax}`;
}

/**
 * "Select {count} from {zone}". Two zones share one "your": "your hand or
 * Stage". Only card picks get one.
 */
function helperLineFor(
  prompt: PendingPromptState,
  respondingPlayer: 0 | 1,
): string | undefined {
  const options = prompt.options;
  if (options.promptType === "SELECT_TARGET") {
    const pickable = options.cards.filter(
      (card) =>
        options.validTargets.length === 0 ||
        options.validTargets.includes(card.instanceId),
    );
    const zone = zonesPhrase(pickable, respondingPlayer);
    if (!zone) return undefined;
    return `Select ${helperCount(options.countMin, options.countMax)} from ${zone}`;
  }

  if (options.promptType === "ARRANGE_TOP_CARDS") {
    if (!options.validTargets) return undefined;
    const pickable = options.cards.filter((card) =>
      options.validTargets?.includes(card.instanceId),
    );
    const zone = zonesPhrase(options.cards, respondingPlayer);
    if (!zone || pickable.length === 0) return undefined;
    return `Select ${helperCount(0, options.maxKeep ?? 1)} from ${zone}`;
  }

  return undefined;
}

/** One phrase for every zone the pick spans, joined by "or". */
function zonesPhrase(
  cards: readonly CardInstance[],
  respondingPlayer: 0 | 1,
): string | undefined {
  if (cards.length === 0) return undefined;
  const single = zonePhrase(cards, respondingPlayer);
  if (single) return single;

  const byZone = new Map<string, CardInstance[]>();
  for (const card of cards) {
    const group = byZone.get(card.zone);
    if (group) group.push(card);
    else byZone.set(card.zone, [card]);
  }

  const phrases: string[] = [];
  for (const group of byZone.values()) {
    const phrase = zonePhrase(group, respondingPlayer);
    if (!phrase) return undefined;
    phrases.push(phrase);
  }
  if (phrases.length < 2) return phrases[0];

  // "your hand or Stage", not "your hand or your Stage".
  return phrases
    .map((phrase, index) =>
      index > 0 && phrase.startsWith("your ") && phrases[0].startsWith("your ")
        ? phrase.slice("your ".length)
        : phrase,
    )
    .join(" or ");
}

/** "KO" → "K.O.", and no trailing period (§5). */
function normalizeHeadline(text: string): string {
  return text
    .replace(/\bKO\b/g, "K.O.")
    .replace(/\.$/, "")
    .trim();
}

/**
 * The pick's own zone as a target, for an action that carries none: a fixed
 * cost such as "trash 1 card from your hand" names its zone in the prompt's
 * cards, not in a target block.
 */
function zoneTarget(prompt: PendingPromptState): Target | undefined {
  const options = prompt.options;
  if (options.promptType !== "SELECT_TARGET") return undefined;
  const cards = options.cards.filter(
    (card) =>
      options.validTargets.length === 0 ||
      options.validTargets.includes(card.instanceId),
  );
  if (cards.length === 0) return undefined;
  const zones = new Set(cards.map((card) => card.zone));
  if (zones.size !== 1) return undefined;
  const owners = new Set(cards.map((card) => card.controller));
  if (owners.size !== 1) return undefined;

  const controller = owners.has(prompt.respondingPlayer) ? "SELF" : "OPPONENT";
  const type: string | undefined = {
    HAND: "CARD_IN_HAND",
    TRASH: "CARD_IN_TRASH",
    DECK: "CARD_IN_DECK",
    LIFE: "LIFE_CARD",
    CHARACTER: "CHARACTER",
    STAGE: "STAGE",
    COST_AREA: "DON_IN_COST_AREA",
  }[cards[0].zone as string];
  return type ? ({ type, controller } as Target) : undefined;
}

/** Longest "you may" headline before it falls back to the fixed line. */
const MAX_CLAUSE_HEADLINE = 100;

function sentenceCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * "Then, you may add 1 card from the top of your Life cards to your hand."
 * → "Add 1 card from the top of your Life cards to your hand?" The prompt's
 * description is already the printed "you may" clause (resolver's
 * `optionalClauseDescription`); anything that is not one clause (the whole
 * block, a cost, the generic fallback) gets no headline.
 */
export function optionalClauseHeadline(description: string | undefined): string | undefined {
  if (!description) return undefined;
  const match = /\byou may\s+(.+)$/i.exec(description.trim());
  if (!match) return undefined;
  const clause = match[1].replace(/[.?!]+$/, "").trim();
  // One clause only: no cost colon, and no second sentence ("K.O." is not one).
  if (!clause || clause.includes(":") || /[.!?]\s/.test(clause.replace(/K\.O\./g, "KO"))) {
    return undefined;
  }
  if (/^resolve this effect$/i.test(clause)) return undefined;
  const headline = `${sentenceCase(normalizeHeadline(clause))}?`;
  return headline.length <= MAX_CLAUSE_HEADLINE ? headline : undefined;
}

/**
 * "If this Character would be K.O.'d, you may trash 1 card from your hand
 * instead." → "Trash 1 card from your hand instead?"
 */
export function replacementHeadline(description: string | undefined): string | undefined {
  if (!description) return undefined;
  // Stay inside one sentence; "K.O." is not a sentence end.
  const shielded = description.replace(/K\.O\./g, "K\u2024O\u2024");
  const match = /\byou may\s+([^.:]+?)\s+instead\b/i.exec(shielded);
  if (!match) return undefined;
  const action = match[1].replace(/\u2024/g, ".").trim();
  if (!action) return undefined;
  const headline = `${sentenceCase(normalizeHeadline(action))} instead?`;
  return headline.length <= MAX_CLAUSE_HEADLINE ? headline : undefined;
}

/**
 * The engine's own instruction lines for two-button choices, in the copy
 * doc's words. The engine keeps its `effectDescription` (the client's
 * `classifyPlayerChoice` reads it); only the headline changes.
 */
const INSTRUCTION_HEADLINES: ReadonlyArray<readonly [RegExp, (match: RegExpExecArray) => string]> = [
  [/^Choose top or bottom of your Life cards to add to your hand\.?$/i, () => "Add your top or bottom Life card to your hand"],
  [/^Choose top or bottom of your Life cards to trash\.?$/i, () => "Trash your top or bottom Life card"],
  [/^Choose top or bottom of your deck for the placed cards\.?$/i, () => "Place them at the top or bottom of your deck"],
  [/^Play (.+) as Active or Rested\??$/i, (match) => `Play ${match[1]} active or rested?`],
];

export function instructionHeadline(description: string | undefined): string | undefined {
  const text = description?.trim();
  if (!text) return undefined;
  for (const [pattern, headline] of INSTRUCTION_HEADLINES) {
    const match = pattern.exec(text);
    if (match) return headline(match);
  }
  return undefined;
}

function headlineFor(
  state: GameState,
  prompt: PendingPromptState,
): string | undefined {
  const options = prompt.options;

  if (options.promptType === "SELECT_BLOCKER") return FIXED_HEADLINES.SELECT_BLOCKER;
  if (options.promptType === "REVEAL_TRIGGER") return FIXED_HEADLINES.REVEAL_TRIGGER;

  if (options.promptType === "OPTIONAL_EFFECT") {
    // OPT-1080 moves an optional effect whose first cost is a pick onto that
    // pick, so what is left here is a plain yes/no. A whole optional effect
    // reads "Activate this effect?" (OPT-1122); a "you may" in the middle of
    // an effect and an optional replacement name what they would do, since
    // the compact modal hides the effect text (OPT-1125).
    const frame = typeof prompt.resumeContext === "string" ? frameOf(state, prompt) : undefined;
    const isReplacement =
      frame !== undefined
        ? frame.replacement !== undefined || frame.replacementBatch !== undefined
        : prompt.resumeContext === null;
    if (isReplacement) {
      return replacementHeadline(options.effectDescription) ?? FIXED_HEADLINES.OPTIONAL_EFFECT;
    }
    if (frame?.pausedAction) {
      return optionalClauseHeadline(options.effectDescription) ?? FIXED_HEADLINES.OPTIONAL_EFFECT;
    }
    return FIXED_HEADLINES.OPTIONAL_EFFECT;
  }

  if (options.promptType === "PLAYER_CHOICE") {
    if (options.source === "PREGAME") return normalizeHeadline(options.effectDescription);
    const label = options.actionLabel;
    if (label === "Choose an Effect") return FIXED_HEADLINES.TRIGGER_ORDER;
    if (label === "Pay Cost") return FIXED_HEADLINES.COST_CHOICE;
    const instruction = instructionHeadline(options.effectDescription);
    if (instruction) return instruction;
    return normalizeHeadline(options.effectDescription || FIXED_HEADLINES.PLAYER_CHOICE);
  }

  if (options.promptType === "REDISTRIBUTE_DON") {
    return `Move up to ${options.maxTransfers} DON!! between your Leader and Characters`;
  }

  // A card pick: generate the headline from the paused action and its target,
  // and fall back to the prompt's own instruction text.
  const frame = frameOf(state, prompt);
  const action = pausedAction(frame);
  const target =
    (action as { target?: Target } | null | undefined)?.target ??
    zoneTarget(prompt);
  if (action && target) {
    const counts =
      options.promptType === "SELECT_TARGET"
        ? ([options.countMin, options.countMax] as const)
        : ([0, options.maxKeep ?? 1] as const);
    const generated = generateHeadline(action, target, counts[0], counts[1]);
    if (generated) return normalizeHeadline(generated);
  }

  const written =
    options.promptType === "SELECT_TARGET"
      ? options.instruction ?? options.effectDescription
      : options.effectDescription;
  if (written) return normalizeHeadline(written);
  const title = actionTitle(action);
  return title ? normalizeHeadline(title) : undefined;
}

/**
 * Return `prompt` with its origin label, headline and helper line attached.
 * Fields already set by a builder are kept.
 */
export function withPromptCopy(
  state: GameState,
  prompt: PendingPromptState,
  cardDb: Map<string, CardData>,
): PendingPromptState {
  const options = prompt.options;
  const originLabel = options.originLabel ?? originLabelFor(state, prompt, cardDb);
  const headline = options.headline ?? headlineFor(state, prompt);
  const helperLine =
    options.helperLine ?? helperLineFor(prompt, prompt.respondingPlayer);

  if (!originLabel && !headline && !helperLine) return prompt;
  return {
    ...prompt,
    options: {
      ...options,
      ...(originLabel ? { originLabel } : {}),
      ...(headline ? { headline } : {}),
      ...(helperLine ? { helperLine } : {}),
    } as PromptOptions,
  };
}
