"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { damagedPlayerOf, type CardDb, type GameEvent } from "@shared/game-types";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/components/social/apply-message-event";
import {
  GAME_CHAT_MAX_LENGTH,
  useGameChat,
  type GameChat,
} from "@/hooks/use-game-chat";

interface EventLogProps {
  events: GameEvent[];
  cardDb: CardDb;
  myIndex: 0 | 1 | null;
  /** In-game chat; null for spectators and solitaire (log only). */
  chat?: GameChat | null;
  /**
   * True while something else owns the Enter key, such as a prompt whose
   * Confirm answers to Enter (Prompt Spec §3). Enter then never opens chat.
   */
  enterReserved?: boolean;
}

/** Lines kept in the log; older ones are dropped, not scrolled to. */
const MAX_LOG_LINES = 100;

/** Human-readable label for a game event */
export function formatEvent(
  event: GameEvent,
  cardDb: CardDb,
  myIndex: 0 | 1 | null,
): { icon: string; text: string; accent?: string } | null {
  const who = event.playerIndex === myIndex ? "You" : "Opponent";
  const cardName = (id?: unknown) => {
    if (!id || typeof id !== "string") return "a card";
    return cardDb[id]?.name ?? id;
  };

  switch (event.type) {
    case "CARD_PLAYED": {
      const name = cardName(event.payload.cardId);
      const zone = event.payload.zone;
      if (zone === "TRASH") return { icon: "🎴", text: `${who} played event ${name}`, accent: "text-gb-accent-purple" };
      return { icon: "🃏", text: `${who} played ${name}` };
    }
    case "CARD_DRAWN":
      return { icon: "📥", text: `${who} drew a card` };
    case "CARD_KO": {
      const name = cardName(event.payload.cardId);
      return { icon: "💀", text: `${name} was K.O.'d`, accent: "text-gb-accent-red" };
    }
    case "CARD_TRASHED": {
      const name = cardName(event.payload.cardId);
      const reason = event.payload.reason;
      if (reason === "overflow") return { icon: "🗑️", text: `${name} trashed (overflow)` };
      if (reason === "stage_replaced") return { icon: "🗑️", text: `${name} trashed (stage replaced)` };
      return { icon: "🗑️", text: `${name} trashed` };
    }
    case "CARD_RETURNED_TO_HAND": {
      const name = cardName(event.payload.cardId);
      return { icon: "↩️", text: `${name} returned to hand` };
    }
    case "ATTACK_DECLARED": {
      return { icon: "⚔️", text: `${who} declared an attack`, accent: "text-gb-accent-amber" };
    }
    case "BLOCK_DECLARED": {
      return { icon: "🛡️", text: `${who} declared a blocker`, accent: "text-gb-accent-blue" };
    }
    case "COUNTER_USED": {
      const name = cardName(event.payload.cardId);
      return { icon: "🔄", text: `${who} used counter ${name}` };
    }
    case "DAMAGE_DEALT": {
      // OPT-887: playerIndex is the dealer; name the player who took it.
      const damaged = damagedPlayerOf(event) === myIndex ? "You" : "Opponent";
      return { icon: "💥", text: `${damaged} took damage`, accent: "text-gb-accent-red" };
    }
    case "TRIGGER_ACTIVATED": {
      if (event.payload.activated !== true) return null;
      const name = cardName(event.payload.cardId);
      return { icon: "⚡", text: `Trigger: ${name}`, accent: "text-gb-accent-purple" };
    }
    case "CARDS_REVEALED": {
      const count = event.payload.cards.length;
      if (event.payload.visibility === "CONTROLLER_ONLY") {
        if (event.payload.visibleTo !== myIndex) return null;
        return {
          icon: "👁️",
          text: `${who} looked at ${count} ${count === 1 ? "card" : "cards"}`,
          accent: "text-gb-accent-blue",
        };
      }
      const names = event.payload.cards.map((card) => cardName(card.cardId));
      return {
        icon: "👁️",
        text: `${who} revealed ${names.join(", ")}`,
        accent: "text-gb-accent-amber",
      };
    }
    case "DON_GIVEN_TO_CARD": {
      const count = event.payload.count;
      return { icon: "🔴", text: `${who} attached ${count} DON!!` };
    }
    case "POWER_MODIFIED": {
      const amount = event.payload.amount ?? event.payload.value ?? 0;
      const sign = amount > 0 ? "+" : "";
      return { icon: "💪", text: `Power ${sign}${amount}`, accent: amount > 0 ? "text-gb-accent-green" : "text-gb-accent-red" };
    }
    case "TURN_STARTED":
      return { icon: "🔄", text: `${who}'s turn`, accent: "text-gb-text-bright" };
    case "GAME_OVER": {
      const reason = event.payload.reason;
      return { icon: "🏁", text: `Game over: ${reason}`, accent: "text-gb-accent-amber" };
    }
    case "PREGAME_PRIORITY_ROLLED": {
      const [r0, r1] = event.payload.rolls;
      const winner =
        myIndex === null
          ? `Player ${event.payload.priorityDeciderIndex + 1}`
          : event.payload.priorityDeciderIndex === myIndex
            ? "You"
            : "Opponent";
      return {
        icon: "🎲",
        text: `Priority roll: P1 ${r0} vs P2 ${r1} — ${winner} won`,
        accent: "text-gb-accent-amber",
      };
    }
    case "PREGAME_FIRST_PLAYER_DECIDED": {
      const firstPlayer =
        myIndex === null
          ? `Player ${event.payload.firstPlayerIndex + 1}`
          : event.payload.firstPlayerIndex === myIndex
            ? "You"
            : "Opponent";
      return {
        icon: "▶️",
        text: `${firstPlayer} will go first`,
        accent: "text-gb-text-bright",
      };
    }
    case "PROMPT_AUTO_RESOLVED": {
      const source = event.payload.cardId
        ? ` (${cardName(event.payload.cardId)})`
        : "";
      return {
        icon: "⏩",
        text: `Auto-resolved${source}: ${event.payload.detail}`,
        accent: "text-gb-text-dim",
      };
    }
    case "DECK_SHUFFLED": {
      const whose = event.playerIndex === myIndex ? "Your" : "Opponent's";
      return { icon: "🔀", text: `${whose} deck was shuffled` };
    }
    case "MULLIGAN_DECISION": {
      const action = event.payload.redrew ? "redrew" : "kept their hand";
      return { icon: "🃏", text: `${who} ${action}` };
    }
    case "PHASE_CHANGED":
    case "TURN_ENDED":
    case "DON_PLACED_ON_FIELD":
    case "DON_STATE_CHANGED":
    case "DON_DETACHED":
    case "CARD_STATE_CHANGED":
    case "BATTLE_RESOLVED":
    case "LIFE_CARD_FACE_CHANGED":
    case "CARD_ADDED_TO_HAND_FROM_LIFE":
      return null; // Too noisy — suppress
    default:
      return null;
  }
}

export type LogEntry =
  | {
      kind: "event";
      key: string;
      icon: string;
      text: string;
      accent?: string;
    }
  | {
      kind: "chat";
      key: string;
      fromSelf: boolean;
      body: string;
    };

/**
 * Game events and chat messages in one list, oldest first. Events keep
 * their log order; each chat message goes after every event stamped at or
 * before it.
 */
export function buildLogEntries(
  events: GameEvent[],
  cardDb: CardDb,
  myIndex: 0 | 1 | null,
  messages: ChatMessage[] = [],
  currentUserId = "",
): LogEntry[] {
  const entries: LogEntry[] = [];
  let m = 0;
  const pushChatUpTo = (limitMs: number) => {
    while (m < messages.length && Date.parse(messages[m].createdAt) < limitMs) {
      const message = messages[m];
      entries.push({
        kind: "chat",
        key: `chat-${message.id}`,
        fromSelf: message.fromUserId === currentUserId,
        body: message.body,
      });
      m += 1;
    }
  };
  events.forEach((event, index) => {
    pushChatUpTo(event.timestamp);
    const formatted = formatEvent(event, cardDb, myIndex);
    if (formatted) entries.push({ kind: "event", key: `event-${index}`, ...formatted });
  });
  pushChatUpTo(Number.POSITIVE_INFINITY);
  return entries.slice(-MAX_LOG_LINES);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest(
      "input, textarea, select, button, a[href], [role='button'], [role='menuitem'], [role='option'], [role='dialog']",
    ),
  );
}

/**
 * OPT-1072: the event log and player chat share the bottom-left corner
 * (Board Layout Spec §9). No background until the player goes to type;
 * the newest line is at the bottom and older lines clip off the top.
 */
export function EventLog({
  events,
  cardDb,
  myIndex,
  chat = null,
  enterReserved = false,
}: EventLogProps) {
  const [chatting, setChatting] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const entries = useMemo(
    () =>
      buildLogEntries(
        events,
        cardDb,
        myIndex,
        chat?.messages,
        chat?.currentUserId,
      ),
    [events, cardDb, myIndex, chat?.messages, chat?.currentUserId],
  );

  // Keep the newest line in view whenever lines arrive or the panel opens.
  // Keyed on the newest line, not the count: once the log is at its cap a
  // new line replaces an old one and the count stays the same.
  const newestKey = entries[entries.length - 1]?.key;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [newestKey, chatting]);

  // Enter anywhere opens chat, unless something else owns the key.
  const hasChat = chat !== null;
  useEffect(() => {
    if (!hasChat) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat || event.isComposing) return;
      if (event.defaultPrevented || enterReserved) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasChat, enterReserved]);

  const submit = useCallback(async () => {
    if (!chat) return;
    const body = draft.trim();
    if (!body) {
      inputRef.current?.blur();
      return;
    }
    if (await chat.send(body)) setDraft("");
  }, [chat, draft]);

  return (
    <div
      data-chatting={chatting || undefined}
      className={cn(
        "pointer-events-none fixed top-1/2 bottom-3 left-3 z-[100] flex w-[280px] flex-col gap-3 rounded-lg border border-transparent p-4 transition-colors duration-200",
        chatting && "pointer-events-auto border-gb-border-strong bg-gb-chat-panel",
      )}
    >
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label={hasChat ? "Game log and chat" : "Game log"}
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          chatting ? "overflow-y-auto scrollbar-thin" : "overflow-hidden",
        )}
      >
        <ol className="mt-auto flex flex-col gap-2">
          {entries.map((entry) =>
            entry.kind === "chat" ? (
              <li
                key={entry.key}
                data-chat-line
                className={cn(
                  "text-gb-text-bright text-base leading-6 break-words",
                  !chatting && "text-shadow-felt",
                )}
              >
                <span
                  className={cn(
                    "mr-2 font-semibold",
                    entry.fromSelf ? "text-gb-chat-self" : "text-gb-chat-opponent",
                  )}
                >
                  {entry.fromSelf ? "You" : "Opponent"}
                </span>
                {entry.body}
              </li>
            ) : (
              <li
                key={entry.key}
                className={cn(
                  "flex items-start gap-1 text-base leading-6",
                  !chatting && "text-shadow-felt",
                )}
              >
                <span className="shrink-0" aria-hidden="true">
                  {entry.icon}
                </span>
                <span className={entry.accent ?? "text-gb-text"}>{entry.text}</span>
              </li>
            ),
          )}
        </ol>
      </div>

      {chat && (
        <input
          ref={inputRef}
          type="text"
          value={draft}
          maxLength={GAME_CHAT_MAX_LENGTH}
          aria-label="Chat with your opponent"
          placeholder="Click or press Enter to chat"
          onChange={(event) => setDraft(event.target.value)}
          onFocus={() => setChatting(true)}
          onBlur={() => setChatting(false)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          className={cn(
            "pointer-events-auto h-11 w-full shrink-0 rounded-md border border-gb-border-strong bg-transparent px-3 text-base text-gb-text-bright outline-none transition-colors duration-200 placeholder:text-gb-text-muted",
            "focus:border-gb-accent-amber focus:bg-gb-surface-inset",
          )}
        />
      )}
    </div>
  );
}

interface GameEventLogProps extends Omit<EventLogProps, "chat"> {
  /** The signed-in player's user id; null for spectators. */
  currentUserId: string | null;
  /** The other player's user id; null for spectators. */
  opponentUserId: string | null;
  /** When the game started (epoch ms), from the game's status record. */
  gameStartedAtMs?: number | null;
}

/** The live game's log, with chat when the viewer is one of two players. */
export function GameEventLog({
  currentUserId,
  opponentUserId,
  gameStartedAtMs = null,
  ...logProps
}: GameEventLogProps) {
  // Fallback start: the first event seen, kept fixed so a compacted log
  // (older events dropped mid-game) never moves the chat window forward.
  const firstEventMs = logProps.events[0]?.timestamp ?? null;
  const [firstSeenMs, setFirstSeenMs] = useState(firstEventMs);
  if (firstSeenMs === null && firstEventMs !== null) setFirstSeenMs(firstEventMs);
  const chat = useGameChat({
    currentUserId: currentUserId ?? "",
    opponentUserId,
    sinceMs: gameStartedAtMs ?? firstSeenMs,
  });
  return <EventLog {...logProps} chat={chat} />;
}
