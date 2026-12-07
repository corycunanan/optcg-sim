"use client";

import React, { useCallback, useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  TooltipContent,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from "@/components/ui";
import { usePressAndHold } from "@/hooks/use-press-and-hold";
import {
  markedPower,
  powerMark,
  spokenPower,
  type BattleLineFighter,
  type BattleLineModel,
} from "@/lib/game/battle-line";
import { cn } from "@/lib/utils";

/**
 * The battle line in the modal's text column (Prompt Spec §7.4, OPT-1102):
 * attacker name and power, an arrow, target name and power, then the
 * defender's outcome badge. A changed power shows only its new value with a
 * green ▲ or a red ▼. Each fighter's name and power open the Power modifiers
 * tooltip on hover, focus and press-and-hold. Every value is the worker's
 * (OPT-1077).
 */
export function BattleLine({ model }: { model: BattleLineModel }) {
  const { attacker, target, outcome } = model;
  return (
    <TooltipProvider>
      <p
        className="text-gb-text flex flex-wrap items-center gap-2 text-lg leading-tight"
        data-testid="battle-line"
      >
        <FighterTrigger fighter={attacker} role="Attacker" />
        <ArrowRight aria-hidden="true" className="text-gb-text-dim size-4 shrink-0" />
        <FighterTrigger fighter={target} role="Target" />
        {outcome && (
          <span
            data-testid="battle-outcome"
            data-tone={outcome.tone}
            className={cn(
              "rounded border-2 px-2 text-base font-semibold whitespace-nowrap",
              outcome.tone === "harm"
                ? "border-gb-accent-red text-gb-text-bright"
                : "border-gb-accent-green text-gb-text-bright",
            )}
          >
            {outcome.text}
          </span>
        )}
      </p>
    </TooltipProvider>
  );
}

function FighterTrigger({
  fighter,
  role,
}: {
  fighter: BattleLineFighter;
  role: "Attacker" | "Target";
}) {
  const [open, setOpen] = useState(false);
  const openFromHold = useCallback(() => setOpen(true), []);
  const hold = usePressAndHold(openFromHold);
  const mark = powerMark(fighter.basePower, fighter.power);
  const powerText = (
    <>
      <span className="truncate">{fighter.name}</span>
      <span
        className={cn(
          "font-bold tabular-nums whitespace-nowrap",
          mark === "up"
            ? "text-gb-accent-green"
            : mark === "down"
              ? "text-gb-accent-red"
              : "text-gb-text-bright",
        )}
      >
        {markedPower(fighter.basePower, fighter.power)}
      </span>
    </>
  );
  // Without the worker's preview the changes are unknown: no tooltip.
  if (fighter.changes === null) {
    return (
      <span
        data-testid={`battle-line-${role.toLowerCase()}`}
        aria-label={`${role}: ${fighter.name}, ${spokenPower(fighter.basePower, fighter.power)}`}
        className="flex min-w-0 items-center gap-2"
      >
        {powerText}
      </span>
    );
  }
  return (
    <TooltipRoot delayDuration={150} open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild {...hold}>
        <button
          type="button"
          data-testid={`battle-line-${role.toLowerCase()}`}
          aria-label={`${role}: ${fighter.name}, ${spokenPower(fighter.basePower, fighter.power)}. Power modifiers`}
          className={cn(
            "flex min-w-0 items-center gap-2 rounded-md outline-none",
            "focus-visible:ring-4 focus-visible:ring-gb-accent-amber",
          )}
        >
          <span className="flex min-w-0 items-center gap-2 underline decoration-dotted underline-offset-4">
            {powerText}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="start"
        sideOffset={8}
        className="bg-gb-surface-info gb-edge-info text-gb-text z-[250] w-[280px] max-w-none rounded-none p-3 shadow-none"
      >
        <PowerModifiers fighter={fighter} />
      </TooltipContent>
    </TooltipRoot>
  );
}

function PowerModifiers({ fighter }: { fighter: BattleLineFighter }) {
  const changes = fighter.changes ?? [];
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="power-modifiers">
      <p className="text-gb-text-bright font-semibold">
        Power modifiers: {fighter.name}
      </p>
      {changes.length === 0 ? (
        <p className="text-gb-text-dim">No changes</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {changes.map((row, index) => (
            <li key={`${row.source}:${index}`} className="tabular-nums">
              {row.source}: {row.value}
            </li>
          ))}
        </ul>
      )}
      {fighter.total ? (
        <p className="text-gb-text-bright font-semibold tabular-nums">{fighter.total}</p>
      ) : null}
    </div>
  );
}
