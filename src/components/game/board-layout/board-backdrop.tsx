import type { CSSProperties } from "react";
import type { ThemeBackground } from "@/lib/board-theme/config";
import { toneFilter } from "@/lib/board-theme/config";
import { boardTexture, textureUrl } from "@/lib/board-theme/textures";

/**
 * The table behind the board: the theme's texture with its adjustments, under
 * a colour wash. With no texture (or one that no longer exists) the board's
 * own dark fill shows. The look lives in globals.css (`.gb-backdrop-*`).
 */
export function BoardBackdrop({ background }: { background: ThemeBackground }) {
  const texture = background.textureId
    ? boardTexture(background.textureId)
    : undefined;
  if (!texture) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="board-backdrop"
      data-texture={texture.id}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={
        {
          "--bt-texture": `url("${textureUrl(texture.id)}")`,
          "--bt-tile": `${(texture.tile * background.tileSize) / 100}px`,
          "--bt-filter": toneFilter(background),
          "--bt-wash": background.wash / 100,
          "--bt-wash-color": background.washColor,
        } as CSSProperties
      }
    >
      <div className="gb-backdrop-texture absolute inset-0" />
      <div className="gb-backdrop-wash absolute inset-0" />
    </div>
  );
}
