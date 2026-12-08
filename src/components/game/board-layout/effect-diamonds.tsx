"use client";

/**
 * OPT-1088 — buff and debuff diamonds in the top-left corner (Board Layout
 * Spec §7).
 *
 * One diamond per entry in the server's `boardEffects` list (OPT-1074): the
 * client never infers an effect from modified values. Only the viewer's side
 * is shown. No panel, labels or legend: a green diamond is a buff, a red one
 * a debuff, and the icon names the kind. Rows nest: 3 per row, 72px apart,
 * every other row shifted half a step right and only half a step down.
 * Hover, keyboard focus and press-and-hold open a tooltip with the effect,
 * a Buff/Debuff tag, the affected cards, the duration and the source card.
 */

import { useCallback, useMemo, useState, type ReactNode } from "react";
import type {
  BoardEffectKind,
  BoardEffectSummary,
  CardDb,
  PlayerState,
} from "@shared/game-types";
import { TooltipContent, TooltipProvider, TooltipRoot, TooltipTrigger } from "@/components/ui";
import { usePressAndHold } from "@/hooks/use-press-and-hold";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { effectDiamondIn } from "@/lib/motion";

/** Distance between diamond centres in a row (board px). */
export const DIAMOND_STEP = 72;
/** Diamonds per row. */
export const DIAMONDS_PER_ROW = 3;
/** Just under the 48px navbar, level with the opponent's stats column. */
const DIAMONDS_STYLE = { top: 72 };

/** Board-px offset of the diamond at `index` within the nest. */
export function diamondPosition(index: number): { left: number; top: number } {
  const row = Math.floor(index / DIAMONDS_PER_ROW);
  const column = index % DIAMONDS_PER_ROW;
  return {
    left: column * DIAMOND_STEP + (row % 2 === 1 ? DIAMOND_STEP / 2 : 0),
    top: row * (DIAMOND_STEP / 2),
  };
}

/** The entries the viewer sees: only effects on their own side. */
export function effectsForSide(
  effects: readonly BoardEffectSummary[] | undefined,
  side: 0 | 1,
): BoardEffectSummary[] {
  return (effects ?? []).filter((effect) => effect.side === side);
}

/**
 * The server writes a duration from its controller's point of view. When the
 * viewer is the other player, "your" and "your opponent's" swap.
 */
export function durationForViewer(
  label: string,
  controller: 0 | 1,
  viewer: 0 | 1,
): string {
  if (controller === viewer) return label;
  return label.replace(/\byour opponent's\b|\byour\b/g, (match) =>
    match === "your" ? "your opponent's" : "your",
  );
}

/** "Leader effect" from the viewer's own card, "Opponent's Leader effect" otherwise. */
export function originForViewer(
  originLabel: string,
  controller: 0 | 1,
  viewer: 0 | 1,
): string {
  if (controller === viewer) return originLabel;
  return originLabel === "Effect" ? "Opponent's effect" : `Opponent's ${originLabel}`;
}

/** Names of the visible field cards an entry covers, in field order. */
export function affectedCardNames(
  effect: BoardEffectSummary,
  player: PlayerState | null,
  cardDb: CardDb,
): string[] {
  if (!player) return [];
  const field = [player.leader, ...player.characters, player.stage];
  const names: string[] = [];
  for (const instanceId of effect.affectedInstanceIds) {
    const card = field.find((candidate) => candidate?.instanceId === instanceId);
    if (card) names.push(cardDb[card.cardId]?.name ?? card.cardId);
  }
  return names;
}

type IconName =
  | "up"
  | "down"
  | "set"
  | "cost"
  | "shield"
  | "noAttack"
  | "rush"
  | "keyword"
  | "keywordLost"
  | "negated"
  | "blocked"
  | "other";

export function iconForEffect(effect: BoardEffectSummary): IconName {
  const byKind: Record<BoardEffectKind, IconName> = {
    POWER_UP: "up",
    POWER_DOWN: "down",
    POWER_SET: "set",
    COST_UP: "cost",
    COST_DOWN: "cost",
    COST_SET: "cost",
    KEYWORD_GRANTED: "keyword",
    KEYWORD_REMOVED: "keywordLost",
    ATTRIBUTE_GRANTED: "keyword",
    EFFECTS_NEGATED: "negated",
    PROTECTION: "shield",
    CANNOT_ATTACK: "noAttack",
    CANNOT_BLOCK: "blocked",
    CANNOT_BE_BLOCKED: "shield",
    CANNOT_PLAY: "blocked",
    CANNOT_ACTIVATE: "blocked",
    CANNOT_COUNTER: "blocked",
    CANNOT_DRAW: "blocked",
    CANNOT_REFRESH: "blocked",
    LIFE_RESTRICTED: "blocked",
    DON_RESTRICTED: "blocked",
    OTHER: "other",
  };
  if (effect.kind === "KEYWORD_GRANTED" && effect.keyword?.toLowerCase() === "rush") {
    return "rush";
  }
  return byKind[effect.kind] ?? "other";
}

const ICON_PROPS = {
  viewBox: "0 0 24 24",
  "aria-hidden": true,
  className: "relative size-6",
} as const;

const ICONS: Record<IconName, ReactNode> = {
  up: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
    </svg>
  ),
  down: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5.5 12.5 12 19l6.5-6.5" />
    </svg>
  ),
  set: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      <path d="M5 9h14M5 15h14" />
    </svg>
  ),
  cost: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.4">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M15.2 9.2a4 4 0 1 0 0 5.6" strokeLinecap="round" />
    </svg>
  ),
  shield: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round">
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8 7.5 9.5 4.3-1.5 7.5-4.9 7.5-9.5V6z" />
    </svg>
  ),
  noAttack: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <path d="M14.5 4.5 19.5 4.5 19.5 9.5 9 20 4 15z" />
      <circle cx="12" cy="12" r="9.5" strokeWidth="2" />
      <path d="M5.3 5.3 18.7 18.7" strokeWidth="2" />
    </svg>
  ),
  rush: (
    <svg {...ICON_PROPS} fill="currentColor">
      <path d="M13.5 2 5 13.5h6L10 22l9-12h-6.2z" />
    </svg>
  ),
  keyword: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v16M4 12h16" />
    </svg>
  ),
  keywordLost: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      <path d="M4 12h16" />
    </svg>
  ),
  negated: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 6 18 18" />
    </svg>
  ),
  blocked: (
    <svg {...ICON_PROPS} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6.5 17.5 17.5 6.5" />
    </svg>
  ),
  other: (
    <svg {...ICON_PROPS} fill="currentColor">
      <circle cx="12" cy="12" r="3.5" />
    </svg>
  ),
};

export interface EffectDiamondsProps {
  effects: readonly BoardEffectSummary[] | undefined;
  /** The side whose effects are shown: the viewer's, or the bottom player's for spectators. */
  side: 0 | 1;
  /** Whose words the tooltip uses ("your", "Opponent's"). */
  viewer: 0 | 1;
  player: PlayerState | null;
  cardDb: CardDb;
  /** A spectator sees the bottom player's side, named by seat. */
  spectator?: boolean;
}

export function EffectDiamonds({
  effects,
  side,
  viewer,
  player,
  cardDb,
  spectator = false,
}: EffectDiamondsProps) {
  const shown = useMemo(() => effectsForSide(effects, side), [effects, side]);
  if (shown.length === 0) return null;
  return (
    <TooltipProvider>
      <ul
        aria-label={spectator ? `Effects on Player ${side + 1}'s side` : "Effects on your side"}
        className="pointer-events-none absolute left-6 z-20"
        style={DIAMONDS_STYLE}
      >
        {shown.map((effect, index) => (
          <EffectDiamond
            key={effect.id}
            effect={effect}
            index={index}
            viewer={viewer}
            player={player}
            cardDb={cardDb}
          />
        ))}
      </ul>
    </TooltipProvider>
  );
}

function EffectDiamond({
  effect,
  index,
  viewer,
  player,
  cardDb,
}: {
  effect: BoardEffectSummary;
  index: number;
  viewer: 0 | 1;
  player: PlayerState | null;
  cardDb: CardDb;
}) {
  const [open, setOpen] = useState(false);
  const openFromHold = useCallback(() => setOpen(true), []);
  const hold = usePressAndHold(openFromHold);
  const debuff = effect.polarity === "DEBUFF";
  const tag = debuff ? "Debuff" : "Buff";
  const reducedMotion = !!useReducedMotion();
  return (
    <motion.li
      className="absolute size-16"
      style={diamondPosition(index)}
      initial={
        reducedMotion ? effectDiamondIn.initialReduced : effectDiamondIn.initial
      }
      animate={effectDiamondIn.animate}
      transition={
        reducedMotion
          ? effectDiamondIn.transitionReduced
          : effectDiamondIn.transition
      }
    >
      <TooltipRoot delayDuration={150} open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild {...hold}>
          <button
            type="button"
            aria-label={`${tag}: ${effect.label}`}
            className={cn(
              "group pointer-events-auto grid size-16 place-items-center rounded-md outline-none",
              "focus-visible:ring-4 focus-visible:ring-gb-accent-amber",
              debuff ? "text-gb-debuff-icon" : "text-gb-buff-icon",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute size-11 rotate-45 rounded border-2 shadow-md transition-transform duration-150",
                "group-hover:scale-110 group-data-[state=delayed-open]:scale-110 group-data-[state=instant-open]:scale-110",
                debuff
                  ? "border-gb-debuff-edge bg-gb-debuff-fill"
                  : "border-gb-buff-edge bg-gb-buff-fill",
              )}
            />
            {ICONS[iconForEffect(effect)]}
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="right"
          align="start"
          sideOffset={8}
          className="bg-gb-surface-info gb-edge-info text-gb-text z-[250] w-[360px] max-w-none rounded-none p-3 shadow-none"
        >
          <EffectTooltipBody effect={effect} viewer={viewer} player={player} cardDb={cardDb} />
        </TooltipContent>
      </TooltipRoot>
    </motion.li>
  );
}

function EffectTooltipBody({
  effect,
  viewer,
  player,
  cardDb,
}: {
  effect: BoardEffectSummary;
  viewer: 0 | 1;
  player: PlayerState | null;
  cardDb: CardDb;
}) {
  const debuff = effect.polarity === "DEBUFF";
  const names = affectedCardNames(effect, player, cardDb);
  const affects = effect.wholeSide
    ? viewer === effect.side
      ? "You"
      : "Your opponent"
    : names.length > 0
      ? names.join(", ")
      : "—";
  const sourceName = effect.source.cardId
    ? (cardDb[effect.source.cardId]?.name ?? effect.source.cardId)
    : "A hidden card";
  return (
    <div className="flex flex-col gap-2 font-sans">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-lg font-bold">{effect.label}</span>
        <span
          className={cn(
            "rounded px-1 text-sm font-bold",
            debuff ? "bg-gb-debuff-fill text-gb-debuff-icon" : "bg-gb-buff-fill text-gb-buff-icon",
          )}
        >
          {debuff ? "Debuff" : "Buff"}
        </span>
      </div>
      <hr className="border-gb-border-strong" />
      <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2 text-base">
        <dt className="text-gb-text-subtle">Affects</dt>
        <dd>{affects}</dd>
        <dt className="text-gb-text-subtle">Duration</dt>
        <dd>{durationForViewer(effect.duration.label, effect.source.controller, viewer)}</dd>
        <dt className="text-gb-text-subtle">From</dt>
        <dd className="flex flex-col">
          <span>{sourceName}</span>
          <span className="text-gb-text-subtle text-sm">
            {originForViewer(effect.source.originLabel, effect.source.controller, viewer)}
          </span>
        </dd>
      </dl>
    </div>
  );
}
