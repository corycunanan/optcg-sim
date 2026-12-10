import type { CardData, CardDb, CardInstance } from "@shared/game-types";

/**
 * `<Card>` primitive — unified public surface for all game card rendering.
 *
 * Zones/consumers compose this primitive; dnd-kit + zone registration stay in
 * consumer wrappers (field-card, hand-layer, etc.) so the primitive doesn't
 * couple to any particular drag/drop contract.
 */

export type CardVariant =
  | "field"  // board character / leader slot
  | "hand"   // card in a hand row
  | "modal"  // modal/dialog card (target picker, trash preview, arrange)
  | "life"   // life zone (face-down or revealed)
  | "trash"  // trash preview
  | "don";   // DON!! token in the cost area (custom art, no card data)

/**
 * Interaction + lifecycle state. Drives motion preset + visual treatment.
 *
 * `rest` = game-RESTED (rotated 90°, dimmed).
 * `active` = game-ACTIVE / default idle (upright, bright).
 * Remaining states layer on top for selection + drag/drop feedback.
 */
export type CardState =
  | "rest"
  | "active"
  | "selected"
  | "invalid"
  | "dragging"
  | "in-flight"
  | "attacking"
  | "blocking"
  | "kod";

export type CardSize = "field" | "hand" | "modal" | "preview" | "don" | "donDeck";

export type CardActionBadgeState = "available" | "unavailable" | "used";

export type HighlightRingColor =
  | "selected"
  | "invalid"
  | "eligible"
  | "attacker"
  | "defender"
  // OPT-896: the battle target is also the chosen Blocker or effect target.
  | "defender-selected"
  // A Blocker that took the attack: orange instead of the battle red
  // (Cory, 2026-12-08), alone or with the selected ring.
  | "blocker"
  | "blocker-selected"
  | "counter"
  | "winner"
  | "negated"
  | "redirected"
  | "usable-effect";

export interface CardOverlays {
  /** +N DON badge (attached DON counter) — rendered along the bottom edge. */
  donCount?: number;
  /** Paint the +N DON badge for `donCount`. Board field cards show their
   *  given DON!! as cards instead (Prompt Spec §8) and pass false; the count
   *  still reaches the card tooltip. Defaults to true. */
  donBadge?: boolean;
  /** Count badge (trash count, life count, deck size) — top-right corner. */
  countBadge?: number;
  /** Activate: Main affordance — amber at top-right, dimmed when unavailable. */
  effectAction?: CardActionBadgeState;
  /** Highlight ring color — selection / valid / invalid target feedback. */
  highlightRing?: HighlightRingColor;
  /** Restarts transient ring motion when the same semantic color fires again. */
  highlightRingNonce?: string | number;
  /** Transient POWER_MODIFIED delta or absolute replacement above the card. */
  powerMod?: {
    kind: "delta" | "absolute";
    value: number;
    nonce?: number;
  };
  /** Standing ▲/▼ power on a board card (§7.4). `edge` is the card's
   *  visible edge it straddles: top for your cards, bottom for the
   *  opponent's, so both face the middle of the board. */
  powerTag?: {
    mark: "up" | "down";
    text: string;
    edge: "top" | "bottom";
  };
  /** Optional label rendered on empty/face-down placeholders. */
  label?: string;
}

export interface CardInteraction {
  /** Makes the card respond to onClick + gives it a pointer cursor. */
  clickable?: boolean;
  /** Suppress the hover tooltip (e.g. during drag). */
  tooltipDisabled?: boolean;
  /** Advisory legality explanation shown above the card details. */
  tooltipNotice?: string;
}

export interface CardDataProp {
  card?: CardInstance | null;
  cardId?: string;
  cardDb: CardDb;
}

export interface CardProps {
  /**
   * Card data source. Optional so DON tokens (variant="don") can render
   * through `artUrl` without a cardDb lookup.
   */
  data?: CardDataProp;
  variant: CardVariant;
  state?: CardState;
  size?: CardSize;
  /** Flip to the back face (animated via 3D rotateY). */
  faceDown?: boolean;
  /**
   * Mount on one side and turn to `faceDown` later (OPT-1054). Flight ghosts
   * use it to flip a card where it stands before it travels. Without it the
   * card mounts on `faceDown` and flips only when the prop changes.
   */
  flipFrom?: CardFlipFrom;
  /** Back image. On a DON!! back it is the player's chosen DON!! back;
   *  null there keeps the default DON!! mark. */
  sleeveUrl?: string | null;
  /** Show the DON!! back instead of the sleeve (OPT-1057). DON!! tokens
   *  (`variant: "don"`) always do; the DON!! deck pile sets it. */
  donBack?: boolean;
  /**
   * Direct image URL override for the front face — used by DON tokens
   * whose art isn't sourced from the card database. When set, suppresses
   * the tooltip (no card data to show).
   */
  artUrl?: string;
  interaction?: CardInteraction;
  overlays?: CardOverlays;
  /** Empty-slot placeholder (e.g. empty life zone) — takes precedence over data. */
  empty?: boolean;
  emptyLabel?: string;
  /**
   * Optional delay (seconds) merged into the state transition, for staggered
   * board updates (e.g. refresh-wave ripple across a character row).
   */
  motionDelay?: number;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  /** Accessible action name for clickable card/pile surfaces. */
  ariaLabel?: string;
}

export type ResolvedCardData = {
  cardId: string | undefined;
  data: CardData | null;
};

/** Starting side and timing for a delayed flip (see `CardProps.flipFrom`). */
export interface CardFlipFrom {
  /** Side the card shows when it mounts. */
  faceDown: boolean;
  /** Seconds after mount before the card turns to `CardProps.faceDown`. */
  delay?: number;
  /** Swap sides instantly instead of playing the flip (a card dealt from
   *  under a flipping pile top). */
  instant?: boolean;
}
