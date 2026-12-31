import { DeckRouteFrame } from "@/components/decks/deck-route-frame";
import { DeckTileGrid } from "@/components/decks/deck-tile";
import { Skeleton } from "@/components/ui";

export default function DecksLoading() {
  return (
    <DeckRouteFrame role="status" aria-busy="true" aria-label="Loading decks">
      <div
        aria-hidden
        className="flex flex-col gap-6 px-4 py-8 @min-[40rem]/page:px-16"
      >
        <p className="font-display text-content-primary text-3xl">Your Decks</p>
        <DeckTileGrid>
          {Array.from({ length: 4 }, (_, index) => (
            <li key={index} className="flex flex-col gap-3">
              <Skeleton className="bg-card h-53" />
              <Skeleton className="bg-card h-6 w-40" />
              <Skeleton className="bg-card h-6 w-28" />
            </li>
          ))}
        </DeckTileGrid>
      </div>
    </DeckRouteFrame>
  );
}
