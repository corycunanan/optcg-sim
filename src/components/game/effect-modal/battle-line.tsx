"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import { formatBattlePower } from "@/lib/game/battle-step";

export interface BattleLineSide {
  name: string;
  power: number;
}

/**
 * The battle line in the modal's text column (Prompt Spec §7.4): attacker
 * name and power, an arrow, target name and power. The outcome badge, the
 * ▲/▼ power marks and the Power modifiers tooltip arrive with OPT-1102.
 */
export function BattleLine({
  attacker,
  target,
}: {
  attacker: BattleLineSide;
  target: BattleLineSide;
}) {
  return (
    <p
      className="text-gb-text flex items-center gap-2 text-lg leading-tight"
      aria-label={`${attacker.name}, ${formatBattlePower(attacker.power)} power, attacks ${target.name}, ${formatBattlePower(target.power)} power`}
    >
      <span className="truncate">{attacker.name}</span>
      <span className="text-gb-text-bright font-bold tabular-nums">
        {formatBattlePower(attacker.power)}
      </span>
      <ArrowRight aria-hidden="true" className="text-gb-text-dim size-4 shrink-0" />
      <span className="truncate">{target.name}</span>
      <span className="text-gb-text-bright font-bold tabular-nums">
        {formatBattlePower(target.power)}
      </span>
    </p>
  );
}
