"use client";

import React from "react";
import { cn } from "@/lib/utils";

/**
 * Changed power on a board card (Prompt Spec §5 "Power", §7.4; OPT-1120):
 * the new value with a green ▲ or a red ▼ on a dark tag, at the inside-board
 * floor (16px). Placement is owned by `Card.tsx`; this only paints the tag.
 * The field card's accessible name carries the spoken form, so the tag
 * itself is hidden from screen readers.
 */
export function CardPowerTag({
  mark,
  text,
}: {
  mark: "up" | "down";
  text: string;
}) {
  return (
    <span
      data-power-tag={mark}
      className={cn(
        "block whitespace-nowrap rounded bg-gb-board-dark px-2 text-base font-bold tabular-nums",
        mark === "up" ? "text-gb-accent-green" : "text-gb-accent-red",
      )}
    >
      {text}
    </span>
  );
}
