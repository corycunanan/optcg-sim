"use client";

import { NumberBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OptionList } from "@/components/ui/option-list";
import { Skeleton } from "@/components/ui/skeleton";
import type { FilterPicks, SidebarFilter } from "@/lib/cards/cards-query";
import type { CardFacets, FacetCounts } from "./use-card-facets";

const LISTS: readonly {
  filter: SidebarFilter;
  counts: keyof FacetCounts;
  label: string;
  searchLabel: string;
}[] = [
  {
    filter: "traits",
    counts: "traits",
    label: "Trait",
    searchLabel: "Find a trait",
  },
  {
    filter: "effects",
    counts: "effects",
    label: "Card effect",
    searchLabel: "Find an effect",
  },
  {
    filter: "rarity",
    counts: "rarities",
    label: "Rarity",
    searchLabel: "Find a rarity",
  },
];

export interface FilterSidebarProps {
  picks: FilterPicks;
  /** Every filter that is on, the quick ones included. */
  filterCount: number;
  facets: CardFacets;
  onChange: (filter: SidebarFilter, selected: string[]) => void;
  onClearAll: () => void;
}

/** The Filters column (docs/design/CARDS-AND-DECKS-SPEC.md §5.4): a pinned
 *  header, then lists that are always open and share the height. */
export function FilterSidebar({
  picks,
  filterCount,
  facets,
  onChange,
  onClearAll,
}: FilterSidebarProps) {
  return (
    <>
      <div className="border-border flex h-15 shrink-0 items-center gap-2 border-b px-5">
        <h2 className="text-sm font-semibold">Filters</h2>
        <NumberBadge value={filterCount} label="on" />
        {filterCount > 0 && (
          <Button
            type="button"
            variant="link"
            onClick={onClearAll}
            className="text-gold-600 ml-auto h-auto p-0"
          >
            Clear all
          </Button>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {LISTS.map(({ filter, counts, label, searchLabel }) => (
          <section
            key={filter}
            aria-label={label}
            className="border-border flex min-h-51 flex-1 basis-0 flex-col border-b last:border-b-0"
          >
            <h3 className="flex h-12 shrink-0 items-center gap-2 px-5 text-sm font-semibold">
              {label}
              <NumberBadge value={picks[filter].length} label="picked" />
            </h3>
            {facets.counts ? (
              <OptionList
                variant="panel"
                label={label}
                options={facets.counts[counts].map(({ value, ...option }) => ({
                  value,
                  label: option.label,
                  detail: option.count.toLocaleString("en-US"),
                }))}
                selected={picks[filter]}
                onChange={(selected) => onChange(filter, selected)}
                searchLabel={searchLabel}
              />
            ) : facets.failed ? (
              <div className="flex flex-col items-start gap-2 px-5">
                <p className="text-content-secondary text-sm">
                  Couldn&apos;t load this list.
                </p>
                <Button type="button" size="sm" onClick={facets.retry}>
                  Try again
                </Button>
              </div>
            ) : (
              <div
                role="status"
                aria-label={`Loading ${label}`}
                className="flex flex-col gap-3 px-5"
              >
                <Skeleton className="h-9" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
