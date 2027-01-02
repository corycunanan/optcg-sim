import type { CSSProperties } from "react";
import { toneFilter, type ThemeMat } from "@/lib/board-theme/config";

/**
 * The felt playmat under the card area (the field's zoomed box). It reaches
 * past the field by the playmat padding on every side and paints first, so
 * every zone and card sits on it. The felt is multiplied over a preset colour
 * (with or without the sea chart) or over the player's image. The look lives
 * in globals.css (`.gb-playmat`); `data-playmat` picks the colour preset.
 */
export function Playmat({
  mat,
  imageUrl,
}: {
  mat: ThemeMat;
  /** The image for `mat.imageId`, when the mat is in image mode. */
  imageUrl?: string | null;
}) {
  const image = mat.mode === "image" ? imageUrl : null;
  const zoom = mat.zoom / 100;

  return (
    <div
      aria-hidden="true"
      data-testid="playmat"
      data-playmat={mat.color}
      className="gb-playmat pointer-events-none absolute overflow-hidden"
    >
      {image && (
        <div
          className="absolute inset-0"
          style={
            {
              "--bt-filter": toneFilter(mat),
              "--bt-position": `${mat.x}% ${mat.y}%`,
              "--bt-wash": mat.wash / 100,
              "--bt-wash-color": mat.washColor,
            } as CSSProperties
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            alt=""
            draggable={false}
            className="gb-playmat-image absolute max-w-none object-cover"
            style={{
              width: `${zoom * 100}%`,
              height: `${zoom * 100}%`,
              left: `${-(zoom - 1) * mat.x}%`,
              top: `${-(zoom - 1) * mat.y}%`,
            }}
          />
          <div className="gb-backdrop-wash absolute inset-0" />
        </div>
      )}
      {!image && mat.seaChart && (
        <div className="gb-playmat-chart absolute inset-0" />
      )}
      <div className="gb-playmat-felt absolute inset-0" />
    </div>
  );
}
