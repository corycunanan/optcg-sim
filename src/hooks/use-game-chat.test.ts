import { describe, expect, it } from "vitest";
import { mergeGameChatMessages } from "./use-game-chat";

const message = (id: string, ms: number) => ({
  id,
  body: id,
  createdAt: new Date(ms).toISOString(),
  fromUserId: "u",
  readAt: null,
});

describe("mergeGameChatMessages", () => {
  it("drops messages from before the game and duplicates", () => {
    const current = [message("b", 2_000)];
    const merged = mergeGameChatMessages(
      current,
      [message("a", 500), message("b", 2_000), message("c", 1_500)],
      1_000,
    );
    expect(merged.map((m) => m.id)).toEqual(["c", "b"]);
  });

  it("returns the same list when nothing is new", () => {
    const current = [message("a", 2_000)];
    expect(mergeGameChatMessages(current, [message("a", 2_000)], 0)).toBe(
      current,
    );
  });
});
