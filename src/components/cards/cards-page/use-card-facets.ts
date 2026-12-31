"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet } from "@/lib/api-client";
import {
  CardFacetVocabularySchema,
  type CardFacetVocabulary,
} from "@/lib/validators/cards";

export type FacetCounts = CardFacetVocabulary["counts"];

export interface CardFacets {
  counts: FacetCounts | null;
  failed: boolean;
  retry: () => void;
}

/** The sidebar's options with their fixed totals. */
export function useCardFacets(): CardFacets {
  const [counts, setCounts] = useState<FacetCounts | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    apiGet("/api/cards/facets", CardFacetVocabularySchema)
      .then(({ data }) => {
        if (current) setCounts(data.counts);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  return { counts, failed, retry };
}
