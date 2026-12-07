// @vitest-environment jsdom

import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlayerState } from "@shared/game-types";
import { MATCH_STAT_FLASH_MS, MatchStats, matchStatValues } from "./match-stats";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const cards = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ instanceId: `c${i}`, cardId: "OP01-001" }));

function player(overrides: Partial<Record<"life" | "hand" | "trash" | "deck", number>> & {
  active?: number;
  rested?: number;
} = {}): PlayerState {
  const don = (state: "ACTIVE" | "RESTED", n: number) =>
    Array.from({ length: n }, (_, i) => ({
      instanceId: `${state}${i}`,
      state,
      attachedTo: null,
    }));
  return {
    life: cards(overrides.life ?? 4),
    hand: cards(overrides.hand ?? 5),
    trash: cards(overrides.trash ?? 2),
    deck: cards(overrides.deck ?? 30),
    donCostArea: [...don("ACTIVE", overrides.active ?? 3), ...don("RESTED", overrides.rested ?? 2)],
  } as unknown as PlayerState;
}

describe("matchStatValues", () => {
  it("counts Life, hand, trash, deck and only active DON!! in the cost area", () => {
    expect(matchStatValues(player())).toEqual({
      life: 4,
      hand: 5,
      trash: 2,
      deck: 30,
      activeDon: 3,
    });
  });
});

describe("MatchStats", () => {
  it("names each row and the column by owner, with no visible header", () => {
    render(<MatchStats player={player()} side="top" owner="opp" />);
    const list = screen.getByRole("list", { name: "Opponent's match stats" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("span")?.textContent)).toEqual([
      "Life: 4",
      "Cards in hand: 5",
      "Trash: 2",
      "Deck: 30",
      "Active DON!!: 3",
    ]);
    expect(list.className).toContain("right-6");
  });

  it("sits in the bottom-right corner for the bottom player", () => {
    render(<MatchStats player={player()} side="bottom" owner="me" />);
    const list = screen.getByRole("list", { name: "Your match stats" });
    expect(list.className).toContain("bottom-6");
  });

  it("turns Life red at 1 or 0", () => {
    const { rerender } = render(
      <MatchStats player={player({ life: 2 })} side="bottom" owner="me" />,
    );
    const life = () => screen.getByTitle("Life");
    expect(life().dataset.low).toBeUndefined();
    rerender(<MatchStats player={player({ life: 1 })} side="bottom" owner="me" />);
    expect(life().dataset.low).toBe("true");
    rerender(<MatchStats player={player({ life: 0 })} side="bottom" owner="me" />);
    expect(life().dataset.low).toBe("true");
  });

  it("flashes a changed number gold, then settles", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <MatchStats player={player()} side="bottom" owner="me" />,
    );
    const trash = () => screen.getByTitle("Trash");
    expect(trash().dataset.flashing).toBeUndefined();

    rerender(<MatchStats player={player({ trash: 3 })} side="bottom" owner="me" />);
    expect(trash().dataset.flashing).toBe("true");
    expect(screen.getByTitle("Deck").dataset.flashing).toBeUndefined();

    act(() => {
      vi.advanceTimersByTime(MATCH_STAT_FLASH_MS);
    });
    expect(trash().dataset.flashing).toBeUndefined();
  });

  it("names spectators' columns by seat, not as yours or the opponent's", () => {
    render(<MatchStats player={player()} side="bottom" owner="me" spectatorSeat={0} />);
    expect(screen.getByRole("list", { name: "Player 1 match stats" })).toBeTruthy();
  });
});
