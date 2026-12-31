import { DeckRouteFrame } from "@/components/decks/deck-route-frame";
import { Skeleton } from "@/components/ui";

const CARD_GROUPS = 14;

export default function DeckLoading() {
  return (
    <DeckRouteFrame role="status" aria-busy="true" aria-label="Loading deck">
      <div aria-hidden>
        <div className="border-border flex items-center gap-4 border-b p-4 @min-[40rem]/page:p-8">
          <Skeleton className="bg-card size-9 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="bg-card h-9 w-64 max-w-full" />
            <Skeleton className="bg-card h-6 w-36" />
          </div>
          <Skeleton className="bg-card hidden h-9 w-88 @5xl/page:block" />
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap justify-center gap-5 px-4 py-8">
          {Array.from({ length: CARD_GROUPS }, (_, index) => (
            <Skeleton
              key={index}
              className="aspect-card rounded-card bg-card w-27"
            />
          ))}
        </div>
      </div>
    </DeckRouteFrame>
  );
}
