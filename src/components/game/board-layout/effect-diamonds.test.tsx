// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BoardEffectSummary, CardDb, PlayerState } from "@shared/game-types";
import { PRESS_AND_HOLD_MS } from "@/hooks/use-press-and-hold";
import {
  diamondPosition,
  durationForViewer,
  EffectDiamonds,
  effectsForSide,
  iconForEffect,
  originForViewer,
} from "./effect-diamonds";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const cardDb = {
  "ST01-001": { name: "Monkey.D.Luffy" },
  "OP01-025": { name: "Roronoa Zoro" },
  "OP01-060": { name: "Donquixote Doflamingo" },
} as unknown as CardDb;

const me = {
  leader: { instanceId: "leader-0", cardId: "ST01-001" },
  characters: [{ instanceId: "zoro-0", cardId: "OP01-025" }, null, null, null, null],
  stage: null,
} as unknown as PlayerState;

function effect(overrides: Partial<BoardEffectSummary> = {}): BoardEffectSummary {
  return {
    id: "fx-1",
    kind: "POWER_UP",
    polarity: "BUFF",
    side: 0,
    affectedInstanceIds: ["leader-0", "zoro-0"],
    wholeSide: false,
    label: "+1000 power",
    amount: 1000,
    duration: { kind: "THIS_TURN", label: "This turn" },
    source: {
      instanceId: "leader-0",
      cardId: "ST01-001",
      originLabel: "Leader effect",
      controller: 0,
    },
    ...overrides,
  };
}

describe("diamondPosition", () => {
  it("nests rows: 3 per row, odd rows shifted half a step right and down", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(diamondPosition)).toEqual([
      { left: 0, top: 0 },
      { left: 72, top: 0 },
      { left: 144, top: 0 },
      { left: 36, top: 36 },
      { left: 108, top: 36 },
      { left: 180, top: 36 },
      { left: 0, top: 72 },
    ]);
  });
});

describe("effect helpers", () => {
  it("keeps only the given side's effects", () => {
    const list = [effect({ id: "a" }), effect({ id: "b", side: 1 })];
    expect(effectsForSide(list, 0).map((e) => e.id)).toEqual(["a"]);
    expect(effectsForSide(undefined, 0)).toEqual([]);
  });

  it("rewords durations for the player who does not control the effect", () => {
    expect(durationForViewer("Until the end of your opponent's next turn", 1, 0)).toBe(
      "Until the end of your next turn",
    );
    expect(durationForViewer("Until the end of your next turn", 1, 0)).toBe(
      "Until the end of your opponent's next turn",
    );
    expect(durationForViewer("Until the end of your next turn", 0, 0)).toBe(
      "Until the end of your next turn",
    );
  });

  it("names the opponent as the origin of their effects", () => {
    expect(originForViewer("Leader effect", 1, 0)).toBe("Opponent's Leader effect");
    expect(originForViewer("Leader effect", 0, 0)).toBe("Leader effect");
  });

  it("picks the Rush icon for a granted Rush", () => {
    expect(iconForEffect(effect({ kind: "KEYWORD_GRANTED", keyword: "Rush" }))).toBe("rush");
    expect(iconForEffect(effect({ kind: "KEYWORD_GRANTED", keyword: "Blocker" }))).toBe("keyword");
    expect(iconForEffect(effect({ kind: "CANNOT_ATTACK", polarity: "DEBUFF" }))).toBe("noAttack");
  });
});

describe("EffectDiamonds", () => {
  it("draws one diamond per effect on the viewer's side, labelled buff or debuff", () => {
    render(
      <EffectDiamonds
        effects={[
          effect({ id: "a" }),
          effect({ id: "b", kind: "POWER_DOWN", polarity: "DEBUFF", label: "-2000 power" }),
          effect({ id: "c", side: 1 }),
        ]}
        side={0}
        viewer={0}
        player={me}
        cardDb={cardDb}
      />,
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Buff: +1000 power",
      "Debuff: -2000 power",
    ]);
  });

  it("renders nothing when the side has no effects", () => {
    const { container } = render(
      <EffectDiamonds effects={[]} side={0} viewer={0} player={me} cardDb={cardDb} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("opens the tooltip on keyboard focus with cards, duration and source", async () => {
    render(
      <EffectDiamonds
        effects={[
          effect({
            kind: "CANNOT_ATTACK",
            polarity: "DEBUFF",
            label: "Can't attack",
            affectedInstanceIds: ["zoro-0"],
            duration: { kind: "UNTIL_END_OF_OPPONENT_NEXT_TURN", label: "Until the end of your opponent's next turn" },
            source: { instanceId: "opp-leader", cardId: "OP01-060", originLabel: "Leader effect", controller: 1 },
          }),
        ]}
        side={0}
        viewer={0}
        player={me}
        cardDb={cardDb}
      />,
    );
    await act(async () => {
      screen.getByRole("button").focus();
    });
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent).toContain("Can't attack");
    expect(tooltip.textContent).toContain("Debuff");
    expect(tooltip.textContent).toContain("Roronoa Zoro");
    expect(tooltip.textContent).toContain("Until the end of your next turn");
    expect(tooltip.textContent).toContain("Donquixote Doflamingo");
    expect(tooltip.textContent).toContain("Opponent's Leader effect");
  });

  it("opens the tooltip on press-and-hold", async () => {
    vi.useFakeTimers();
    render(
      <EffectDiamonds effects={[effect()]} side={0} viewer={0} player={me} cardDb={cardDb} />,
    );
    const button = screen.getByRole("button");
    fireEvent.pointerDown(button, { pointerType: "touch", pointerId: 1, clientX: 5, clientY: 5 });
    await act(async () => {
      vi.advanceTimersByTime(PRESS_AND_HOLD_MS + 10);
    });
    expect(screen.getAllByText("Monkey.D.Luffy, Roronoa Zoro").length).toBeGreaterThan(0);
  });

  it("says who a whole-side restriction applies to", async () => {
    render(
      <EffectDiamonds
        effects={[effect({ kind: "CANNOT_DRAW", polarity: "DEBUFF", wholeSide: true, affectedInstanceIds: [], label: "Can't draw" })]}
        side={0}
        viewer={0}
        player={me}
        cardDb={cardDb}
      />,
    );
    await act(async () => {
      screen.getByRole("button").focus();
    });
    expect((await screen.findByRole("tooltip")).textContent).toContain("You");
  });

  it("names the side by seat for spectators", () => {
    render(
      <EffectDiamonds effects={[effect()]} side={0} viewer={0} player={me} cardDb={cardDb} spectator />,
    );
    expect(screen.getByRole("list", { name: "Effects on Player 1's side" })).toBeTruthy();
  });
});
