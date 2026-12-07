// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CardDb, GameEvent, PlayerState } from "@shared/game-types";
import { GameEventLog, rememberInstances } from "./event-log";

vi.mock("@/hooks/use-game-chat", () => ({ useGameChat: () => null }));

afterEach(cleanup);

const cardDb = {
  "OP01-001": { name: "Roronoa Zoro" },
  "OP01-025": { name: "Nami" },
} as unknown as CardDb;

const player = (
  leaderInstance: string,
  characters: { instanceId: string; cardId: string }[],
  trash: { instanceId: string; cardId: string }[] = [],
) =>
  ({
    leader: { instanceId: leaderInstance, cardId: "OP01-001" },
    stage: null,
    characters,
    hand: [],
    trash,
    life: [],
  }) as unknown as PlayerState;

const attack = {
  type: "ATTACK_DECLARED",
  playerIndex: 0,
  timestamp: 1_000,
  payload: { attackerInstanceId: "leader-a", targetInstanceId: "nami-field" },
} as unknown as GameEvent;

describe("rememberInstances", () => {
  it("keeps ids from earlier states next to the current ones", () => {
    const before = rememberInstances(
      new Map(),
      [player("leader-a", [{ instanceId: "nami-field", cardId: "OP01-025" }])],
      cardDb,
    );
    const after = rememberInstances(
      before,
      [player("leader-a", [], [{ instanceId: "nami-trash", cardId: "OP01-025" }])],
      cardDb,
    );
    expect(after.get("nami-field")).toBe("OP01-025");
    expect(after.get("nami-trash")).toBe("OP01-025");
  });
});

describe("GameEventLog", () => {
  it("still names an attack's target after the target moved to the trash", () => {
    const props = {
      currentUserId: null,
      opponentUserId: null,
      cardDb,
      myIndex: 0 as const,
      events: [attack],
    };
    const { rerender } = render(
      <GameEventLog
        {...props}
        players={[player("leader-a", [{ instanceId: "nami-field", cardId: "OP01-025" }])]}
      />,
    );
    rerender(
      <GameEventLog
        {...props}
        players={[player("leader-a", [], [{ instanceId: "nami-trash", cardId: "OP01-025" }])]}
      />,
    );
    expect(screen.getByRole("log").textContent).toContain("Roronoa Zoro attacked Nami");
  });
});
