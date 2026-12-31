"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { LoadFailure } from "@/lib/cards/card-results";
import { countFilters, type CardsQuery } from "@/lib/cards/cards-query";

function CenteredMessage({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 pt-8 text-center">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-content-secondary text-base">{text}</p>
      <div className="flex flex-wrap justify-center gap-3">{children}</div>
    </div>
  );
}

function describeNoMatch(q: string, filters: number, hasSets: boolean) {
  const picked =
    filters === 1
      ? "the filter you picked"
      : `the ${filters} filters you picked`;
  if (q && filters > 0) return `Nothing matches “${q}” with ${picked}.`;
  if (q) return `Nothing matches “${q}”.`;
  if (filters > 0) return `No card fits ${picked}.`;
  return hasSets
    ? "No cards in the sets you picked."
    : "There are no cards yet.";
}

export function NoMatch({
  query,
  hasSets,
  onClearSearch,
  onClearFilters,
  onAllSets,
}: {
  query: CardsQuery;
  hasSets: boolean;
  onClearSearch: () => void;
  onClearFilters: () => void;
  onAllSets: () => void;
}) {
  const filters = countFilters(query);
  return (
    <CenteredMessage
      title="No cards match"
      text={describeNoMatch(query.q, filters, hasSets)}
    >
      {query.q && (
        <Button type="button" size="md" onClick={onClearSearch}>
          Clear search
        </Button>
      )}
      {filters > 0 && (
        <Button type="button" size="md" onClick={onClearFilters}>
          Clear all filters
        </Button>
      )}
      {hasSets && (
        <Button type="button" size="md" onClick={onAllSets}>
          Search all sets
        </Button>
      )}
    </CenteredMessage>
  );
}

const TOO_MANY = "Too many searches at once. Wait a moment, then try again.";

export function LoadFailed({
  failure,
  onRetry,
}: {
  failure: LoadFailure;
  onRetry: () => void;
}) {
  return (
    <div role="alert">
      <CenteredMessage
        title="Couldn't load cards"
        text={
          failure === "too-many-requests"
            ? TOO_MANY
            : "Check your connection, then try again."
        }
      >
        <Button type="button" size="md" onClick={onRetry}>
          Try again
        </Button>
      </CenteredMessage>
    </div>
  );
}

export function LoadMoreFailed({
  failure,
  onRetry,
}: {
  failure: LoadFailure;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-center gap-3 pt-8 text-sm"
    >
      <p>
        {failure === "too-many-requests"
          ? TOO_MANY
          : "Couldn't load more cards."}
      </p>
      <Button type="button" size="md" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
