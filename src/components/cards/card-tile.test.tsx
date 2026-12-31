// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PRESS_AND_HOLD_MS } from "@/hooks/use-press-and-hold";
import { toTooltipCard } from "@/lib/cards/tooltip-card";
import { CardTile, CardTileControl, type CardTileProps } from "./card-tile";

const tooltip = toTooltipCard({
  id: "OP01-016",
  name: "Nami",
  type: "Character",
  color: ["Red"],
  cost: 1,
  power: 2000,
  counter: 1000,
  life: null,
  attribute: ["Special"],
  traits: ["Straw Hat Crew"],
  effectText: "[On Play] Look at 5 cards.",
  triggerText: null,
  imageUrl: "/nami.png",
});

function tile(props: Partial<CardTileProps> = {}) {
  return (
    <TooltipProvider>
      <CardTile
        name="Nami"
        cardId="OP01-016"
        imageUrl="/nami.png"
        tooltip={tooltip}
        onActivate={() => {}}
        bottomControl={<CardTileControl>Add to deck</CardTileControl>}
        {...props}
      />
    </TooltipProvider>
  );
}

const art = () => screen.getByRole("button", { name: /^Nami, OP01-016/ });
const tooltipBody = () => document.querySelector("[data-card-tooltip]");

function wait(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

/** Focus as the keyboard gives it. jsdom only starts following focus once
 *  something has asked for `:focus-visible`. */
async function tabTo(element: HTMLElement) {
  document.body.matches(":focus-visible");
  await act(() => userEvent.tab());
  expect(document.activeElement).toBe(element);
}

/** jsdom has no PointerEvent, so give the mouse event the fields Radix reads. */
function pointer(type: string, target: Element, pointerType: string) {
  const event = new MouseEvent(type, { bubbles: true });
  Object.assign(event, { pointerType, pointerId: 1 });
  fireEvent(target, event);
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CardTile", () => {
  it("names the art by card and ID, and keeps the controls outside it", () => {
    const onActivate = vi.fn();
    render(tile({ onActivate, dimmedReason: "breaks a deck rule" }));

    const button = screen.getByRole("button", {
      name: "Nami, OP01-016, breaks a deck rule",
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to deck" }));
    expect(onActivate).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(onActivate).toHaveBeenCalledOnce();
  });

  it("describes the art with the tooltip on keyboard focus", async () => {
    render(tile());
    await tabTo(art());

    expect(tooltipBody()).not.toBeNull();
    const id = art().getAttribute("aria-describedby");
    expect(document.getElementById(id ?? "")?.textContent).toContain(
      "Look at 5 cards."
    );
    act(() => art().blur());
    expect(art().getAttribute("aria-describedby")).toBeNull();
  });

  it("hides the tooltip while a menu is open or the card is face down", async () => {
    const { rerender } = render(tile());
    await tabTo(art());
    expect(tooltipBody()).not.toBeNull();

    rerender(tile({ menuOpen: true }));
    expect(tooltipBody()).toBeNull();
    rerender(tile());
    expect(tooltipBody()).not.toBeNull();
    rerender(tile({ faceDown: true, back: {} }));
    expect(tooltipBody()).toBeNull();
  });

  it("opens the tooltip on press and hold without also clicking", () => {
    vi.useFakeTimers();
    const onActivate = vi.fn();
    render(tile({ onActivate }));

    pointer("pointerdown", art(), "touch");
    wait(PRESS_AND_HOLD_MS);
    expect(tooltipBody()).not.toBeNull();
    pointer("pointerup", art(), "touch");
    fireEvent.click(art());
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("drops its controls and count while face down", () => {
    const { rerender } = render(tile({ copies: 3, back: {} }));
    expect(screen.getByText("3")).toBeDefined();

    rerender(tile({ copies: 3, back: {}, faceDown: true }));
    expect(screen.queryByText("3")).toBeNull();
    expect(screen.queryByText("Add to deck")).toBeNull();
  });

  it("shows the deck page's count only from two copies", () => {
    const { rerender } = render(tile({ copies: 1, copiesStyle: "times" }));
    expect(screen.queryByText(/×/)).toBeNull();

    rerender(tile({ copies: 4, copiesStyle: "times" }));
    expect(screen.getByText(/×4/)).toBeDefined();
  });

  it("falls back to the name and ID when the image fails", () => {
    const { container } = render(tile({ tooltip: null }));
    const image = container.querySelector("img");
    if (!image) throw new Error("no image");
    fireEvent.error(image);

    expect(screen.getByText("Nami")).toBeDefined();
    expect(screen.getByText("OP01-016")).toBeDefined();
  });

  it("shows art that finished loading before React attached", () => {
    const complete = vi
      .spyOn(HTMLImageElement.prototype, "complete", "get")
      .mockReturnValue(true);
    const width = vi
      .spyOn(HTMLImageElement.prototype, "naturalWidth", "get")
      .mockReturnValue(600);
    const { container } = render(tile());

    expect(container.querySelector("img")?.className).not.toContain(
      "opacity-0"
    );
    complete.mockRestore();
    width.mockRestore();
  });

  it("still takes keyboard focus, for its tooltip, when clicking does nothing", async () => {
    render(tile({ onActivate: undefined }));
    const image = screen.getByRole("img", { name: "Nami, OP01-016" });
    await tabTo(image);
  });
});
