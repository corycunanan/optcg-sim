"use client";

/**
 * OPT-1073 — match stats in the right-hand corners (Board Layout Spec §8).
 *
 * One column per player, no header: the opponent's at top right, yours at
 * bottom right. Each row is an icon plus a live number. A number that
 * changes flashes gold; Life at 1 or 0 turns red. Counts come straight from
 * the player's state, so the trash total stays true while trash cards are
 * laid out in a pick fan or grid. Rendered inside the scaled board, so the
 * in-board type floor applies.
 */

import { useEffect, useState, type ReactNode } from "react";
import type { PlayerState } from "@shared/game-types";
import { cn } from "@/lib/utils";
import { motionTime } from "@/lib/animation-speed";

/** How long a changed number stays gold. */
export const MATCH_STAT_FLASH_MS = 700;

export type MatchStatKey = "life" | "hand" | "trash" | "deck" | "activeDon";

export interface MatchStatValues {
  life: number;
  hand: number;
  trash: number;
  deck: number;
  activeDon: number;
}

export function matchStatValues(player: PlayerState): MatchStatValues {
  return {
    life: player.life.length,
    hand: player.hand.length,
    trash: player.trash.length,
    deck: player.deck.length,
    activeDon: player.donCostArea.filter((don) => don.state === "ACTIVE").length,
  };
}

/** Just under the 48px navbar, with the same 24px inset as the corner. */
const MATCH_STATS_TOP = 72;
/** Each column keeps to its own half of the board; rows shrink to fit on
 *  short viewports instead of running into the other player's column. */
/** Half-heights the turn stack needs between the two columns: its three
 *  tiles and the End phase slot (4 x 40px + 3 x 8px) reach 92px above and
 *  below the middle, plus an 8px gap. Only
 *  short boards feel it; the rows shrink to stay clear. */
const CONTROL_ABOVE = 100;
const CONTROL_BELOW = 100;
const TOP_COLUMN_STYLE = {
  top: MATCH_STATS_TOP,
  maxHeight: `calc(50% - ${MATCH_STATS_TOP + CONTROL_ABOVE}px)`,
};
const BOTTOM_COLUMN_STYLE = { maxHeight: `calc(50% - ${24 + CONTROL_BELOW}px)` };

const ICON_CLASS = "size-7 max-h-full";

const ROWS: { key: MatchStatKey; label: string; icon: ReactNode }[] = [
  {
    key: "life",
    label: "Life",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={cn(ICON_CLASS, "fill-gb-accent-rose")}>
        <path d="M12 21s-7.5-4.6-9.5-9.3C1 8 3.3 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.7 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21z" />
      </svg>
    ),
  },
  {
    key: "hand",
    label: "Cards in hand",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" className={ICON_CLASS}>
        <rect x="3" y="6" width="10" height="14" rx="1.5" transform="rotate(-12 8 13)" />
        <rect x="11" y="4" width="10" height="14" rx="1.5" transform="rotate(10 16 11)" />
      </svg>
    ),
  },
  {
    key: "trash",
    label: "Trash",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={ICON_CLASS}>
        <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
      </svg>
    ),
  },
  {
    key: "deck",
    label: "Deck",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" className={ICON_CLASS}>
        <rect x="6" y="3" width="12" height="16" rx="1.5" />
        <path d="M4 7v12.5A1.5 1.5 0 0 0 5.5 21H15" />
      </svg>
    ),
  },
  {
    key: "activeDon",
    label: "Active DON!!",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={ICON_CLASS}>
        <rect x="5" y="2.5" width="14" height="19" rx="1.5" strokeWidth="1.5" className="fill-gb-accent-amber stroke-gb-board-dark" />
        <text x="12" y="14.5" textAnchor="middle" fontSize="5" fontWeight="800" fontFamily="inherit" className="fill-gb-board-dark">
          DON
        </text>
      </svg>
    ),
  },
];

/** True for MATCH_STAT_FLASH_MS after `value` changes (never on mount). */
function useFlashOnChange(value: number): boolean {
  const [previous, setPrevious] = useState(value);
  const [flashCount, setFlashCount] = useState(0);
  const [flashing, setFlashing] = useState(false);
  // Adjust state while rendering (React's pattern for reacting to a prop
  // change) so the gold lands in the same frame as the new number.
  if (previous !== value) {
    setPrevious(value);
    setFlashing(true);
    setFlashCount((count) => count + 1);
  }
  useEffect(() => {
    if (flashCount === 0) return;
    const timer = window.setTimeout(
      () => setFlashing(false),
      motionTime(MATCH_STAT_FLASH_MS),
    );
    return () => window.clearTimeout(timer);
  }, [flashCount]);
  return flashing;
}

function StatRow({
  label,
  icon,
  value,
  low,
}: {
  label: string;
  icon: ReactNode;
  value: number;
  low: boolean;
}) {
  const flashing = useFlashOnChange(value);
  return (
    <li
      title={label}
      data-flashing={flashing || undefined}
      data-low={low || undefined}
      className="border-gb-border bg-gb-hud-row text-gb-text-subtle grid h-10 min-h-6 shrink grid-cols-[28px_44px] items-center gap-3 overflow-hidden rounded-md border px-3"
    >
      {icon}
      <span
        className={cn(
          "text-right text-xl leading-none font-bold tabular-nums transition-colors duration-200",
          flashing
            ? "text-gb-stat-flash"
            : low
              ? "text-gb-stat-low"
              : "text-gb-text-bright",
        )}
      >
        <span className="sr-only">{label}: </span>
        {value}
      </span>
    </li>
  );
}

export function MatchStats({
  player,
  side,
  owner,
  spectatorSeat = null,
}: {
  player: PlayerState;
  /** "top" = top-right corner (opponent), "bottom" = bottom-right (you). */
  side: "top" | "bottom";
  owner: "me" | "opp";
  /** Engine seat of this player when the viewer is a spectator: names the
   *  column by seat instead of "Your" or "Opponent's". */
  spectatorSeat?: 0 | 1 | null;
}) {
  const values = matchStatValues(player);
  return (
    <ul
      aria-label={
        spectatorSeat !== null
          ? `Player ${spectatorSeat + 1} match stats`
          : owner === "me"
            ? "Your match stats"
            : "Opponent's match stats"
      }
      data-match-stats={side}
      className={cn(
        "pointer-events-auto absolute right-6 z-20 flex flex-col items-end gap-2",
        side === "bottom" && "bottom-6",
      )}
      style={side === "top" ? TOP_COLUMN_STYLE : BOTTOM_COLUMN_STYLE}
    >
      {ROWS.map((row) => (
        <StatRow
          key={row.key}
          label={row.label}
          icon={row.icon}
          value={values[row.key]}
          low={row.key === "life" && values.life <= 1}
        />
      ))}
    </ul>
  );
}
