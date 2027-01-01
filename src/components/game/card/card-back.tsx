"use client";

import React from "react";
import { cn } from "@/lib/utils";

export const DEFAULT_SLEEVE_IMG = "/images/card-sleeves/ulti.jpg";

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
  /** The DON!! back (OPT-1057): a plain dark face with an amber DON!! mark,
   *  so the DON!! deck never reads as a sleeved pile like the deck or Life.
   *  With `sleeveUrl` set it shows that image instead: the player's chosen
   *  DON!! back from deck customization. */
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
        {sleeveUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sleeveUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-display text-base text-gb-accent-amber/80 select-none">
            DON!!
          </span>
        )}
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
