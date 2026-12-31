import { CardTileSkeleton } from "@/components/cards/card-tile-skeleton";
import { CARD_GRID_CLASS } from "@/components/cards/cards-page/card-grid-class";
import { Skeleton } from "@/components/ui/skeleton";

/** The frame of the Cards page, before its first cards arrive. */
export default function CardsLoading() {
  return (
    <div
      role="status"
      aria-busy
      aria-label="Loading cards"
      className="@container/cards flex min-h-0 flex-1"
    >
      <div className="border-border hidden w-74 shrink-0 border-r @min-[1200px]/cards:block" />
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="border-border flex flex-col gap-4 border-b p-4 @min-[640px]/cards:p-8">
          <p className="font-display text-3xl">Cards</p>
          <div className="flex flex-col gap-3">
            <Skeleton className="h-9" />
            <Skeleton className="h-9 w-1/2" />
          </div>
        </div>
        <div className="p-4 @min-[640px]/cards:p-8">
          <div className={CARD_GRID_CLASS}>
            {Array.from({ length: 10 }, (_, i) => (
              <CardTileSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
