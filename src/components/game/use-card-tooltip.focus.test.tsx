// @vitest-environment jsdom
/**
 * OPT-1115: the card tooltip follows keyboard focus on the slot around the
 * card even when that slot only becomes focusable after the card mounted.
 */
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { CardData } from "@shared/game-types";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CardTooltip } from "./use-card-tooltip";

const data = {
  id: "OP01-001",
  name: "Focus Test Card",
  type: "Character",
  color: ["Red"],
  cost: 1,
  power: 1000,
  counter: null,
  life: null,
  attribute: [],
  types: [],
  effectText: "",
  triggerText: null,
  keywords: {
    rush: false,
    rushCharacter: false,
    doubleAttack: false,
    banish: false,
    blocker: false,
    trigger: false,
    unblockable: false,
  },
} as unknown as CardData;

function Slot({ focusable }: { focusable: boolean }) {
  return (
    <TooltipProvider>
      <div data-testid="slot" tabIndex={focusable ? 0 : undefined}>
        <CardTooltip data={data} cardId={data.id}>
          <span>card face</span>
        </CardTooltip>
      </div>
      <button type="button">elsewhere</button>
    </TooltipProvider>
  );
}

afterEach(cleanup);

describe("card tooltip focus host", () => {
  it("opens on focus of a slot that became focusable after mount", () => {
    const { rerender } = render(<Slot focusable={false} />);
    rerender(<Slot focusable />);
    const slot = screen.getByTestId("slot");
    act(() => slot.focus());
    expect(document.querySelector("[data-radix-popper-content-wrapper]")).not.toBeNull();
    expect(slot.getAttribute("aria-describedby")).toBeTruthy();

    act(() => screen.getByText("elsewhere").focus());
    expect(slot.getAttribute("aria-describedby")).toBeNull();
  });
});
