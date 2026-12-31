"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ZodType } from "zod";
import { ApiError, apiGet } from "@/lib/api-client";

interface Page<T> {
  data: T[];
  pagination: { total: number; totalPages: number };
}

interface Loaded<T> {
  url: string;
  items: T[];
  total: number;
  page: number;
  hasMore: boolean;
}

export type PagedListFailure = "offline" | "too-many-requests";

/**
 * A search whose pages add up as the reader scrolls. While a new search runs,
 * the rows of the last one stay (`isStale`).
 */
export function usePagedList<T extends { id: string }>(
  /** The search, without its page. */
  url: string,
  schema: ZodType<Page<T>>
) {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const [failure, setFailure] = useState<{
    url: string;
    kind: PagedListFailure;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const moreRequest = useRef<AbortController | null>(null);

  const load = useCallback(
    async (page: number, signal: AbortSignal) => {
      try {
        const { data, pagination } = await apiGet(
          `${url}${url.includes("?") ? "&" : "?"}page=${page}`,
          schema,
          { signal }
        );
        if (signal.aborted) return;
        setFailure(null);
        setLoaded((previous) => {
          const before =
            page > 1 && previous?.url === url ? previous.items : [];
          const known = new Set(before.map((item) => item.id));
          return {
            url,
            items: [...before, ...data.filter((item) => !known.has(item.id))],
            total: pagination.total,
            page,
            hasMore: page < pagination.totalPages,
          };
        });
      } catch (error) {
        if (signal.aborted) return;
        const limited = error instanceof ApiError && error.status === 429;
        setFailure({ url, kind: limited ? "too-many-requests" : "offline" });
      }
    },
    [url, schema]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(1, controller.signal);
    return () => {
      controller.abort();
      moreRequest.current?.abort();
      moreRequest.current = null;
      setIsLoadingMore(false);
    };
  }, [load, attempt]);

  const isCurrent = loaded?.url === url;
  const failed = failure?.url === url ? failure.kind : null;

  const loadMore = async () => {
    if (!loaded || !isCurrent || !loaded.hasMore || moreRequest.current) return;
    const controller = new AbortController();
    moreRequest.current = controller;
    setIsLoadingMore(true);
    await load(loaded.page + 1, controller.signal);
    if (moreRequest.current !== controller) return;
    moreRequest.current = null;
    setIsLoadingMore(false);
  };

  return {
    items: loaded?.items ?? [],
    total: loaded?.total ?? 0,
    hasMore: isCurrent && loaded.hasMore,
    /** Nothing to show yet. */
    isFirstLoad: !loaded && !failed,
    /** The rows belong to the search before this one. */
    isStale: Boolean(loaded) && !isCurrent && !failed,
    isLoadingMore,
    /** Set when this search, or its next page, didn't load. */
    failed,
    failedFirstPage: Boolean(failed) && !isCurrent,
    loadMore,
    retry: () => {
      setFailure(null);
      if (isCurrent) void loadMore();
      else setAttempt((n) => n + 1);
    },
  };
}
