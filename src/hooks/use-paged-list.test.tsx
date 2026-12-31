// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError } from "@/lib/api-client";
import { usePagedList } from "./use-paged-list";

const apiGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiGet,
}));

const schema = z.object({
  data: z.array(z.object({ id: z.string() })),
  pagination: z.object({ total: z.number(), totalPages: z.number() }),
});
const page = (...ids: string[]) => ({
  data: ids.map((id) => ({ id })),
  pagination: { total: 3, totalPages: 2 },
});
const show = (url = "/list?q=a") =>
  renderHook(({ url }) => usePagedList(url, schema), { initialProps: { url } });
const ids = (hook: ReturnType<typeof show>) =>
  hook.result.current.items.map((item) => item.id);

beforeEach(() => apiGet.mockReset());
afterEach(cleanup);

it("adds pages up and drops rows it already has", async () => {
  apiGet
    .mockResolvedValueOnce(page("1", "2"))
    .mockResolvedValueOnce(page("2", "3"));
  const hook = show();
  expect(hook.result.current.isFirstLoad).toBe(true);
  await waitFor(() => expect(ids(hook)).toEqual(["1", "2"]));
  expect(hook.result.current.hasMore).toBe(true);
  await act(async () => {
    void hook.result.current.loadMore();
    void hook.result.current.loadMore();
  });
  expect(apiGet.mock.calls.map(([url]) => url)).toEqual([
    "/list?q=a&page=1",
    "/list?q=a&page=2",
  ]);
  expect(ids(hook)).toEqual(["1", "2", "3"]);
  expect(hook.result.current.hasMore).toBe(false);
});

it("keeps the old rows, marked stale, while a new search runs", async () => {
  apiGet.mockResolvedValueOnce(page("1"));
  const hook = show();
  await waitFor(() => expect(ids(hook)).toEqual(["1"]));
  let answer = (page: unknown) => {};
  apiGet.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  hook.rerender({ url: "/list?q=b" });
  expect(hook.result.current).toMatchObject({ isStale: true, hasMore: false });
  await act(async () => answer(page("9")));
  expect(ids(hook)).toEqual(["9"]);
  expect(hook.result.current.isStale).toBe(false);
});

it("reports a failed page and retries only that page", async () => {
  apiGet
    .mockResolvedValueOnce(page("1", "2"))
    .mockRejectedValueOnce(new ApiError("slow down", 429))
    .mockResolvedValueOnce(page("3"));
  const hook = show();
  await waitFor(() => expect(ids(hook)).toHaveLength(2));
  await act(() => hook.result.current.loadMore());
  expect(hook.result.current).toMatchObject({
    failed: "too-many-requests",
    failedFirstPage: false,
  });
  await act(async () => hook.result.current.retry());
  expect(ids(hook)).toEqual(["1", "2", "3"]);
  expect(hook.result.current.failed).toBeNull();
});
