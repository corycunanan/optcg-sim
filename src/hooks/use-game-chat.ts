"use client";

/**
 * OPT-1072 — in-game chat between the two players.
 *
 * Chat rides on the existing direct-message transport (`/api/messages` plus
 * the `message:new` push on the user channel) instead of a second, game-only
 * transport: the game worker has no chat channel, and DMs already give us
 * persistence, idempotent sends and realtime fan-out. The log only shows the
 * part of the conversation that happened during this game, so the hook reads
 * the conversation from the game's start time forward.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError, apiGet, apiPost } from "@/lib/api-client";
import { useUserChannelEvents } from "@/components/realtime/user-channel-provider";
import {
  applyMessageEvent,
  type ChatMessage,
} from "@/components/social/apply-message-event";
import {
  MessageHistoryResponseSchema,
  SendMessageResponseSchema,
} from "@/lib/validators/messages";

/** Same cap as the chat input in the board layout mock. */
export const GAME_CHAT_MAX_LENGTH = 120;

/** Pages of `?after` history read on mount (200 messages per page). */
const HISTORY_PAGE_LIMIT = 5;

export interface GameChat {
  messages: ChatMessage[];
  currentUserId: string;
  sending: boolean;
  /** Resolves true when the message was stored. */
  send: (body: string) => Promise<boolean>;
}

interface UseGameChatOptions {
  /** The signed-in player. Empty disables chat. */
  currentUserId: string;
  /** The other player. Null (spectator, solitaire, unknown) disables chat. */
  opponentUserId: string | null;
  /** Epoch ms of the game's first event; earlier messages are not shown. */
  sinceMs: number | null;
}

/** Keeps messages sent at or after `sinceMs`, oldest first, without duplicates. */
export function mergeGameChatMessages(
  current: ChatMessage[],
  incoming: ChatMessage[],
  sinceMs: number | null,
): ChatMessage[] {
  const seen = new Set(current.map((m) => m.id));
  const fresh = incoming.filter(
    (m) =>
      !seen.has(m.id) &&
      (sinceMs === null || Date.parse(m.createdAt) >= sinceMs),
  );
  if (fresh.length === 0) return current;
  return [...current, ...fresh].sort(
    (a, b) =>
      Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

export function useGameChat({
  currentUserId,
  opponentUserId,
  sinceMs,
}: UseGameChatOptions): GameChat | null {
  const enabled =
    Boolean(currentUserId) &&
    Boolean(opponentUserId) &&
    opponentUserId !== currentUserId &&
    sinceMs !== null;
  const { subscribe } = useUserChannelEvents();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const sinceRef = useRef(sinceMs);
  useEffect(() => {
    sinceRef.current = sinceMs;
  }, [sinceMs]);

  // History from the game's start, so a reload mid-game keeps the chat.
  useEffect(() => {
    if (!enabled || !opponentUserId || sinceMs === null) return;
    let cancelled = false;
    setMessages([]);
    void (async () => {
      let after = new Date(sinceMs).toISOString();
      let afterId = "";
      try {
        for (let page = 0; page < HISTORY_PAGE_LIMIT; page++) {
          const cursor =
            `after=${encodeURIComponent(after)}` +
            (afterId ? `&afterId=${encodeURIComponent(afterId)}` : "");
          const json = await apiGet(
            `/api/messages/${opponentUserId}?${cursor}`,
            MessageHistoryResponseSchema,
          );
          if (cancelled) return;
          setMessages((prev) => mergeGameChatMessages(prev, json.data, sinceMs));
          const last = json.data[json.data.length - 1];
          if (!json.more || !last) break;
          after = last.createdAt;
          afterId = last.id;
        }
      } catch {
        // Non-fatal: pushed messages still arrive below.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, opponentUserId, sinceMs]);

  useEffect(() => {
    if (!enabled || !opponentUserId) return;
    return subscribe("message:new", (event) => {
      // applyMessageEvent on an empty list is the conversation filter plus
      // the wire-to-ChatMessage mapping the DM widget uses.
      const incoming = applyMessageEvent([], event.message, opponentUserId);
      if (incoming.length === 0) return;
      setMessages((prev) =>
        mergeGameChatMessages(prev, incoming, sinceRef.current),
      );
    });
  }, [enabled, opponentUserId, subscribe]);

  const send = useCallback(
    async (raw: string) => {
      const body = raw.trim().slice(0, GAME_CHAT_MAX_LENGTH);
      if (!body || !opponentUserId || sendingRef.current) return false;
      sendingRef.current = true;
      setSending(true);
      try {
        const json = await apiPost(
          `/api/messages/${opponentUserId}`,
          { body, idempotencyKey: crypto.randomUUID() },
          SendMessageResponseSchema,
        );
        setMessages((prev) => mergeGameChatMessages(prev, [json.data], null));
        return true;
      } catch (error) {
        toast.error(
          error instanceof ApiError && error.status === 429
            ? "You're sending messages too fast."
            : "Message couldn't be sent. Try again.",
        );
        return false;
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [opponentUserId],
  );

  if (!enabled) return null;
  return { messages, currentUserId, sending, send };
}
