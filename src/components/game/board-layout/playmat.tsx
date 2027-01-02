import type { PlaymatColor } from "@/lib/game/playmat";

/**
 * The felt playmat under the card area (the field's zoomed box). It reaches
 * past the field by the playmat padding on every side and paints first, so
 * every zone and card sits on it. The look lives in globals.css
 * (`.gb-playmat`); `data-playmat` picks the colour preset.
 */
export function Playmat({ color }: { color: PlaymatColor }) {
  return (
    <div
      aria-hidden="true"
      data-testid="playmat"
      data-playmat={color}
      className="gb-playmat pointer-events-none absolute"
    />
  );
}
