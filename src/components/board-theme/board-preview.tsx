"use client";

/**
 * A board drawn with a theme, for the Themes page and the builder: the board's
 * own backdrop, playmat and drift, under a still render of a game in play.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { BoardBackdrop } from "@/components/game/board-layout/board-backdrop";
import { Playmat } from "@/components/game/board-layout/playmat";
import type { BoardThemeConfig } from "@/lib/board-theme/config";
import { matImageUrl } from "@/lib/board-theme/resolve";
import { cn } from "@/lib/utils";

const AmbientLayer = dynamic(
  () => import("@/components/game/board-layout/ambient-layer"),
  { ssr: false }
);

/** The still renders are 1592×914. */
const PREVIEW_W = 1592;
/** The board's zoom in the renders, which sizes the drifting particles. */
const PREVIEW_BOARD_SCALE = 1.083;

export function BoardPreview({
  config,
  side = "you",
  imageUrl,
  particles = false,
  className,
}: {
  config: BoardThemeConfig;
  side?: "you" | "opponent";
  /** A picture not saved yet; otherwise the theme's own. */
  imageUrl?: string | null;
  /** Drift too. Tiles leave it off. */
  particles?: boolean;
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => setScale(frame.clientWidth / PREVIEW_W);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const drift = config.particles;

  return (
    <div
      ref={frameRef}
      aria-hidden="true"
      data-testid="board-preview"
      className={cn(
        "bg-gb-board aspect-board-preview relative isolate w-full overflow-hidden",
        className
      )}
    >
      {scale > 0 && (
        <div
          className="bt-preview-canvas absolute top-0 left-0 origin-top-left"
          style={{ "--bt-preview-scale": scale } as CSSProperties}
        >
          <BoardBackdrop background={config.background} />
          <div className="bt-preview-field absolute">
            <Playmat
              mat={config.mat}
              imageUrl={imageUrl ?? matImageUrl(config)}
            />
          </div>
          {particles && drift.kind !== "none" && (
            <AmbientLayer
              theme={drift.kind}
              amount={drift.amount}
              heading={drift.direction}
              speed={drift.speed / 100}
              size={drift.size / 100}
              frontShare={drift.front / 100}
              boardScale={PREVIEW_BOARD_SCALE * scale}
            />
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/images/board/preview-${side === "you" ? "you" : "opp"}.webp`}
            alt=""
            draggable={false}
            className="pointer-events-none absolute inset-0 z-10 size-full"
          />
        </div>
      )}
    </div>
  );
}
