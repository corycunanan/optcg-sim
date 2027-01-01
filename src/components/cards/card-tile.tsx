"use client";

import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
} from "react";
import { motion, useReducedMotion, useTransform } from "motion/react";
import type { CardData } from "@shared/game-types";
import { CardBack } from "@/components/game/card/card-back";
import { CardFaces } from "@/components/game/card/card-faces";
import { CardTooltipFrame } from "@/components/game/use-card-tooltip";
import { NumberBadge } from "@/components/ui/badge";
import { usePointerTilt } from "@/hooks/use-pointer-tilt";
import { usePressAndHold } from "@/hooks/use-press-and-hold";
import { cn } from "@/lib/utils";

/** The tile lies flat this close to its top and bottom edge, where the
 *  controls are, so they hold still under the pointer. */
const FLAT_EDGE_PX = 48;
/** Viewing distance of the tilt. A flip gets the same one from its CSS class. */
const PERSPECTIVE_PX = 700;

/** How long after keyboard focus a scroll is still the one focus caused. */
const FOCUS_SCROLL_MS = 200;

/** What shows only while the tile is hovered, focused by keyboard, or has a
 *  menu open. */
const REVEALED =
  "opacity-0 transition-opacity duration-150 ease-out group-hover/tile:opacity-100 group-has-[:focus-visible]/tile:opacity-100 group-data-[menu-open]/tile:opacity-100";

/** Controls have nothing to hover on a touch screen, so there they stay. */
const CONTROL_REVEALED = cn(REVEALED, "[@media(hover:none)]:opacity-100");

/** A deeper shade behind the controls. White text on the card's own name plate
 *  can't be read over the hover shade alone. */
const CONTROL_STRIP = "from-overlay absolute inset-x-0 h-16 to-transparent";

export interface CardTileProps {
  name: string;
  cardId?: string;
  imageUrl: string;
  /** What the game's tooltip shows, from `toTooltipCard`. None: no tooltip. */
  tooltip?: CardData | null;
  /** Where the tooltip opens. Use "left" for the last two columns. */
  tooltipSide?: "left" | "right" | "top";
  /** Clicking the art. Without it the art only takes focus, for the tooltip. */
  onActivate?: () => void;
  /** Copies in the deck, shown at rest. `copiesStyle` "times" is the deck
   *  page's "×4": inset further, and hidden for a single copy. */
  copies?: number;
  copiesStyle?: "count" | "times";
  /** Control in the top left corner: a `CardTileControl`. */
  topControl?: ReactNode;
  /** Control along the bottom edge, given its full width. */
  bottomControl?: ReactNode;
  /** Keep the hovered look and hide the tooltip while a control's menu is open. */
  menuOpen?: boolean;
  /** Darkens a card that can't be used. The text joins its accessible name. */
  dimmedReason?: string;
  /** The card's back. Needed for a tile that flips. */
  back?: { imageUrl?: string | null; don?: boolean };
  faceDown?: boolean;
  className?: string;
}

/**
 * A card showing only its art, with controls on hover, focus and touch
 * (docs/design/CARDS-AND-DECKS-SPEC.md §6). It fills the width it is given.
 * Needs a `TooltipProvider` above it, one for the whole grid, so moving to a
 * neighbor opens its tooltip at once.
 */
export const CardTile = memo(function CardTile({
  tooltip = null,
  tooltipSide = "right",
  menuOpen = false,
  faceDown = false,
  ...props
}: CardTileProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const openedAt = useRef(0);
  const [wantsTooltip, setWantsTooltip] = useState(false);
  const hold = usePressAndHold(useCallback(() => setWantsTooltip(true), []));
  const open = wantsTooltip && !menuOpen && !faceDown;

  const onOpenChange = (next: boolean) => {
    // Closing a menu hands focus back to its control. After a mouse click that
    // must not bring up the tooltip of a card the pointer has left.
    const root = rootRef.current;
    const focused = document.activeElement;
    const keyboardFocused =
      root?.contains(focused) && focused?.matches(":focus-visible");
    if (next && !keyboardFocused && !root?.matches(":hover")) return;
    // Radix closes a tooltip on scroll. Tabbing to a tile below the screen
    // scrolls it into view, which must not close the tooltip that just opened.
    const justOpened = performance.now() - openedAt.current < FOCUS_SCROLL_MS;
    if (!next && keyboardFocused && justOpened) return;
    if (next) openedAt.current = performance.now();
    setWantsTooltip(next);
  };

  // Radix describes the element it is attached to, the whole tile. Keyboard
  // focus lands on the art inside, so describe that too.
  useEffect(() => {
    const root = rootRef.current;
    const art = root?.querySelector("[data-tile-art]");
    const contentId = open ? root?.getAttribute("aria-describedby") : null;
    if (!art || !contentId) return;
    art.setAttribute("aria-describedby", contentId);
    return () => art.removeAttribute("aria-describedby");
  }, [open]);

  if (!tooltip) {
    return <TileBody {...props} menuOpen={menuOpen} faceDown={faceDown} />;
  }

  return (
    <CardTooltipFrame
      data={tooltip}
      cardId={props.cardId}
      open={open}
      onOpenChange={onOpenChange}
      triggerProps={hold}
      side={tooltipSide}
      passThrough
    >
      <TileBody
        {...props}
        ref={rootRef}
        menuOpen={menuOpen}
        faceDown={faceDown}
      />
    </CardTooltipFrame>
  );
});

type TileBodyProps = Omit<CardTileProps, "tooltip" | "tooltipSide"> &
  Omit<ComponentProps<"div">, "children">;

/** The tile itself. Passes on the props its tooltip trigger adds. */
function TileBody({
  name,
  cardId,
  imageUrl,
  onActivate,
  copies = 0,
  copiesStyle = "count",
  topControl,
  bottomControl,
  menuOpen,
  dimmedReason,
  back,
  faceDown,
  className,
  onPointerMove,
  onPointerLeave,
  ref,
  ...rest
}: TileBodyProps) {
  const reducedMotion = useReducedMotion() ?? false;
  const tilt = usePointerTilt(!reducedMotion);
  // A tile at rest has no perspective at all: with hundreds in a grid, each one
  // that keeps it makes scrolling heavier.
  const perspective = useTransform(() =>
    !back && (tilt.rotateX.get() !== 0 || tilt.rotateY.get() !== 0)
      ? PERSPECTIVE_PX
      : 0
  );
  const hasControls = Boolean(topControl || bottomControl);

  const leanTowardPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    // The tile's own box never tilts, so it is the one to measure.
    const rect = event.currentTarget.getBoundingClientRect();
    const overControls =
      hasControls &&
      (event.clientY - rect.top < FLAT_EDGE_PX ||
        rect.bottom - event.clientY < FLAT_EDGE_PX);
    if (menuOpen || overControls) tilt.reset();
    else tilt.follow(event, event.currentTarget);
  };

  const label = [name, cardId, dimmedReason].filter(Boolean).join(", ");
  const front = (
    <div
      inert={faceDown}
      className={cn(
        "rounded-card absolute inset-0 shadow-sm",
        back && "[backface-visibility:hidden]"
      )}
    >
      <TileArt
        key={imageUrl}
        imageUrl={imageUrl}
        name={name}
        cardId={cardId}
        label={label}
        onActivate={onActivate}
      >
        {dimmedReason && (
          <span className="bg-overlay-light absolute inset-0" aria-hidden />
        )}
        {/* One fading layer for all the shading, to keep a long grid light. */}
        <span
          aria-hidden
          className={cn(
            "absolute inset-0",
            hasControls ? CONTROL_REVEALED : REVEALED
          )}
        >
          <span className="bg-card-hover-shade absolute inset-0 [@media(hover:none)]:hidden" />
          {topControl && (
            <span className={cn(CONTROL_STRIP, "top-0 bg-linear-to-b")} />
          )}
          {bottomControl && (
            <span className={cn(CONTROL_STRIP, "bottom-0 bg-linear-to-t")} />
          )}
        </span>
      </TileArt>
    </div>
  );

  return (
    <div
      {...rest}
      ref={ref}
      data-menu-open={menuOpen || undefined}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        leanTowardPointer(event);
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event);
        tilt.reset();
      }}
      className={cn(
        "group/tile aspect-card rounded-card relative w-full",
        back && "[perspective:700px]",
        className
      )}
    >
      <motion.div
        style={{
          rotateX: tilt.rotateX,
          rotateY: tilt.rotateY,
          transformPerspective: perspective,
        }}
        // A 3D context costs a layer per card, so only a tile that flips has one.
        className={cn(
          "rounded-card absolute inset-0",
          back && "[transform-style:preserve-3d]"
        )}
      >
        {back ? (
          <CardFaces faceDown={Boolean(faceDown)}>
            {front}
            <CardBack
              sleeveUrl={back.imageUrl}
              donBack={back.don}
              className="shadow-sm"
            />
          </CardFaces>
        ) : (
          front
        )}
        {!faceDown && (
          <>
            <TileCopies
              copies={copies}
              copiesStyle={copiesStyle}
              // The bottom control takes the badge's place while it shows.
              yields={Boolean(bottomControl)}
            />
            {topControl && (
              <div className={cn("absolute top-2 left-2", CONTROL_REVEALED)}>
                {topControl}
              </div>
            )}
            {bottomControl && (
              <div
                className={cn("absolute inset-x-2 bottom-2", CONTROL_REVEALED)}
              >
                {bottomControl}
              </div>
            )}
          </>
        )}
      </motion.div>
    </div>
  );
}

function TileCopies({
  copies,
  copiesStyle,
  yields,
}: {
  copies: number;
  copiesStyle: "count" | "times";
  yields: boolean;
}) {
  const times = copiesStyle === "times";
  if (times && copies === 1) return null;

  return (
    <NumberBadge
      value={copies}
      prefix={times ? "×" : undefined}
      label={copies === 1 ? "copy" : "copies"}
      className={cn(
        "pointer-events-none absolute",
        times ? "right-2 bottom-2" : "right-1 bottom-1",
        yields &&
          "transition-opacity duration-150 ease-out group-hover/tile:opacity-0 group-has-[:focus-visible]/tile:opacity-0 group-data-[menu-open]/tile:opacity-0 [@media(hover:none)]:hidden"
      )}
    />
  );
}

/** The art, as a button when it does something. */
function TileArt({
  imageUrl,
  name,
  cardId,
  label,
  onActivate,
  children,
}: {
  imageUrl: string;
  name: string;
  cardId?: string;
  label: string;
  onActivate?: () => void;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">(
    "loading"
  );
  // An image that finished before React attached its handlers never fires
  // them, so read where it stands.
  const readStatus = useCallback((image: HTMLImageElement | null) => {
    if (!image?.complete) return;
    setStatus(image.naturalWidth > 0 ? "loaded" : "failed");
  }, []);

  const content = (
    <>
      {status === "failed" ? (
        <span
          aria-hidden
          className="text-content-secondary absolute inset-0 flex flex-col items-center justify-center gap-2 p-2 text-center text-sm"
        >
          <span className="text-content-primary font-semibold">{name}</span>
          {cardId}
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={readStatus}
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("failed")}
          className={cn(
            "size-full object-cover",
            status === "loading" && "opacity-0"
          )}
        />
      )}
      {children}
    </>
  );
  const shared = {
    "data-tile-art": "",
    "aria-label": label,
    className:
      "bg-card rounded-card focus-visible:outline-border-focus absolute inset-0 overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2",
  };

  return onActivate ? (
    <button
      type="button"
      {...shared}
      onClick={onActivate}
      className={cn(shared.className, "cursor-pointer")}
    >
      {content}
    </button>
  ) : (
    <div {...shared} role="img" tabIndex={0}>
      {content}
    </div>
  );
}

/**
 * A control on a tile: white on the darkened art, with the navbar's fill while
 * it is hovered or its menu is open. Works as a Radix trigger's `asChild`.
 */
export function CardTileControl({
  className,
  ...props
}: ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "text-content-inverse hover:bg-surface-nav focus-visible:bg-surface-nav focus-visible:outline-border-focus data-[state=open]:bg-surface-nav disabled:text-content-disabled relative flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:hover:bg-transparent [&_svg]:size-4 [&_svg]:shrink-0",
        // A 40px touch target without changing the look.
        "[@media(hover:none)]:after:absolute [@media(hover:none)]:after:-inset-1",
        className
      )}
    />
  );
}
