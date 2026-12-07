// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardDb, GameEvent } from "@shared/game-types";
import type { GameChat } from "@/hooks/use-game-chat";
import { buildLogEntries, EventLog } from "./event-log";

afterEach(cleanup);

const cardDb = { "OP01-029": { name: "Radical Beam!!" } } as unknown as CardDb;

const drawn = (timestamp: number, playerIndex: 0 | 1 = 0): GameEvent =>
  ({ type: "CARD_DRAWN", playerIndex, timestamp, payload: {} }) as GameEvent;

const message = (id: string, ms: number, fromUserId: string) => ({
  id,
  body: `msg ${id}`,
  createdAt: new Date(ms).toISOString(),
  fromUserId,
  readAt: null,
});

function makeChat(overrides: Partial<GameChat> = {}): GameChat {
  return {
    messages: [],
    currentUserId: "me",
    sending: false,
    send: vi.fn(async () => true),
    ...overrides,
  };
}

describe("buildLogEntries", () => {
  it("interleaves chat with game events by time, newest last", () => {
    const entries = buildLogEntries(
      [drawn(1_000), drawn(3_000, 1)],
      cardDb,
      0,
      [message("a", 2_000, "opp"), message("b", 4_000, "me")],
      "me",
    );
    expect(entries.map((e) => (e.kind === "chat" ? e.body : e.text))).toEqual([
      "You drew a card",
      "msg a",
      "Opponent drew a card",
      "msg b",
    ]);
    expect(entries[1]).toMatchObject({ kind: "chat", fromSelf: false });
    expect(entries[3]).toMatchObject({ kind: "chat", fromSelf: true });
  });

  it("keeps only the newest 100 lines", () => {
    const events = Array.from({ length: 120 }, (_, i) => drawn(i));
    const entries = buildLogEntries(events, cardDb, 0);
    expect(entries).toHaveLength(100);
    expect(entries[0].key).toBe("event-20");
  });
});

describe("EventLog chat", () => {
  it("has no label and no chat input for spectators", () => {
    render(<EventLog events={[drawn(1)]} cardDb={cardDb} myIndex={null} />);
    expect(screen.queryByText(/event log/i)).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("log", { name: "Game log" })).toBeTruthy();
  });

  it("shows the sender as You or Opponent", () => {
    render(
      <EventLog
        events={[]}
        cardDb={cardDb}
        myIndex={0}
        chat={makeChat({
          messages: [message("a", 1, "me"), message("b", 2, "opp")],
        })}
      />,
    );
    expect(screen.getByText("You").className).toContain("text-gb-chat-self");
    expect(screen.getByText("Opponent").className).toContain(
      "text-gb-chat-opponent",
    );
  });

  it("Enter anywhere opens chat and brings in the panel", () => {
    const { container } = render(
      <EventLog events={[]} cardDb={cardDb} myIndex={0} chat={makeChat()} />,
    );
    const input = screen.getByRole("textbox", { name: "Chat with your opponent" });
    const panel = container.firstElementChild as HTMLElement;
    expect(panel.dataset.chatting).toBeUndefined();

    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(document.activeElement).toBe(input);
    expect(panel.dataset.chatting).toBe("true");

    fireEvent.keyDown(input, { key: "Escape" });
    expect(document.activeElement).not.toBe(input);
    expect(panel.dataset.chatting).toBeUndefined();
  });

  it("never takes Enter while a prompt owns it", () => {
    render(
      <EventLog
        events={[]}
        cardDb={cardDb}
        myIndex={0}
        chat={makeChat()}
        enterReserved
      />,
    );
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(document.activeElement).not.toBe(screen.getByRole("textbox"));
  });

  it("leaves Enter alone on focused buttons and handled events", () => {
    render(
      <>
        <button type="button">Confirm</button>
        <EventLog events={[]} cardDb={cardDb} myIndex={0} chat={makeChat()} />
      </>,
    );
    const button = screen.getByRole("button", { name: "Confirm" });
    button.focus();
    fireEvent.keyDown(button, { key: "Enter" });
    expect(document.activeElement).toBe(button);

    const handled = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    handled.preventDefault();
    document.body.dispatchEvent(handled);
    expect(document.activeElement).toBe(button);
  });

  it("Enter sends the draft and clears it once stored", async () => {
    const chat = makeChat();
    render(<EventLog events={[]} cardDb={cardDb} myIndex={0} chat={chat} />);
    const input = screen.getByRole("textbox") as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: "  gl hf " } });
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });
    expect(chat.send).toHaveBeenCalledWith("gl hf");
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
  });

  it("Enter on an empty draft leaves chat", () => {
    render(
      <EventLog events={[]} cardDb={cardDb} myIndex={0} chat={makeChat()} />,
    );
    const input = screen.getByRole("textbox");
    input.focus();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(document.activeElement).not.toBe(input);
  });
});

describe("EventLog scrolling", () => {
  it("follows the newest line once the log is at its cap", () => {
    const events = Array.from({ length: 100 }, (_, i) => drawn(i));
    const { container, rerender } = render(
      <EventLog events={events} cardDb={cardDb} myIndex={0} chat={makeChat()} />,
    );
    const log = container.querySelector("[role='log']") as HTMLElement;
    Object.defineProperty(log, "scrollHeight", { configurable: true, value: 900 });
    log.scrollTop = 0;
    rerender(
      <EventLog
        events={[...events, drawn(100)]}
        cardDb={cardDb}
        myIndex={0}
        chat={makeChat()}
      />,
    );
    expect(log.scrollTop).toBe(900);
  });
});
