"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  damagedPlayerOf,
  type CardDb,
  type GameEvent,
  type PlayerState,
} from "@shared/game-types";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { logLineIn } from "@/lib/motion";
import type { ChatMessage } from "@/components/social/apply-message-event";
import { EffectSegments } from "@/components/cards/effect-text";
import { TooltipProvider } from "@/components/ui";
import { parseEffectLine } from "@/lib/cards/effect-notation";
import { CardTooltip } from "./use-card-tooltip";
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
  /** Names cards that events refer to only by instance id. */
  lookupInstance?: InstanceCardLookup;
}

/** Lines kept in the log; older ones are dropped, not scrolled to. */
const MAX_LOG_LINES = 100;

/** One run of an event-log line. Text runs may carry printed notation
 *  (`[Trigger]`, `[Counter]`, `[Blocker]`), which renders as the same inline
 *  chips the card inspection view uses. Card runs name a card and open its
 *  tooltip. A tag is a small label chip ("Auto-resolved"). */
export type EventLogPart =
  | { kind: "text"; text: string }
  | { kind: "card"; cardId: string; name: string }
  | { kind: "tag"; text: string };

export interface FormattedEvent {
  /** Plain-text reading of the line (card names and notation inline). */
  text: string;
  parts: EventLogPart[];
  accent?: string;
}

/** Resolves an instance id to its card id from the current visible state. */
export type InstanceCardLookup = (instanceId: string) => string | undefined;

type CardRef = { cardId: string };
type TagRef = { tag: string };
type LineItem = string | CardRef | TagRef;

function toPart(item: LineItem, cardDb: CardDb): EventLogPart {
  if (typeof item === "string") return { kind: "text", text: item };
  if ("tag" in item) return { kind: "tag", text: item.tag };
  return {
    kind: "card",
    cardId: item.cardId,
    name: cardDb[item.cardId]?.name ?? item.cardId,
  };
}

function line(items: LineItem[], cardDb: CardDb, accent?: string): FormattedEvent {
  const parts = items.map((item) => toPart(item, cardDb));
  const text = parts
    .map((part) =>
      part.kind === "card" ? part.name : part.kind === "tag" ? `${part.text} ` : part.text,
    )
    .join("");
  return accent ? { text, parts, accent } : { text, parts };
}

/**
 * Every card instance either player can see, mapped to its card id, merged
 * over the instances remembered from earlier states. A card that changes zone
 * gets a new instance id, so a past event (an attack whose target was then
 * K.O.'d) can only be named from an earlier state's id.
 */
export function rememberInstances(
  previous: ReadonlyMap<string, string>,
  players: readonly (PlayerState | null | undefined)[],
  cardDb: CardDb,
): Map<string, string> {
  const ids = new Map(previous);
  for (const player of players) {
    if (!player) continue;
    const cards = [
      player.leader,
      player.stage,
      ...player.characters,
      ...player.hand,
      ...player.trash,
      ...player.life,
    ];
    for (const card of cards) {
      if (card && cardDb[card.cardId]) ids.set(card.instanceId, card.cardId);
    }
  }
  return ids;
}

/** Human-readable line for a game event, or `null` when it is not logged. */
export function formatEvent(
  event: GameEvent,
  cardDb: CardDb,
  myIndex: 0 | 1 | null,
  lookupInstance: InstanceCardLookup = () => undefined,
): FormattedEvent | null {
  const who = event.playerIndex === myIndex ? "You" : "Opponent";
  const card = (id?: unknown): CardRef | string =>
    typeof id === "string" && id ? { cardId: id } : "a card";
  const instance = (instanceId?: unknown): CardRef | null => {
    if (typeof instanceId !== "string") return null;
    const cardId = lookupInstance(instanceId);
    return cardId ? { cardId } : null;
  };
  const out = (items: LineItem[], accent?: string) => line(items, cardDb, accent);

  switch (event.type) {
    case "CARD_PLAYED": {
      if (event.payload.zone === "TRASH") {
        return out(
          [`${who} played event `, card(event.payload.cardId)],
          "text-gb-accent-purple",
        );
      }
      return out([`${who} played `, card(event.payload.cardId)]);
    }
    case "CARD_DRAWN": {
      // An effect draw names its source card, so a mandatory draw that
      // resolves without a prompt (OP18-001 Karoo) still says where it came from.
      const source = event.payload.effectSourceCardId;
      if (source) {
        const drawer = event.playerIndex === myIndex ? "you" : "your opponent";
        return out([card(source), `: ${drawer} drew a card`]);
      }
      return out([`${who} drew a card`]);
    }
    case "CARD_KO":
      return out([card(event.payload.cardId), " was K.O.'d"], "text-gb-accent-red");
    case "CARD_TRASHED": {
      const reason = event.payload.reason;
      const suffix =
        reason === "overflow"
          ? " trashed (overflow)"
          : reason === "stage_replaced"
            ? " trashed (stage replaced)"
            : " trashed";
      return out([card(event.payload.cardId), suffix]);
    }
    case "CARD_RETURNED_TO_HAND":
      return out([card(event.payload.cardId), " returned to hand"]);
    case "ATTACK_DECLARED": {
      const attacker = instance(event.payload.attackerInstanceId);
      const target = instance(event.payload.targetInstanceId);
      if (attacker && target) {
        return out([attacker, " attacked ", target], "text-gb-accent-amber");
      }
      return out([`${who} declared an attack`], "text-gb-accent-amber");
    }
    case "BLOCK_DECLARED": {
      const blocker = instance(event.payload.blockerInstanceId);
      return out(
        blocker
          ? ["[Blocker] ", `${who} blocked with `, blocker]
          : ["[Blocker] ", `${who} declared a blocker`],
        "text-gb-accent-blue",
      );
    }
    case "COUNTER_USED": {
      const value = event.payload.counterValue;
      return out([
        "[Counter] ",
        `${who} used `,
        card(event.payload.cardId),
        ...(typeof value === "number" && value > 0 ? [` (+${value})`] : []),
      ]);
    }
    case "DAMAGE_DEALT": {
      // OPT-887: playerIndex is the dealer; name the player who took it.
      const damaged = damagedPlayerOf(event) === myIndex ? "You" : "Opponent";
      return out([`${damaged} took damage`], "text-gb-accent-red");
    }
    case "TRIGGER_ACTIVATED": {
      if (event.payload.activated !== true) return null;
      return out(
        ["[Trigger] ", `${who} activated `, card(event.payload.cardId)],
        "text-gb-accent-purple",
      );
    }
    case "CARDS_REVEALED": {
      const count = event.payload.cards.length;
      if (event.payload.visibility === "CONTROLLER_ONLY") {
        if (event.payload.visibleTo !== myIndex) return null;
        return out(
          [`${who} looked at ${count} ${count === 1 ? "card" : "cards"}`],
          "text-gb-accent-blue",
        );
      }
      const items: LineItem[] = [`${who} revealed `];
      event.payload.cards.forEach((revealed, index) => {
        if (index > 0) items.push(", ");
        items.push(card(revealed.cardId));
      });
      return out(items, "text-gb-accent-amber");
    }
    case "DON_GIVEN_TO_CARD": {
      const target = instance(event.payload.targetInstanceId);
      const count = event.payload.count;
      return out(
        target
          ? [`${who} gave ${count} DON!! to `, target]
          : [`${who} gave ${count} DON!!`],
      );
    }
    case "POWER_MODIFIED": {
      const amount = event.payload.amount ?? event.payload.value ?? 0;
      const sign = amount > 0 ? "+" : "";
      const target = instance(event.payload.targetInstanceId);
      return out(
        target ? [target, ` power ${sign}${amount}`] : [`Power ${sign}${amount}`],
        amount > 0 ? "text-gb-accent-green" : "text-gb-accent-red",
      );
    }
    case "TURN_STARTED":
      return out(
        [`${who === "You" ? "Your" : "Opponent's"} turn`],
        "text-gb-text-bright",
      );
    case "GAME_OVER":
      return out([`Game over: ${event.payload.reason}`], "text-gb-accent-amber");
    case "PREGAME_PRIORITY_ROLLED": {
      const [r0, r1] = event.payload.rolls;
      const winner =
        myIndex === null
          ? `Player ${event.payload.priorityDeciderIndex + 1}`
          : event.payload.priorityDeciderIndex === myIndex
            ? "You"
            : "Opponent";
      return out(
        [`Priority roll: P1 ${r0} vs P2 ${r1}, ${winner} won`],
        "text-gb-accent-amber",
      );
    }
    case "PREGAME_FIRST_PLAYER_DECIDED": {
      const firstPlayer =
        myIndex === null
          ? `Player ${event.payload.firstPlayerIndex + 1}`
          : event.payload.firstPlayerIndex === myIndex
            ? "You"
            : "Opponent";
      return out([`${firstPlayer} will go first`], "text-gb-text-bright");
    }
    case "PROMPT_AUTO_RESOLVED": {
      // The detail names the action the engine took ("Trashed the other 4
      // cards"); the source card, when known, leads like any other line.
      const detail = event.payload.detail;
      return out(
        event.payload.cardId
          ? [{ tag: "Auto-resolved" }, card(event.payload.cardId), `: ${detail}`]
          : [{ tag: "Auto-resolved" }, detail],
        "text-gb-text-subtle",
      );
    }
    case "DECK_SHUFFLED": {
      const whose = event.playerIndex === myIndex ? "Your" : "Opponent's";
      return out([`${whose} deck was shuffled`]);
    }
    case "UNDO_APPLIED":
    case "UNDO_DECLINED": {
      // OPT-1179: "You undid: played Nami"; spectators see seat numbers.
      const seat = (index: number): string =>
        myIndex === null ? `Player ${index + 1}` : index === myIndex ? "You" : "Opponent";
      const actor = seat(event.playerIndex);
      const other = seat(event.playerIndex === 0 ? 1 : 0);
      if (event.type === "UNDO_DECLINED") {
        return out([`${other} declined to undo: ${event.payload.stepLabel}`], "text-gb-text-subtle");
      }
      const text = `${actor} undid: ${event.payload.stepLabel}`;
      const suffix = event.payload.via === "ACCEPTED" ? ` (${other} accepted)` : "";
      return out([`${text}${suffix}`], "text-gb-text-subtle");
    }
    case "MULLIGAN_DECISION": {
      const action = event.payload.redrew ? "redrew" : "kept their hand";
      return out([`${who} ${action}`]);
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
      line: FormattedEvent;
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
  lookupInstance?: InstanceCardLookup,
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
    const formatted = formatEvent(event, cardDb, myIndex, lookupInstance);
    if (formatted) entries.push({ kind: "event", key: `event-${index}`, line: formatted });
  });
  pushChatUpTo(Number.POSITIVE_INFINITY);
  return entries.slice(-MAX_LOG_LINES);
}

/**
 * A card named in the log: underlined, and hover, focus or press-and-hold
 * opens the same card tooltip a board card opens (CardTooltip owns all
 * three, OPT-1082). Card names stay pointer-active while the rest of the
 * idle log lets clicks through to the board.
 */
function EventLogCardName({
  cardId,
  name,
  cardDb,
}: {
  cardId: string;
  name: string;
  cardDb: CardDb;
}) {
  const known = Boolean(cardDb[cardId]);
  return (
    <CardTooltip data={cardDb[cardId] ?? null} cardId={cardId}>
      <span
        tabIndex={known ? 0 : undefined}
        data-event-log-card={cardId}
        className={cn(
          "pointer-events-auto underline decoration-gb-text-subtle underline-offset-2 outline-none",
          known &&
            "cursor-help hover:decoration-current focus-visible:ring-2 focus-visible:ring-gb-accent-blue",
        )}
      >
        {name}
      </span>
    </CardTooltip>
  );
}

/** One event line: notation as chips, card names as tooltip triggers. */
export function EventLogLine({
  line: formatted,
  cardDb,
}: {
  line: FormattedEvent;
  cardDb: CardDb;
}) {
  return (
    <span className="whitespace-pre-wrap">
      {formatted.parts.map((part, index) =>
        part.kind === "card" ? (
          <EventLogCardName
            key={index}
            cardId={part.cardId}
            name={part.name}
            cardDb={cardDb}
          />
        ) : part.kind === "tag" ? (
          <span
            key={index}
            className="bg-gb-surface-chip text-gb-accent-blue mr-2 rounded px-1 text-sm font-semibold"
          >
            {part.text}
          </span>
        ) : (
          <EffectSegments key={index} segments={parseEffectLine(part.text)} />
        ),
      )}
    </span>
  );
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
 *
 * It sits just above the board and below every prompt, scrim, modal and
 * game-over overlay (the lowest of those is the hidden-pick scrim at z-10),
 * so a prompt dims it instead of the log covering the prompt. While the
 * player is chatting, focus anywhere in the panel (the input, the log, a
 * card name) keeps the dark chat background.
 */
export function EventLog({
  events,
  cardDb,
  myIndex,
  chat = null,
  enterReserved = false,
  lookupInstance,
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
        lookupInstance,
      ),
    [events, cardDb, myIndex, chat?.messages, chat?.currentUserId, lookupInstance],
  );

  // Keep the newest line in view whenever lines arrive or the panel opens.
  // Keyed on the newest line, not the count: once the log is at its cap a
  // new line replaces an old one and the count stays the same.
  const newestKey = entries[entries.length - 1]?.key;
  // Lines already there on the first render (a reload, a spectator joining)
  // appear at once; later lines fade and rise in (OPT-1132).
  const reducedMotion = !!useReducedMotion();
  const [firstKeys] = useState<ReadonlySet<string>>(
    () => new Set(entries.map((entry) => entry.key)),
  );
  const lineEnter = (key: string) =>
    firstKeys.has(key)
      ? false
      : reducedMotion
        ? logLineIn.initialReduced
        : logLineIn.initial;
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

  // Chatting lasts while focus stays in the panel: clicking the log or a
  // card name while typing keeps the dark background (Cory, 2027-01-02).
  const onPanelFocus = useCallback(() => {
    if (hasChat) setChatting(true);
  }, [hasChat]);
  const onPanelBlur = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setChatting(false);
  }, []);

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
    <TooltipProvider>
    <div
      data-chatting={chatting || undefined}
      onFocus={onPanelFocus}
      onBlur={onPanelBlur}
      className={cn(
        "pointer-events-none fixed top-[62%] bottom-3 left-3 z-[5] flex w-60 flex-col gap-2 rounded-lg border border-transparent p-3 transition-colors duration-200",
        chatting && "pointer-events-auto border-gb-border-strong bg-gb-chat-panel",
      )}
    >
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label={hasChat ? "Game log and chat" : "Game log"}
        // Focusable only so a click on the log keeps focus in the panel.
        tabIndex={chatting ? -1 : undefined}
        className={cn(
          "flex min-h-0 flex-1 flex-col outline-none",
          chatting ? "overflow-y-auto scrollbar-thin" : "overflow-hidden",
        )}
      >
        <ol className="mt-auto flex flex-col gap-1">
          {entries.map((entry) =>
            entry.kind === "chat" ? (
              <motion.li
                key={entry.key}
                initial={lineEnter(entry.key)}
                animate={logLineIn.animate}
                transition={
                  reducedMotion
                    ? logLineIn.transitionReduced
                    : logLineIn.transition
                }
                data-chat-line
                className={cn(
                  "text-gb-text-bright text-sm leading-5 break-words",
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
              </motion.li>
            ) : (
              <motion.li
                key={entry.key}
                initial={lineEnter(entry.key)}
                animate={logLineIn.animate}
                transition={
                  reducedMotion
                    ? logLineIn.transitionReduced
                    : logLineIn.transition
                }
                className={cn(
                  "text-sm leading-5 break-words",
                  entry.line.accent ?? "text-gb-text",
                  !chatting && "text-shadow-felt",
                )}
              >
                <EventLogLine line={entry.line} cardDb={cardDb} />
              </motion.li>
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
            "pointer-events-auto h-9 w-full shrink-0 rounded-md border border-gb-border-strong bg-transparent px-3 text-sm text-gb-text-bright outline-none transition-colors duration-200 placeholder:text-gb-text-muted",
            "focus:border-gb-accent-amber focus:bg-gb-surface-inset",
          )}
        />
      )}
    </div>
    </TooltipProvider>
  );
}

interface GameEventLogProps
  extends Omit<EventLogProps, "chat" | "lookupInstance"> {
  /** Both players, to name cards that events refer to by instance id. */
  players: readonly (PlayerState | null | undefined)[];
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
  players,
  ...logProps
}: GameEventLogProps) {
  // Fallback start: the first event seen, kept fixed so a compacted log
  // (older events dropped mid-game) never moves the chat window forward.
  const firstEventMs = logProps.events[0]?.timestamp ?? null;
  const [firstSeenMs, setFirstSeenMs] = useState(firstEventMs);
  if (firstSeenMs === null && firstEventMs !== null) setFirstSeenMs(firstEventMs);
  // Instance ids seen in any state so far, so past events keep their card
  // names after those cards move zones (and get new instance ids).
  const [seen, setSeen] = useState(() => ({
    players,
    cardDb: logProps.cardDb,
    ids: rememberInstances(new Map(), players, logProps.cardDb),
  }));
  if (seen.players !== players || seen.cardDb !== logProps.cardDb) {
    setSeen({
      players,
      cardDb: logProps.cardDb,
      ids: rememberInstances(seen.ids, players, logProps.cardDb),
    });
  }
  const seenIds = seen.ids;
  const lookupInstance = useMemo<InstanceCardLookup>(
    () => (instanceId) => seenIds.get(instanceId),
    [seenIds],
  );
  const chat = useGameChat({
    currentUserId: currentUserId ?? "",
    opponentUserId,
    sinceMs: gameStartedAtMs ?? firstSeenMs,
  });
  return <EventLog {...logProps} chat={chat} lookupInstance={lookupInstance} />;
}
