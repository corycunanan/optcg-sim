import type {
  ArrangeTopCardsPrompt,
  CardInstance,
  PromptOptions,
  SelectTargetPrompt,
} from "@shared/game-types";
import { pickCountText } from "./effect-modal";

/**
 * Picks from a hidden zone (docs/design/PROMPT-SPEC.md §6.2): deck, Life,
 * trash, or face-down cards from the opponent's hand. Their cards are laid
 * out in the board center, in the look-at-top-N fan for up to
 * `HIDDEN_PICK_FAN_MAX` cards, while the effect modal keeps the headline and
 * buttons. Pure functions, so the board and the tests read one model.
 */

/** Most cards the fan holds; more open in the scrolling grid (OPT-1097). */
export const HIDDEN_PICK_FAN_MAX = 7;

const NO_PLACE_IDS: ReadonlySet<string> = new Set();

export type HiddenZone = "deck" | "trash" | "life" | "opponent-hand";

export type HiddenZonePickKind =
  /** `SELECT_TARGET`: pick, then Confirm. */
  | "select"
  /** `ARRANGE_TOP_CARDS`: pick, then (when it matters) order the rest. */
  | "arrange";

/** A visible zone a two-zone pick also offers cards in (Prompt Spec §6.3). */
export type PlaceZone = "hand" | "field";

export interface HiddenZonePick {
  kind: HiddenZonePickKind;
  /** Hidden-zone candidates, in the order the fan lays them out. */
  cards: CardInstance[];
  /** Two-zone pick: candidates picked where they are, in the viewer's hand
   *  or on a field (Prompt Spec §6.3). Empty for a hidden-only pick. */
  placeIds: ReadonlySet<string>;
  /** The visible zones of `placeIds`, hand first. */
  placeZones: PlaceZone[];
  /** Hidden zones the cards come from, in `cards` order of first sight. */
  zones: HiddenZone[];
  layout: "fan" | "grid";
  /** The picking player cannot see the faces (rule 8-4-4-1). */
  blind: boolean;
  /** An arrange prompt whose rest keeps an order: it has an order step. */
  ordersRest: boolean;
}

/** The hidden zone a prompt card sits in, or null for a visible zone. */
export function hiddenZoneOf(
  card: Pick<CardInstance, "zone">,
  blind: boolean
): HiddenZone | null {
  switch (card.zone) {
    case "DECK":
      return "deck";
    case "TRASH":
      return "trash";
    case "LIFE":
      return "life";
    case "HAND":
      // Only a blind hand pick is hidden: it is the opponent's hand. The
      // viewer's own hand is picked in the hand (Prompt Spec §6.1).
      return blind ? "opponent-hand" : null;
    default:
      return null;
  }
}

function zonesOf(cards: readonly CardInstance[], blind: boolean): HiddenZone[] {
  const zones: HiddenZone[] = [];
  for (const card of cards) {
    const zone = hiddenZoneOf(card, blind);
    if (zone && !zones.includes(zone)) zones.push(zone);
  }
  return zones;
}

/**
 * Whether the prompt is a hidden-zone pick the board center answers, and
 * how. `visibleIds` are the cards a pick can offer in place (both fields
 * and the viewer's hand); a prompt whose cards all sit there is an on-board
 * pick instead. A prompt that mixes visible and hidden zones is a two-zone
 * pick (Prompt Spec §6.3): its hidden cards open here, its visible ones are
 * picked where they are, under one shared limit.
 */
export function classifyHiddenZonePick(
  prompt: PromptOptions | null | undefined,
  visibleIds: ReadonlySet<string>
): HiddenZonePick | null {
  if (!prompt) return null;
  if (prompt.promptType === "ARRANGE_TOP_CARDS") {
    if (prompt.cards.length === 0) return null;
    // Only a deck look or search: a Life reorder keeps its own route.
    if (prompt.cards.some((card) => card.zone !== "DECK")) return null;
    return {
      kind: "arrange",
      cards: prompt.cards,
      placeIds: NO_PLACE_IDS,
      placeZones: [],
      zones: ["deck"],
      layout: prompt.cards.length > HIDDEN_PICK_FAN_MAX ? "grid" : "fan",
      blind: false,
      ordersRest: prompt.restOrderMatters !== false,
    };
  }
  if (prompt.promptType !== "SELECT_TARGET") return null;
  if (prompt.cards.length === 0 || prompt.dualTargets) return null;
  const blind = !!prompt.blindSelection;
  const hidden: CardInstance[] = [];
  const placeIds = new Set<string>();
  const placeZones: PlaceZone[] = [];
  for (const card of prompt.cards) {
    if (visibleIds.has(card.instanceId)) {
      placeIds.add(card.instanceId);
      const place: PlaceZone = card.zone === "HAND" ? "hand" : "field";
      if (!placeZones.includes(place)) placeZones.push(place);
    } else if (hiddenZoneOf(card, blind)) {
      hidden.push(card);
    } else {
      // A card the board cannot show anywhere: leave it to the dialog.
      return null;
    }
  }
  // Every card in place is an on-board pick (§6.1), not this one.
  if (hidden.length === 0) return null;
  placeZones.sort((a, b) => (a === b ? 0 : a === "hand" ? -1 : 1));
  const zones = zonesOf(hidden, blind);
  return {
    kind: "select",
    cards: hidden,
    placeIds,
    placeZones,
    zones,
    // A blind pick always opens in the fan, in rows of at most 7
    // (OPT-1098); position says nothing about a face-down card. Two hidden
    // zones open one grid with a tab per zone (§6.3).
    layout:
      !blind && (hidden.length > HIDDEN_PICK_FAN_MAX || zones.length > 1)
        ? "grid"
        : "fan",
    blind,
    ordersRest: false,
  };
}

const PLACE_WORDS: Record<PlaceZone, string> = {
  hand: "hand",
  field: "field",
};

const ZONE_WORDS: Record<HiddenZone, string> = {
  deck: "deck",
  trash: "trash",
  life: "Life cards",
  "opponent-hand": "hand",
};

/**
 * Helper line of a hidden-zone pick (Prompt Spec §5): "Select up to 1 from
 * the top 5 of your deck", "Select 1 from your trash", "Select 2 from your
 * opponent's hand".
 */
export function hiddenPickHelperLine({
  zones,
  countMin,
  countMax,
  lookCount,
  owner = "self",
  placeZones = [],
}: {
  zones: readonly HiddenZone[];
  /** Two-zone pick: the visible zones named before the hidden ones. */
  placeZones?: readonly PlaceZone[];
  countMin: number;
  countMax: number;
  /** A look at the top N of the deck: names the N. */
  lookCount?: number;
  /** Whose zone it is. The opponent's hand is always the opponent's. */
  owner?: "self" | "opponent";
}): string {
  const count = pickCountText(countMin, countMax);
  if (
    placeZones.length === 0 &&
    zones.length === 1 &&
    zones[0] === "opponent-hand"
  ) {
    return `Select ${count} from your opponent's hand`;
  }
  const whose = owner === "opponent" ? "your opponent's" : "your";
  if (
    placeZones.length === 0 &&
    zones.length === 1 &&
    zones[0] === "deck" &&
    lookCount !== undefined
  ) {
    return `Select ${count} from the top ${lookCount} of ${whose} deck`;
  }
  const words = [
    ...placeZones.map((zone) => PLACE_WORDS[zone]),
    ...zones.map((zone) => ZONE_WORDS[zone]),
  ];
  const joined =
    words.length <= 1
      ? (words[0] ?? "cards")
      : `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;
  return `Select ${count} from ${whose} ${joined}`;
}

/** Helper line of the order step (Prompt Spec §6.2). */
export const ORDER_STEP_HELPER =
  "Drag to set the order. The left card ends up on top.";

/**
 * The label under a fan card (Prompt Spec §6.2). The worker does not send
 * the filter's own words yet ("Straw Hat Crew" / "Not Straw Hat Crew"), so
 * the label falls back to plain eligibility.
 */
export function eligibilityLabel(eligible: boolean): string {
  return eligible ? "Eligible" : "Not eligible";
}

/** A `buildTargetSelectionModel` reason for a unique-name clash (§6.3). */
export function isSameNameReason(reason: string | null | undefined): boolean {
  return !!reason && reason.startsWith("Already selected a card named");
}

/**
 * Whether a hidden-zone pick shows Skip (Prompt Spec §6.2): an "up to N"
 * pick does. A blind pick of an exact number is mandatory and shows
 * Confirm only (rule 8-4-4-1).
 */
export function hiddenPickCanSkip(
  prompt: Pick<SelectTargetPrompt, "countMin"> & { blindSelection?: boolean }
): boolean {
  return prompt.countMin === 0;
}

/** Where the rest of an arrange prompt may go, in button order. */
export function arrangeDestinations(
  prompt: Pick<ArrangeTopCardsPrompt, "restDestination" | "canSendToBottom">
): ("top" | "bottom")[] {
  if (prompt.restDestination?.toUpperCase() === "TOP_OR_BOTTOM") {
    return ["top", "bottom"];
  }
  return [prompt.canSendToBottom ? "bottom" : "top"];
}

/** The ids an arrange prompt lets the player keep. */
export function arrangePickable(
  prompt: Pick<ArrangeTopCardsPrompt, "validTargets" | "cards">
): ReadonlySet<string> {
  return new Set(
    prompt.validTargets ?? prompt.cards.map((card) => card.instanceId)
  );
}

/**
 * The next pick list after a click (Prompt Spec §6.3): toggles the card, and
 * when the list is already full, drops the earliest pick to make room.
 */
export function togglePick(
  picks: readonly string[],
  instanceId: string,
  limit: number
): string[] {
  if (picks.includes(instanceId)) {
    return picks.filter((id) => id !== instanceId);
  }
  if (limit <= 0) return [...picks];
  const next = [...picks, instanceId];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

/** Moves one id within an order list by `delta` places, clamped. */
export function moveInOrder(
  order: readonly string[],
  instanceId: string,
  toIndex: number
): string[] {
  const from = order.indexOf(instanceId);
  if (from === -1) return [...order];
  const to = Math.max(0, Math.min(order.length - 1, toIndex));
  if (to === from) return [...order];
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, instanceId);
  return next;
}

/**
 * The open look-at-top-N fan that already holds a pick's cards, if any
 * (OPT-1056): the pick then answers in place of that fan, and the fan's
 * slots keep the cards' flights. Returns the look and each card's slot.
 */
export function matchPickLook<
  L extends { id: string; instanceIds: readonly (string | null)[] },
>(
  looks: readonly L[],
  cards: readonly Pick<CardInstance, "instanceId">[]
): { look: L; slotOf: ReadonlyMap<string, number> } | null {
  if (cards.length === 0) return null;
  for (let i = looks.length - 1; i >= 0; i -= 1) {
    const look = looks[i];
    const slotOf = new Map<string, number>();
    for (const card of cards) {
      const index = look.instanceIds.indexOf(card.instanceId);
      if (index === -1) break;
      slotOf.set(card.instanceId, index);
    }
    if (slotOf.size === cards.length) return { look, slotOf };
  }
  return null;
}

/* ── The grid (OPT-1097) ──────────────────────────────────────────── */

/** Cards per row of the scrolling grid (Prompt Spec §6.2). */
export const HIDDEN_PICK_GRID_COLUMNS = 8;

/** Card types in filter-chip order. */
export const GRID_TYPE_ORDER = ["Leader", "Character", "Event", "Stage"] as const;

type CardFacts = { type?: string; cost?: number | null; name?: string };

function typeRank(type: string | undefined): number {
  const at = GRID_TYPE_ORDER.indexOf(type as (typeof GRID_TYPE_ORDER)[number]);
  return at === -1 ? GRID_TYPE_ORDER.length : at;
}

/**
 * Grid order (Prompt Spec §6.2, §6.3). A trash keeps its own order, newest
 * first. A deck is sorted by card type, then cost, then name: never in deck
 * order, which would reveal it.
 */
export function sortGridCards<C extends Pick<CardInstance, "instanceId" | "cardId">>(
  cards: readonly C[],
  zone: HiddenZone,
  factsOf: (cardId: string) => CardFacts | undefined
): C[] {
  if (zone !== "deck") return [...cards];
  return [...cards].sort((a, b) => {
    const fa = factsOf(a.cardId) ?? {};
    const fb = factsOf(b.cardId) ?? {};
    return (
      typeRank(fa.type) - typeRank(fb.type) ||
      (fa.cost ?? 0) - (fb.cost ?? 0) ||
      (fa.name ?? a.cardId).localeCompare(fb.name ?? b.cardId) ||
      a.cardId.localeCompare(b.cardId) ||
      a.instanceId.localeCompare(b.instanceId)
    );
  });
}

/**
 * While a grid is being picked from, cards that can be picked come first and
 * the dimmed ones go to the bottom (Cory, 2026-12-08). Each group keeps its
 * grid order. `dimmed` is read once, when the grid opens, so a card does not
 * jump if its state changes mid-pick.
 */
export function pickableFirst<T>(
  items: readonly T[],
  dimmed: (item: T) => boolean
): T[] {
  return [
    ...items.filter((item) => !dimmed(item)),
    ...items.filter((item) => dimmed(item)),
  ];
}

/** Filter chips of a grid: "All" first, then each type present, with counts. */
export function gridTypeChips(
  types: readonly (string | undefined)[]
): Array<{ type: string | null; label: string; count: number }> {
  const chips: Array<{ type: string | null; label: string; count: number }> = [
    { type: null, label: "All", count: types.length },
  ];
  const present = [...new Set(types.filter((t): t is string => !!t))].sort(
    (a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b)
  );
  for (const type of present) {
    chips.push({ type, label: type, count: types.filter((t) => t === type).length });
  }
  return chips;
}

/** Title of a grid: "Your trash", "Your opponent's trash", "Your deck". */
export function gridZoneTitle(zone: HiddenZone, owner: "self" | "opponent"): string {
  const whose = owner === "opponent" ? "Your opponent's" : "Your";
  return `${whose} ${ZONE_WORDS[zone]}`;
}

/** Tab label of a zone in a two-zone grid: "Deck", "Trash" (§6.3). */
export function gridZoneTabLabel(zone: HiddenZone): string {
  const word = ZONE_WORDS[zone];
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Registry key of a card shown in a pick fan or grid. A picked card's
 *  flight leaves from it after Confirm (the registry keeps the last box). */
export function pickCardZoneKey(instanceId: string): string {
  return `pick/${instanceId}`;
}

/** True for a key from `pickCardZoneKey`. */
export function isPickCardZoneKey(zoneKey: string | null | undefined): boolean {
  return !!zoneKey && zoneKey.startsWith("pick/");
}
