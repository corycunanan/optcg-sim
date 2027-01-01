// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TurnControls, turnSides } from "./turn-controls";

afterEach(cleanup);

function renderControls(isMyTurn: boolean) {
  render(
    <TurnControls
      sides={turnSides({ spectator: false, isMyTurn, activePlayerIndex: 0, bottomPlayerIndex: 0 })}
      turnNumber={5}
      phase="MAIN"
      battleSubPhase={null}
      canEndPhase={isMyTurn}
      activePrompt={null}
      rejectionReason={null}
      onAction={vi.fn()}
    />,
  );
}

describe("TurnControls", () => {
  it("shows your turn, the phase and the End button in your Main Phase", () => {
    renderControls(true);
    expect(screen.getByTestId("turn-badge").textContent).toBe("Your turn");
    expect(screen.getByTestId("turn-number").textContent).toBe("Turn 5");
    expect(screen.getByTestId("turn-phase").textContent).toBe("MAIN PHASE");
    expect(screen.getByRole("button", { name: /End MAIN/ })).toBeTruthy();
  });

  it("names the opponent's turn and offers no End button", () => {
    renderControls(false);
    expect(screen.getByTestId("turn-badge").getAttribute("data-side")).toBe("opponent");
    expect(screen.queryByRole("button", { name: /End/ })).toBeNull();
  });
});
