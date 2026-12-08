"use client";

import React from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";
import {
  donBadgeExit,
  donBadgePop,
  floatingPowerMod,
  powerModifiedFlash,
} from "@/lib/motion";
import { cn } from "@/lib/utils";
import { CardTooltip } from "../use-card-tooltip";
import { CardBack } from "./card-back";
import { CardFaces } from "./card-faces";
import { CardFront } from "./card-front";
import { CardActionBadge } from "./overlays/card-action-badge";
import { CardCountBadge } from "./overlays/card-count-badge";
import { CardDonBadge } from "./overlays/card-don-badge";
import { CardHighlightRing } from "./overlays/card-highlight-ring";
import { CardPowerTag } from "./overlays/card-power-tag";
import { PerspectiveContainer } from "./perspective-container";
import { resolveSize } from "./sizes";
import { stateToMotionConfig } from "./state-presets";
import type { CardProps } from "./types";

/** Max pointer-tilt deflection in degrees (OPT-275). Cut from 12° to 4° on
 *  2026-11-24: a slight lean toward the cursor, not a swing. Composes with
 *  the outer state rotation. */
const TILT_MAX_DEG = 4;

/** Spring for the pointer-driven tilt motion values. Gentle enough that a
 *  fast flick reads as a smooth lean, stiff enough that leaving the card
 *  snaps back promptly. */
const TILT_SPRING = { stiffness: 220, damping: 22, mass: 0.6 } as const;

/**
 * `<Card>` — unified primitive for every game card rendering surface.
 *
 * - 3D DOM structure (perspective + preserve-3d + front/back faces) is baked
 *   in from day one. Both faces always mounted — `faceDown` is a state, not
 *   a separate render path. This is the foundation that lets OPT-276 add the
 *   flip animation without a retrofit.
 * - State → motion-preset mapping lives in `state-presets.ts`; consumers
 *   pass a semantic `state` and the primitive picks the right springs.
 * - dnd-kit, zone registration, and external flight positioning stay in
 *   consumer wrappers — the primitive is a rendering + motion concern only.
 */
export const Card = React.memo(function Card({
  data,
  variant,
  state = "active",
  size,
  faceDown,
  flipFrom,
  sleeveUrl,
  donBack,
  artUrl,
  interaction,
  overlays,
  empty,
  emptyLabel,
  motionDelay,
  className,
  style,
  onClick,
  ariaLabel,
}: CardProps) {
  const reducedMotion = useReducedMotion();
  const { width, height } = resolveSize(variant, size);

  // All hooks must run in a stable order on every render — keep them above
  // the `empty` short-circuit. Computations that depend on props the empty
  // path doesn't use are cheap and harmless to run anyway.
  const motionConfig = stateToMotionConfig(
    state,
    variant,
    reducedMotion ?? false,
    motionDelay,
  );

  // Pointer-driven 3D tilt (OPT-275). Raw motion values track the pointer
  // directly; a spring smooths them into the inline `rotateX/rotateY`. The
  // spring also owns the ease-back-to-zero when the pointer leaves — no
  // imperative animation needed.
  //
  // Tilt composes with the outer state rotation via perspective-preserve-3d,
  // so a rested card (rotateZ 90°) still leans toward the cursor correctly.
  const tiltXRaw = useMotionValue(0);
  const tiltYRaw = useMotionValue(0);
  const tiltX = useSpring(tiltXRaw, TILT_SPRING);
  const tiltY = useSpring(tiltYRaw, TILT_SPRING);
  const tiltEnabled = !reducedMotion && motionConfig.whileHover !== undefined;
  const interactionRef = React.useRef<HTMLDivElement>(null);
  const clickable = !!onClick || !!interaction?.clickable;

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!onClick || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      onClick();
    },
    [onClick],
  );

  const handlePointerMove = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!tiltEnabled || !interactionRef.current) return;
      const rect = interactionRef.current.getBoundingClientRect();
      const dx = (e.clientX - rect.left) / rect.width - 0.5; // -0.5..0.5
      const dy = (e.clientY - rect.top) / rect.height - 0.5;
      // dy<0 (pointer above center) → rotateX<0 → top of card leans toward
      // the viewer. dx>0 (pointer right) → rotateY<0 → right edge toward
      // viewer. In CSS left-handed 3D space, negative angles on these axes
      // produce the "follow-pointer" Balatro tilt.
      tiltXRaw.set(dy * 2 * TILT_MAX_DEG);
      tiltYRaw.set(-dx * 2 * TILT_MAX_DEG);
    },
    [tiltEnabled, tiltXRaw, tiltYRaw],
  );

  const handlePointerLeave = React.useCallback(() => {
    tiltXRaw.set(0);
    tiltYRaw.set(0);
  }, [tiltXRaw, tiltYRaw]);

  // Empty placeholder short-circuits the 3D stack — nothing to flip, no
  // motion needed.
  if (empty) {
    return (
      <div
        onClick={onClick}
        onKeyDown={handleKeyDown}
        role={clickable ? "button" : undefined}
        tabIndex={clickable ? 0 : undefined}
        aria-label={clickable ? ariaLabel ?? emptyLabel ?? overlays?.label : undefined}
        className={cn(
          "flex items-center justify-center rounded-card border border-dashed",
          "border-gb-border-strong/30 bg-gb-board/50",
          clickable &&
            "cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gb-signal-eligible",
          className,
        )}
        style={{ width, height, ...style }}
      >
        {(emptyLabel ?? overlays?.label) && (
          <span className="select-none text-base uppercase tracking-wider leading-tight text-center text-gb-text-dim/50">
            {emptyLabel ?? overlays?.label}
          </span>
        )}
      </div>
    );
  }

  const resolvedCardId = data?.card?.cardId ?? data?.cardId;
  const cardData =
    resolvedCardId && data?.cardDb ? data.cardDb[resolvedCardId] ?? null : null;

  // Counter-rotation keeps the count badge label horizontal even when the
  // card itself is rotated (e.g. state=`rest` → 90°). The count badge lives
  // inside the rotating layer so it pins to a card-local corner; its
  // *content* rotates the opposite way so text stays upright.
  const cardRotate =
    typeof motionConfig.animate.rotate === "number"
      ? motionConfig.animate.rotate
      : 0;
  const counterRotate = -cardRotate;
  const powerMod = overlays?.powerMod;
  const powerModTone =
    powerMod?.kind === "absolute"
      ? "absolute"
      : (powerMod?.value ?? 0) >= 0
        ? "positive"
        : "negative";

  // Every layer from here down carries `rounded-card` — the card silhouette
  // (docs/design/SHAPE-LANGUAGE.md §The card radius), adopted board-side by
  // OPT-720. The radius is `4%` of the box's width against `4% * 600/838` of
  // its height, which is a true quarter-circle only on the printed card's
  // 600/838. No `resolveSize` token is literally that — four are 5:7 and
  // `hand` is 42:59 — so the corner is card-shaped to a tolerance rather than
  // exact: the two radius axes land 0.005–0.020px apart, well inside a
  // rendered pixel. `card-silhouette.test.tsx` pins that delta.
  //
  // The board's uniform scale carries the ratio with the card rather than
  // against it, so it holds at every rendered size. The fixed 4px this
  // replaced was already being scaled to ~2.4px at the floor viewport without
  // staying proportional at any other one.
  //
  // The layers must move together. The wrapper takes a focus ring, the faces
  // clip art, the power flash tints, and `CardHighlightRing` draws over the
  // same box — `box-shadow` and `overflow` both follow `border-radius`, so a
  // single layer left at chrome radius traces a visibly different corner over
  // the one beneath it. The two transform layers (state rotation and
  // interaction) paint nothing today and carry the radius so that anything
  // added to them inherits the silhouette instead of re-deciding it.
  const cardElement = (
    <PerspectiveContainer
      width={width}
      height={height}
      style={style}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={clickable ? ariaLabel ?? cardData?.name ?? overlays?.label : undefined}
      className={cn(
        clickable &&
          "cursor-pointer rounded-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gb-signal-eligible",
        className,
      )}
    >
      {/* Outer layer owns state rotation (rest = 90°) / opacity / filter.
          Nesting the interaction layer inside means hover/tap transforms
          *compose* with state rotation instead of overwriting it — so a
          rested card scales around 90°, not 0°. */}
      <motion.div
        className="absolute inset-0 rounded-card"
        animate={motionConfig.animate}
        transition={motionConfig.transition}
      >
        {/* Interaction layer: the hover scale/lift tweens in via
            whileHover; all interaction transforms tween *out* via this
            default transition so hover-off/tap-off don't inherit the
            state-change spring and bounce back. Pointer-driven tilt values
            ride on `style` (motion values) so they compose cleanly with
            `whileHover` / `whileTap` on independent transform axes. */}
        <motion.div
          ref={interactionRef}
          className={cn(
            "absolute inset-0 rounded-card will-change-transform",
            interaction?.clickable && "cursor-pointer",
          )}
          transition={{ duration: 0.15, ease: "easeOut" as const }}
          whileHover={motionConfig.whileHover}
          whileTap={motionConfig.whileTap}
          style={{ rotateX: tiltX, rotateY: tiltY }}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
        >
          <CardFaces faceDown={!!faceDown} flipFrom={flipFrom}>
            <CardFront
              data={cardData}
              fallbackLabel={overlays?.label}
              imageUrlOverride={artUrl}
            />
            <CardBack
              sleeveUrl={sleeveUrl}
              label={overlays?.label}
              donBack={donBack ?? variant === "don"}
            />
          </CardFaces>

          {/* Highlight ring follows the card outline, so it sits inside the
              rotating layer without any counter-rotation. */}
          {powerMod && !reducedMotion && (
            <motion.div
              key={`power-flash:${powerMod.nonce ?? powerMod.value}`}
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 z-10 rounded-card",
                powerModTone === "absolute"
                  ? "bg-gb-accent-blue/30"
                  : powerModTone === "positive"
                    ? "bg-gb-accent-green/30"
                    : "bg-gb-accent-red/30",
              )}
              initial={{ opacity: 0 }}
              animate={{ opacity: powerModifiedFlash.opacity }}
              transition={powerModifiedFlash.transition}
            />
          )}

          {overlays?.highlightRing && (
            <CardHighlightRing
              key={`${overlays.highlightRing}:${overlays.highlightRingNonce ?? 0}`}
              color={overlays.highlightRing}
            />
          )}

          {/* Count badge: rides with the card face, counter-rotated so its
              label stays horizontal regardless of card rotation. Stacked-zone
              cards (deck, trash) don't rest, so pinning to a card-local
              corner is fine here. It sits inside the bottom-right corner,
              4px from the edges, face up or down (BOARD-LAYOUT-SPEC §6). */}
          {overlays?.countBadge != null && (
            <motion.div
              className="absolute bottom-1 right-1 z-10"
              animate={{ rotate: counterRotate }}
              transition={motionConfig.transition}
            >
              <CardCountBadge count={overlays.countBadge} />
            </motion.div>
          )}
        </motion.div>
      </motion.div>

      {/* DON badge lives outside the rotating layer so it can track the
          card's *visible* bottom-right — not a card-local corner that
          spins with the card. For any state that rotates the card 90° CW
          (`rest`, `attacking`), the visible BR sits at container-local
          ((W+H)/2, (W+H)/2), so the right/bottom insets shift by (W-H)/2
          and (H-W)/2. Keyed off the rotation angle — not the state label —
          so new 90°-rotated states (e.g. `attacking` from OPT-273) inherit
          the offset without a switch update. */}
      <AnimatePresence initial={false}>
        {overlays?.donBadge !== false &&
          overlays?.donCount != null &&
          overlays.donCount > 0 && (
          <motion.div
            key="don-badge"
            className="absolute z-10"
            initial={false}
            animate={{
              right: cardRotate === 90 ? (width - height) / 2 + 4 : 4,
              bottom: cardRotate === 90 ? (height - width) / 2 + 4 : 4,
            }}
            exit={
              reducedMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : donBadgeExit
            }
            transition={motionConfig.transition}
          >
            <DonBadgePop count={overlays.donCount} reducedMotion={!!reducedMotion}>
              <CardDonBadge count={overlays.donCount} />
            </DonBadgePop>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Standing power tag (OPT-1120). Outside the rotating layer so the
          text stays upright; it straddles the card's *visible* top or bottom
          edge, which a 90° state moves in by (H-W)/2. The static centering
          transform sits on the inner element, off Motion's animated one. */}
      {overlays?.powerTag && !faceDown && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute left-1/2 z-20"
          initial={false}
          animate={
            overlays.powerTag.edge === "top"
              ? { top: cardRotate === 90 ? (height - width) / 2 : 0 }
              : { top: cardRotate === 90 ? (height + width) / 2 : height }
          }
          transition={motionConfig.transition}
        >
          <div className="-translate-x-1/2 -translate-y-1/2">
            <CardPowerTag
              mark={overlays.powerTag.mark}
              text={overlays.powerTag.text}
            />
          </div>
        </motion.div>
      )}

      {/* Keep the static centering transform off the animated child: Motion's
          y/scale transform would otherwise replace Tailwind's translate. */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-0 z-20 -translate-x-1/2 -translate-y-full"
      >
        <AnimatePresence initial={false}>
          {powerMod && !reducedMotion && (
            <motion.div
              key={`power-pill:${powerMod.nonce ?? powerMod.value}`}
              className={cn(
                "rounded-full px-2 py-1 text-base font-semibold",
                powerModTone === "absolute"
                  ? "bg-gb-accent-blue text-gb-text-bright"
                  : powerModTone === "positive"
                    ? "bg-gb-accent-green text-gb-board-dark"
                    : "bg-gb-accent-red text-gb-text-bright",
              )}
              initial={floatingPowerMod.initial}
              animate={floatingPowerMod.animate}
              exit={{ opacity: 0 }}
              transition={floatingPowerMod.transition}
            >
              {powerMod.kind === "absolute"
                ? `→ ${powerMod.value}`
                : `${powerMod.value > 0 ? "+" : ""}${powerMod.value}`}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {overlays?.effectAction && (
        <motion.div
          className="pointer-events-none absolute z-20"
          initial={false}
          animate={{
            right: cardRotate === 90 ? (width - height) / 2 + 4 : 4,
            top: cardRotate === 90 ? (height - width) / 2 + 4 : 4,
          }}
          transition={motionConfig.transition}
        >
          <CardActionBadge state={overlays.effectAction} />
        </motion.div>
      )}
    </PerspectiveContainer>
  );

  const tooltipEligible =
    !!cardData && !faceDown && !interaction?.tooltipDisabled;

  if (!tooltipEligible) return cardElement;

  return (
    <CardTooltip
      data={cardData}
      cardId={resolvedCardId}
      card={data?.card}
      attachedDonCount={overlays?.donCount}
      notice={interaction?.tooltipNotice}
    >
      {cardElement}
    </CardTooltip>
  );
});

/**
 * Swells the DON!! badge for 200ms whenever its count changes after mount
 * (OPT-1058), so each token sliding under (or out from under) the card
 * reads as one tick of the count. A badge that mounts with a count does
 * not pop.
 */
function DonBadgePop({
  count,
  reducedMotion,
  children,
}: {
  count: number;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  // Derived from the count prop: each change after mount bumps the pop.
  const [seen, setSeen] = React.useState({ count, pops: 0 });
  if (seen.count !== count) {
    setSeen({ count, pops: seen.pops + 1 });
  }
  if (seen.pops === 0 || reducedMotion) return <div>{children}</div>;
  return (
    <motion.div
      key={seen.pops}
      initial={{ scale: 1 }}
      animate={{ scale: donBadgePop.scale }}
      transition={donBadgePop.transition}
    >
      {children}
    </motion.div>
  );
}
