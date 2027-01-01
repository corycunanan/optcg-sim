import React from "react";
import { cn } from "@/lib/utils";

const LAYER =
  "pointer-events-none absolute inset-x-0 transition-opacity duration-300 ease-out motion-reduce:transition-none";

/**
 * A faint glow around the half of the board whose turn it is: green on the
 * viewer's, yellow on the opponent's. It is the board's first child, so every
 * card and control paints over it. Both halves stay mounted to crossfade when
 * the turn passes.
 */
export const TurnVignette = React.memo(function TurnVignette({
  side,
}: {
  /** Whose half glows; null during setup and after the game. */
  side: "you" | "opponent" | null;
}) {
  return (
    <div aria-hidden="true" data-testid="turn-vignette" data-side={side ?? "none"}>
      <div
        className={cn(
          LAYER,
          "gb-turn-vignette-opponent top-12 bottom-1/2",
          side === "opponent" ? "opacity-100" : "opacity-0"
        )}
      />
      <div
        className={cn(
          LAYER,
          "gb-turn-vignette-you top-1/2 bottom-0",
          side === "you" ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
});
