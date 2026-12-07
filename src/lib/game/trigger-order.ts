import type {
  CardDb,
  PlayerChoicePrompt,
  PromptOptions,
} from "@shared/game-types";
import { parseEffectBlocks, segmentEffectText } from "./effect-clauses";
import { classifyPlayerChoice } from "./player-choice";

/**
 * "Activate an effect?" (docs/design/PROMPT-SPEC.md §6.5): two or more
 * effects fired by one event, shown as one tile per source card in the board
 * center.
 *
 * The per-effect details come from the worker's `triggerOrder` field
 * (OPT-1108, Track 3). Until that lands in `shared/game-types.ts` the shape
 * is copied here; replace these local types with the shared ones then.
 */
export type TriggerOrderZone =
  | "LEADER"
  | "CHARACTER"
  | "STAGE"
  | "TRASH"
  | "HAND"
  | "DECK"
  | "LIFE"
  | "REMOVED";

export interface TriggerOrderEntry {
  /** Matches `choices[].id`. */
  choiceId: string;
  cardId: string;
  /** Present only while the source is still on the field. */
  instanceId?: string;
  effectBlockId: string;
  effectIndex?: number;
  required: boolean;
  hasCost: boolean;
  zone: TriggerOrderZone;
}

export interface TriggerOrderView {
  /** "[Name] was played", "Your opponent attacked". */
  eventLabel?: string;
  entries: TriggerOrderEntry[];
}

type TriggerOrderPrompt = PlayerChoicePrompt & {
  triggerOrder?: TriggerOrderView;
};

/** The trigger-order details, when the worker sent them. */
export function triggerOrderOf(
  prompt: PromptOptions | null | undefined
): TriggerOrderView | null {
  if (!prompt || prompt.promptType !== "PLAYER_CHOICE") return null;
  if (classifyPlayerChoice(prompt) !== "trigger-order") return null;
  const view = (prompt as TriggerOrderPrompt).triggerOrder;
  return view && Array.isArray(view.entries) && view.entries.length > 0
    ? view
    : null;
}

/** The choice id that declines every effect that is left. */
export const DECLINE_ALL_CHOICE_ID = "done";

/** Zone badge above a tile whose source has left the field (§6.5). */
const ZONE_BADGE: Partial<Record<TriggerOrderZone, string>> = {
  TRASH: "In trash",
  HAND: "In hand",
  DECK: "In deck",
  LIFE: "In Life",
  REMOVED: "Removed from game",
};

export interface EffectRowEffect {
  choiceId: string;
  effectBlockId: string;
  required: boolean;
  hasCost: boolean;
  /** Already resolved this round (the worker greys it out). */
  resolved: boolean;
  /** The effect's line of card text, for the pinned tooltip. */
  text: string;
}

export interface EffectRowLine {
  text: string;
  /** Fired and still waiting: clickable, white. Anything else is grey. */
  pending: EffectRowEffect | null;
  /** Fired and already resolved this round. */
  used: boolean;
}

export interface EffectRowTile {
  /** One tile per source card instance: two copies are two tiles. */
  key: string;
  cardId: string;
  instanceId?: string;
  zone: TriggerOrderZone;
  zoneBadge?: string;
  /** Effects this card fired that are still waiting. */
  pending: EffectRowEffect[];
  /** Any of the waiting effects is required. */
  required: boolean;
  /** Every printed line of the card, fired ones marked. */
  lines: EffectRowLine[];
}

export interface EffectRow {
  eventLabel?: string;
  tiles: EffectRowTile[];
  /** Required effects still waiting. */
  requiredLeft: number;
  /** Skip declines everything left; only once no required effect waits. */
  canSkip: boolean;
}

/** The source instance part of a worker ordering id
 * (`<sourceInstanceId>:<effectBlockId>:<n>`). */
function sourceKey(entry: TriggerOrderEntry): string {
  const marker = `:${entry.effectBlockId}:`;
  const at = entry.choiceId.lastIndexOf(marker);
  return at > 0 ? entry.choiceId.slice(0, at) : entry.choiceId;
}

/** "Name: effect text" from the worker's choice label, minus the name. */
function labelText(label: string | undefined, name: string | undefined) {
  if (!label) return "";
  if (name && label.startsWith(`${name}: `)) return label.slice(name.length + 2);
  return label;
}

/** The tiles of an "Activate an effect?" row, in the worker's order. */
export function buildEffectRow(
  prompt: Pick<PlayerChoicePrompt, "choices">,
  view: TriggerOrderView,
  cardDb: CardDb
): EffectRow {
  const choices = new Map(prompt.choices.map((choice) => [choice.id, choice]));
  const tiles = new Map<string, EffectRowTile>();

  for (const entry of view.entries) {
    const choice = choices.get(entry.choiceId);
    if (!choice) continue;
    const key = sourceKey(entry);
    const data = cardDb[entry.cardId];
    let tile = tiles.get(key);
    if (!tile) {
      const onField =
        entry.zone === "LEADER" ||
        entry.zone === "CHARACTER" ||
        entry.zone === "STAGE";
      tile = {
        key,
        cardId: entry.cardId,
        instanceId: entry.instanceId,
        zone: entry.zone,
        zoneBadge: onField ? undefined : ZONE_BADGE[entry.zone],
        pending: [],
        required: false,
        lines: [],
      };
      tiles.set(key, tile);
    }
    const effect: EffectRowEffect = {
      choiceId: entry.choiceId,
      effectBlockId: entry.effectBlockId,
      required: entry.required,
      hasCost: entry.hasCost,
      resolved: !!choice.disabled,
      text: labelText(choice.label, data?.name),
    };
    if (!effect.resolved) {
      tile.pending.push(effect);
      if (effect.required) tile.required = true;
    }
  }

  for (const tile of tiles.values()) {
    tile.lines = tileLines(tile, cardDb, view);
  }

  const ordered = [...tiles.values()].filter((tile) => tile.pending.length > 0);
  const requiredLeft = ordered.reduce(
    (sum, tile) => sum + tile.pending.filter((effect) => effect.required).length,
    0
  );
  return {
    eventLabel: view.eventLabel,
    tiles: ordered,
    requiredLeft,
    // The worker offers "done" only once every remaining effect is optional.
    canSkip: requiredLeft === 0 && choices.has(DECLINE_ALL_CHOICE_ID),
  };
}

/** The card's printed lines, with the fired ones matched by block id; any
 * fired effect no line matches is added from the worker's label. */
function tileLines(
  tile: EffectRowTile,
  cardDb: CardDb,
  view: TriggerOrderView
): EffectRowLine[] {
  const data = cardDb[tile.cardId];
  const fired = view.entries.filter(
    (entry) => sourceKey(entry) === tile.key
  );
  const pendingByBlock = new Map(
    tile.pending.map((effect) => [effect.effectBlockId, effect])
  );
  const usedBlocks = new Set(
    fired
      .map((entry) => entry.effectBlockId)
      .filter((blockId) => !pendingByBlock.has(blockId))
  );
  const clauses = data
    ? segmentEffectText(data.effectText ?? "", parseEffectBlocks(data.effectSchema))
    : [];
  const matched = new Set<string>();
  const lines: EffectRowLine[] = clauses.map((clause) => {
    const pending =
      clause.blockId && !matched.has(clause.blockId)
        ? (pendingByBlock.get(clause.blockId) ?? null)
        : null;
    if (pending) matched.add(pending.effectBlockId);
    return {
      text: clause.text,
      pending,
      used: !!clause.blockId && usedBlocks.has(clause.blockId) && !pending,
    };
  });
  for (const effect of tile.pending) {
    if (!matched.has(effect.effectBlockId)) {
      lines.push({ text: effect.text, pending: effect, used: false });
    }
  }
  return lines;
}

/** "Activate the required effects first: N left" (§6.5). */
export function effectRowHelper(row: EffectRow): string | undefined {
  return row.requiredLeft > 0
    ? `Activate the required effects first: ${row.requiredLeft} left`
    : undefined;
}

/** Field zones a tile flies out of: `boardZoneKey` zone names. */
export function pileZoneOf(zone: TriggerOrderZone): string | null {
  switch (zone) {
    case "TRASH":
      return "trash";
    case "LIFE":
      return "life";
    case "DECK":
      return "deck";
    case "HAND":
      return "hand";
    default:
      return null;
  }
}
