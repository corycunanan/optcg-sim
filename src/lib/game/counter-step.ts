import type {
  CardData,
  CardInstance,
  GameAction,
  PlayerState,
  PromptOptions,
} from "@shared/game-types";
import { isCounterEvent } from "./counter-eligibility";

/**
 * The defender's Counter Step (docs/design/PROMPT-SPEC.md §7.3). Each Counter
 * card is played on its own, by a drag onto a target or by the click path
 * (select a card, select a target, Confirm). There are no groups. Pure
 * functions so the drag, the click path and the hand agree on every rule.
 */

export interface CounterUsability {
  /** Shows the eligible ring and can be played now. */
  usable: boolean;
  /** Why a card is dimmed. */
  reason?: string;
}

/** The [Counter] clause of an Event's text, or the whole text. */
function counterClause(text: string): string {
  const start = text.indexOf("[Counter]");
  if (start < 0) return text;
  const rest = text.slice(start + "[Counter]".length);
  const next = rest.search(/\[(Main|Trigger|On Play|When Attacking)\]/);
  return next < 0 ? rest : rest.slice(0, next);
}

/**
 * A Counter Event whose [Counter] text targets one of the defender's own
 * Leader or Characters ("up to 1 of your Leader or Character cards"). The
 * card it is dropped on is that target, so no second prompt appears.
 */
export function counterEventTargetsOwnCard(
  data: Pick<CardData, "type" | "effectText"> | undefined
): boolean {
  return counterEventTargetKinds(data) !== null;
}

/** "up to 1 of your Leader or Character cards", "... your Leader cards". */
const OWN_CARD_TARGET =
  /\bof your (Leader or Character|Leader|Character) cards?\b/i;
/** The shorter wording some sets print: "Up to 1 of your Leader gains",
 * "Up to 1 of your Leader or Characters gains". Only when it opens the
 * [Counter] text, follows its cost (":") or follows a leading "If ..."
 * condition, so a second, own-side pick after "Then," is never read as the
 * card the Event is dropped on. */
const OWN_POWER_TARGET =
  /(?:^\s*|:\s*|^\s*If [^,.]*,\s*)up to 1 of your (Leader or Charact\w*|Leader|Characters?) gains?\b/i;

/** Which of the defender's own cards a Counter Event's [Counter] text can
 * target: "your Leader" only, "your Character" only, or both. Null when the
 * Event has no own-side target. */
function counterEventTargetKinds(
  data: Pick<CardData, "type" | "effectText"> | undefined
): { leader: boolean; character: boolean } | null {
  if (!isCounterEvent(data)) return null;
  const clause = counterClause(data!.effectText);
  const match = OWN_CARD_TARGET.exec(clause) ?? OWN_POWER_TARGET.exec(clause);
  if (!match) return null;
  const words = match[1].toLowerCase();
  return {
    leader: words.includes("leader"),
    character: words.includes("character"),
  };
}

export type CounterTargetKind = "leader" | "character";

/**
 * Whether a Counter card can be given to one of the defender's own cards of
 * this kind. Character and Stage Counters take any of them (rule
 * 7-1-3-1-1); a Counter Event takes only what its own text names, so a
 * Leader-only Event (OP10-019) never lights a Character.
 */
export function counterTakesTarget(
  data: Pick<CardData, "type" | "effectText"> | undefined,
  kind: CounterTargetKind
): boolean {
  if (!data) return false;
  if (data.type === "Character" || data.type === "Stage") return true;
  const kinds = counterEventTargetKinds(data);
  return !!kinds && kinds[kind];
}

/**
 * Whether a hand card can be played as a Counter right now. Characters (and
 * Stages while a field card grants them a Counter, OPT-1046) need a Counter
 * value; Counter Events need enough active DON!! for their cost. The server
 * stays authoritative.
 */
export function counterUsability(
  card: CardInstance,
  data: CardData | undefined,
  options: { stageCounterGranted?: boolean; availableDon?: number } = {}
): CounterUsability {
  if (!data) return { usable: false, reason: "This card cannot be used as a counter." };
  if (data.type === "Event") {
    if (!isCounterEvent(data)) {
      return { usable: false, reason: "This card cannot be used as a counter." };
    }
    const cost = card.effectiveCost ?? data.cost ?? 0;
    if (options.availableDon !== undefined && cost > options.availableDon) {
      return {
        usable: false,
        reason: `Need ${cost - options.availableDon} more DON`,
      };
    }
    return { usable: true };
  }
  if (data.type === "Stage" && !options.stageCounterGranted) {
    return { usable: false, reason: "This card cannot be used as a counter." };
  }
  if (data.type !== "Character" && data.type !== "Stage") {
    return { usable: false, reason: "This card cannot be used as a counter." };
  }
  const value = card.effectiveCounter ?? data.counter ?? 0;
  return value > 0
    ? { usable: true }
    : { usable: false, reason: "This card has no Counter." };
}

/** The defender's Leader and Characters: every legal Counter target
 * (rule 7-1-3-1-1). */
export function ownCounterTargets(
  me: PlayerState | null,
  data?: Pick<CardData, "type" | "effectText">
): CardInstance[] {
  if (!me) return [];
  const leader =
    me.leader && (!data || counterTakesTarget(data, "leader")) ? [me.leader] : [];
  const characters =
    !data || counterTakesTarget(data, "character") ? me.characters : [];
  return [...leader, ...characters].filter(
    (card): card is CardInstance => !!card
  );
}

/** Whether a Counter card needs a target picked on the board. */
export function counterNeedsTarget(data: CardData | undefined): boolean {
  if (!data) return false;
  if (data.type === "Event") return counterEventTargetsOwnCard(data);
  return true;
}

/**
 * The action one Counter card sends. A Character or Stage gives its Counter
 * to `targetInstanceId`; an Event is activated, naming the attacked card when
 * it has no target of its own.
 */
export function counterAction(
  card: CardInstance,
  data: CardData | undefined,
  targetInstanceId: string | null,
  attackedInstanceId: string
): GameAction | null {
  if (!data) return null;
  if (data.type === "Event") {
    return {
      type: "USE_COUNTER_EVENT",
      cardInstanceId: card.instanceId,
      counterTargetInstanceId: targetInstanceId ?? attackedInstanceId,
    };
  }
  if (!targetInstanceId) return null;
  return {
    type: "USE_COUNTER",
    cardInstanceId: card.instanceId,
    counterTargetInstanceId: targetInstanceId,
  };
}

/** A Counter Event dropped on one of the defender's cards: that card answers
 * the Event's own "up to 1 of your Leader or Character" pick. */
export interface CounterEventTarget {
  eventCardId: string;
  targetInstanceId: string;
}

/**
 * Whether `prompt` is the Event's own target pick that the drop already
 * answered. Only a single-card pick that offers the dropped card, raised by
 * that Event (when the prompt names its source), qualifies.
 */
export function answersCounterEventPick(
  prompt: PromptOptions | null,
  pending: CounterEventTarget | null
): boolean {
  if (!prompt || !pending || prompt.promptType !== "SELECT_TARGET") return false;
  if (prompt.countMax !== 1) return false;
  if (prompt.dualTargets || prompt.blindSelection) return false;
  if (!prompt.validTargets.includes(pending.targetInstanceId)) return false;
  if (prompt.sourceCard && prompt.sourceCard.cardId !== pending.eventCardId) {
    return false;
  }
  return true;
}
