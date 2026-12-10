import type {
  BattleCombatantPreview,
  CardInstance,
  BattlePowerChange,
  BattlePreview,
  BattlePreviewOutcome,
  CardDb,
} from "@shared/game-types";
import { formatBattlePower } from "./battle-step";

/**
 * The battle line (docs/design/PROMPT-SPEC.md §7.4, OPT-1102). Every value
 * comes from the worker's battle preview (OPT-1077); these helpers only
 * format it. The client computes no power and no outcome.
 */

export type PowerMark = "up" | "down" | null;

/** ▲ when the power was raised, ▼ when lowered, nothing when unchanged. */
export function powerMark(basePower: number, power: number): PowerMark {
  if (power > basePower) return "up";
  if (power < basePower) return "down";
  return null;
}

/** "▲ 10,000", "▼ 3,000" or "5,000" (§5 "Power"). */
export function markedPower(basePower: number, power: number): string {
  const mark = powerMark(basePower, power);
  const value = formatBattlePower(power);
  if (mark === "up") return `▲ ${value}`;
  if (mark === "down") return `▼ ${value}`;
  return value;
}

/** Spoken form of a marked power, for the line's accessible name. */
export function spokenPower(basePower: number, power: number): string {
  const mark = powerMark(basePower, power);
  const value = formatBattlePower(power);
  if (mark === "up") return `${value} power, raised`;
  if (mark === "down") return `${value} power, lowered`;
  return `${value} power`;
}

export interface BoardPowerTag {
  mark: "up" | "down";
  /** "▲ 6,000" */
  text: string;
  /** "6,000 power, raised" */
  spoken: string;
}

/**
 * The mark on a Leader's or Character's power on the board (§7.4, OPT-1120):
 * the worker's effective power against the printed base, the same pair the
 * battle line compares. Unchanged power, or a state without the worker's
 * power fields, gets no tag.
 */
export function boardPowerTag(
  card: Pick<CardInstance, "basePower" | "effectivePower">,
): BoardPowerTag | null {
  const { basePower, effectivePower } = card;
  if (basePower === undefined || effectivePower === undefined) return null;
  const mark = powerMark(basePower, effectivePower);
  if (!mark) return null;
  return {
    mark,
    text: markedPower(basePower, effectivePower),
    spoken: spokenPower(basePower, effectivePower),
  };
}

function signed(amount: number): string {
  const value = formatBattlePower(Math.abs(amount));
  return amount < 0 ? `-${value}` : `+${value}`;
}

export interface PowerChangeRow {
  source: string;
  value: string;
}

/**
 * One row per change, by source card ID: "OP01-006: +2000" (§7.4). The DON!!
 * bonus has no source card, so it reads "DON!!". An effect whose source the
 * viewer cannot see (the worker leaves it unnamed, OPT-1117) reads "Effect".
 * A "becomes" effect shows the power it sets.
 */
export function powerChangeRow(change: BattlePowerChange): PowerChangeRow {
  const source =
    change.sourceCardId ?? (change.kind === "DON" ? "DON!!" : "Effect");
  const value = change.sets
    ? `becomes ${formatBattlePower(change.amount)}`
    : signed(change.amount);
  return { source, value };
}

/** "Total: +N" under the rows. */
export function powerChangeTotal(total: number): string {
  return `Total: ${signed(total)}`;
}

export type OutcomeTone = "harm" | "safe";

export interface OutcomeBadge {
  text: string;
  tone: OutcomeTone;
}

/**
 * The defender's outcome badge (§7.4): "You take 1 damage", "You take 2
 * damage", "You lose the game", "[Name] is K.O.'d", "No damage". A result a
 * prohibition or replacement stops reads "No damage": nothing happens.
 */
export function outcomeBadge(
  outcome: BattlePreviewOutcome,
  koName: string,
): OutcomeBadge {
  switch (outcome.kind) {
    case "TAKE_DAMAGE":
      return {
        text: outcome.damage === 2 ? "You take 2 damage" : "You take 1 damage",
        tone: "harm",
      };
    case "LOSE_GAME":
      return { text: "You lose the game", tone: "harm" };
    case "KO":
      return { text: `${koName} is K.O.'d`, tone: "harm" };
    case "NO_DAMAGE":
    case "PREVENTED":
      return { text: "No damage", tone: "safe" };
  }
}

export interface BattleLineFighter {
  instanceId: string;
  name: string;
  basePower: number;
  power: number;
  /** Null when the worker sent no preview: the changes are unknown. */
  changes: PowerChangeRow[] | null;
  total: string | null;
}

export interface BattleLineModel {
  attacker: BattleLineFighter;
  target: BattleLineFighter;
  /** Only the defender sees the badge. */
  outcome: OutcomeBadge | null;
}

function cardName(cardId: string, cardDb: CardDb): string {
  return cardDb[cardId]?.name ?? cardId;
}

function fighter(
  combatant: BattleCombatantPreview,
  cardDb: CardDb,
): BattleLineFighter {
  return {
    instanceId: combatant.instanceId,
    name: cardName(combatant.cardId, cardDb),
    basePower: combatant.basePower,
    power: combatant.power,
    changes: combatant.powerChanges.map(powerChangeRow),
    total: powerChangeTotal(combatant.powerChangeTotal),
  };
}

/** The battle line for one viewer. `viewer` is null for a spectator. */
export function battleLineModel(
  preview: BattlePreview,
  viewer: 0 | 1 | null,
  cardDb: CardDb,
): BattleLineModel {
  const defender = preview.target.controller;
  // The worker sends the outcome to the defender only (OPT-1117).
  const outcome = viewer !== null && viewer === defender ? preview.outcome : undefined;
  const koId = outcome?.koInstanceId;
  const koName =
    koId === preview.attacker.instanceId
      ? cardName(preview.attacker.cardId, cardDb)
      : cardName(preview.target.cardId, cardDb);
  return {
    attacker: fighter(preview.attacker, cardDb),
    target: fighter(preview.target, cardDb),
    outcome: outcome ? outcomeBadge(outcome, koName) : null,
  };
}

/**
 * The tag a dragged Counter card carries (§7.3): the power the battle target
 * would have with it played, as the worker computed it. Null when the
 * worker sent no option for this card.
 */
export function counterDragTag(
  preview: BattlePreview | null | undefined,
  cardInstanceId: string,
): string | null {
  const option = preview?.counterOptions?.find(
    (candidate) => candidate.instanceId === cardInstanceId,
  );
  // A Counter the rules forbid right now changes nothing: no tag.
  if (!option || !option.playable || !preview) return null;
  return markedPower(preview.target.basePower, option.targetPowerAfter);
}

/**
 * Names and powers only, for a battle the worker sent no preview for (an
 * older worker, a sandbox scenario): no marks, no changes, no badge.
 */
export function plainBattleLine(
  attacker: { name: string; power: number },
  target: { name: string; power: number },
): BattleLineModel {
  const plain = (side: { name: string; power: number }): BattleLineFighter => ({
    instanceId: "",
    name: side.name,
    basePower: side.power,
    power: side.power,
    changes: null,
    total: null,
  });
  return { attacker: plain(attacker), target: plain(target), outcome: null };
}
