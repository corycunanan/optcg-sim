"use client";

import React from "react";
import { cn } from "@/lib/utils";

/** Backs a player gets until they choose their own. */
export const DEFAULT_SLEEVE_IMG = "/images/card-backs/card.jpg";
export const DEFAULT_LEADER_BACK_IMG = "/images/card-backs/leader.jpg";
export const DEFAULT_DON_BACK_IMG = "/images/card-backs/don.jpg";

/**
 * Back face of the card — sleeve artwork. Pre-rotated 180° so it sits on the
 * opposite side of the 3D flip; `backface-visibility: hidden` keeps it
 * invisible until the flip completes.
 */
export function CardBack({
  sleeveUrl,
  label,
  donBack = false,
  className,
}: {
  sleeveUrl?: string | null;
  label?: string;
  /** The DON!! back (OPT-1057), so the DON!! deck never reads as a sleeved
   *  pile like the deck or Life. `sleeveUrl` is the player's chosen DON!!
   *  back from deck customization. */
  donBack?: boolean;
  className?: string;
}) {
  if (donBack) {
    return (
      <div
        className={cn(
          "absolute inset-0 overflow-hidden rounded-card border border-gb-accent-amber/40",
          "[backface-visibility:hidden] [transform:rotateY(180deg)]",
          "bg-gb-board-dark",
          className,
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={sleeveUrl || DEFAULT_DON_BACK_IMG}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />
      </div>
    );
  }
  return (
    <div
      className={cn(
        "absolute inset-0 overflow-hidden rounded-card border border-gb-border-strong",
        "[backface-visibility:hidden] [transform:rotateY(180deg)]",
        "bg-gb-board-dark",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={sleeveUrl || DEFAULT_SLEEVE_IMG}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        draggable={false}
      />
      {label && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-base text-gb-text-dim/40 select-none uppercase tracking-wider">
          {label}
        </span>
      )}
    </div>
  );
}
