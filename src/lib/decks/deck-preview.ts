/**
 * How the deck page lays out its cards (docs/design/CARDS-AND-DECKS-SPEC.md
 * §9.3). Kept in a cookie rather than local storage, so the server already
 * draws the page the way this browser last left it.
 */
export const DECK_PREVIEW_COOKIE = "optcg-deck-preview";

export const DECK_LAYOUTS = [
  { value: "stacked", label: "Stacked" },
  { value: "grid", label: "Grid with counts" },
  { value: "every", label: "Every card" },
] as const;

export type DeckLayout = (typeof DECK_LAYOUTS)[number]["value"];

export interface DeckPreview {
  layout: DeckLayout;
  showDon: boolean;
}

/** Anything unreadable falls back to the defaults: Stacked, DON!! shown. */
export function parseDeckPreview(raw: string | undefined): DeckPreview {
  const [layout, don] = (raw ?? "").split(".");
  return {
    layout:
      DECK_LAYOUTS.find((option) => option.value === layout)?.value ??
      "stacked",
    showDon: don !== "no-don",
  };
}

export function serializeDeckPreview({ layout, showDon }: DeckPreview) {
  return `${layout}.${showDon ? "don" : "no-don"}`;
}
