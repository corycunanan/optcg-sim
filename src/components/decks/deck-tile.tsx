import Link from "next/link";
import { Plus } from "lucide-react";
import { ColorBadge } from "@/components/cards/color-badge";
import { DeckBuilderLink } from "@/components/deck-builder/deck-builder-link";
import { DeckStatusBadge } from "@/components/decks/deck-status-badge";
import { newDeckAddress } from "@/lib/deck-builder/builder-address";
import type { listDeckSummaries } from "@/lib/decks/summaries";
import { cn } from "@/lib/utils";

type DeckSummary = Awaited<ReturnType<typeof listDeckSummaries>>[number];

const PREVIEW_SLOTS = 4;

/** Stretches a tile's link over the whole tile, focus ring included. */
const TILE_LINK =
  "after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-border-focus";

/**
 * A deck in Your Decks (docs/design/CARDS-AND-DECKS-SPEC.md §8). The name is
 * the link and covers the tile; the status badge sits above it, since a button
 * can't be inside a link.
 */
export function DeckTile({
  deck,
}: {
  deck: Pick<
    DeckSummary,
    | "id"
    | "name"
    | "leaderImageUrl"
    | "leaderColors"
    | "previewCards"
    | "totalCards"
    | "problems"
  >;
}) {
  return (
    <div className="group relative flex flex-col gap-3">
      <div aria-hidden className="flex h-53 gap-1">
        <ArtPanel imageUrl={deck.leaderImageUrl} className="w-38 shrink-0" />
        <div className="grid min-w-0 flex-1 grid-cols-2 grid-rows-2 gap-1">
          {Array.from({ length: PREVIEW_SLOTS }, (_, index) => (
            <ArtPanel
              key={index}
              imageUrl={deck.previewCards[index]?.imageUrl}
            />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="text-content-primary truncate text-base font-semibold">
          <Link
            href={`/decks/${deck.id}`}
            title={deck.name}
            className={TILE_LINK}
          >
            {deck.name}
          </Link>
        </h2>
        <div className="flex flex-wrap gap-2">
          {deck.leaderColors.map((color) => (
            <ColorBadge key={color} color={color} />
          ))}
          <div
            className={cn("flex", deck.problems.length > 0 && "relative z-10")}
          >
            <DeckStatusBadge
              totalCards={deck.totalCards}
              problems={deck.problems}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function ArtPanel({
  imageUrl,
  className,
}: {
  imageUrl?: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "bg-card rounded-card relative min-h-0 overflow-hidden",
        className
      )}
    >
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover object-top"
        />
      )}
      <span className="bg-card-hover-shade absolute inset-0 opacity-0 transition-opacity duration-150 ease-out group-hover:opacity-100" />
    </div>
  );
}

export function NewDeckTile() {
  return (
    <div className="group relative flex flex-col gap-3">
      <div
        aria-hidden
        className="border-border-strong text-gold-600 group-hover:bg-card flex h-53 items-center justify-center rounded-md border border-dashed transition-colors duration-150"
      >
        <Plus className="size-9" />
      </div>
      <DeckBuilderLink
        href={newDeckAddress()}
        className={cn(
          TILE_LINK,
          "text-content-primary text-base font-semibold"
        )}
      >
        New deck
      </DeckBuilderLink>
    </div>
  );
}

/** The tiles' columns, by the width of the page (§12). */
export function DeckTileGrid({ children }: { children: React.ReactNode }) {
  return (
    <ul className="grid grid-cols-1 gap-x-6 gap-y-8 @min-[40rem]/page:grid-cols-2 @5xl/page:grid-cols-3 @7xl/page:grid-cols-4">
      {children}
    </ul>
  );
}
