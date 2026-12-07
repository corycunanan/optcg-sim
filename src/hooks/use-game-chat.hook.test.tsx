// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectionStatus } from "@/types/realtime";

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();
let connectionStatus: ConnectionStatus = "connected";
let pushHandler: ((event: { message: unknown }) => void) | null = null;

vi.mock("@/lib/api-client", () => ({
  ApiError: class ApiError extends Error {
    status = 500;
  },
  apiGet: (...args: unknown[]) => apiGetMock(...args),
  apiPost: (...args: unknown[]) => apiPostMock(...args),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/realtime/user-channel-provider", () => ({
  useUserChannelEvents: () => ({
    connectionStatus,
    subscribe: (_type: string, handler: (event: { message: unknown }) => void) => {
      pushHandler = handler;
      return () => {
        pushHandler = null;
      };
    },
  }),
}));

const { useGameChat } = await import("./use-game-chat");

const START = Date.parse("2026-12-07T07:00:00.000Z");
const msg = (id: string, offsetMs: number, fromUserId = "opp") => ({
  id,
  body: id,
  createdAt: new Date(START + offsetMs).toISOString(),
  fromUserId,
  readAt: null,
});

beforeEach(() => {
  connectionStatus = "connected";
  apiGetMock.mockReset();
  apiPostMock.mockReset();
  apiGetMock.mockResolvedValue({ data: [msg("a", 1_000)], more: false });
});
afterEach(cleanup);

const options = { currentUserId: "me", opponentUserId: "opp", sinceMs: START };

describe("useGameChat", () => {
  it("is off for solitaire and spectators", () => {
    const { result } = renderHook(() =>
      useGameChat({ currentUserId: "me", opponentUserId: "me", sinceMs: START }),
    );
    expect(result.current).toBeNull();
    expect(apiGetMock).not.toHaveBeenCalled();
  });

  it("reads the conversation from the game's start", async () => {
    const { result } = renderHook(() => useGameChat(options));
    await waitFor(() => expect(result.current?.messages).toHaveLength(1));
    expect(apiGetMock.mock.calls[0][0]).toBe(
      `/api/messages/opp?after=${encodeURIComponent("2026-12-07T07:00:00.000Z")}`,
    );
  });

  it("adds pushed messages from this conversation only", async () => {
    const { result } = renderHook(() => useGameChat(options));
    await waitFor(() => expect(result.current?.messages).toHaveLength(1));
    act(() => {
      pushHandler?.({ message: { ...msg("b", 2_000), toUserId: "me" } });
      pushHandler?.({ message: { ...msg("c", 3_000, "stranger"), toUserId: "me" } });
    });
    expect(result.current?.messages.map((m) => m.id)).toEqual(["a", "b"]);
  });

  it("reads the history again after the user channel reconnects", async () => {
    const { result, rerender } = renderHook(() => useGameChat(options));
    await waitFor(() => expect(result.current?.messages).toHaveLength(1));
    connectionStatus = "disconnected";
    rerender();
    apiGetMock.mockResolvedValue({
      data: [msg("a", 1_000), msg("missed", 5_000)],
      more: false,
    });
    connectionStatus = "connected";
    rerender();
    await waitFor(() =>
      expect(result.current?.messages.map((m) => m.id)).toEqual(["a", "missed"]),
    );
  });

  it("reads the history again when the tab comes back into view", async () => {
    const { result } = renderHook(() => useGameChat(options));
    await waitFor(() => expect(result.current?.messages).toHaveLength(1));
    apiGetMock.mockResolvedValue({ data: [msg("late", 6_000)], more: false });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() =>
      expect(result.current?.messages.map((m) => m.id)).toEqual(["a", "late"]),
    );
  });
});
