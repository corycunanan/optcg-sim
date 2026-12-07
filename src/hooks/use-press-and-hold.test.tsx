// @vitest-environment jsdom
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PRESS_AND_HOLD_MS,
  usePressAndHold,
  type PressAndHoldHandlers,
} from "./use-press-and-hold";

const latest: { current: PressAndHoldHandlers | null } = { current: null };
function Probe({
  onHold,
  sinkRef,
}: {
  onHold: () => void;
  sinkRef: { current: PressAndHoldHandlers | null };
}) {
  const handlers = usePressAndHold(onHold);
  React.useLayoutEffect(() => {
    sinkRef.current = handlers;
  });
  return null;
}

const pointer = (
  overrides: Partial<React.PointerEvent> = {}
): React.PointerEvent =>
  ({
    pointerType: "touch",
    pointerId: 1,
    clientX: 10,
    clientY: 10,
    preventDefault: vi.fn(),
    ...overrides,
  }) as unknown as React.PointerEvent;

const mouseEvent = () =>
  ({
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  }) as unknown as React.MouseEvent & {
    preventDefault: ReturnType<typeof vi.fn>;
    stopPropagation: ReturnType<typeof vi.fn>;
  };

let renderer: ReactTestRenderer | null = null;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
  vi.useRealTimers();
});

function mount(onHold = vi.fn()) {
  act(() => {
    renderer = create(<Probe onHold={onHold} sinkRef={latest} />);
  });
  return onHold;
}

describe("usePressAndHold (OPT-1082)", () => {
  it("fires after a resting touch and swallows the click and context menu that follow", () => {
    const onHold = mount();
    latest.current!.onPointerDown(pointer());
    vi.advanceTimersByTime(PRESS_AND_HOLD_MS - 1);
    expect(onHold).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onHold).toHaveBeenCalledTimes(1);

    const leave = pointer();
    latest.current!.onPointerLeave(leave);
    expect(leave.preventDefault).toHaveBeenCalled();

    const menu = mouseEvent();
    latest.current!.onContextMenuCapture(menu);
    expect(menu.stopPropagation).toHaveBeenCalled();

    latest.current!.onPointerUp(pointer());
    const click = mouseEvent();
    latest.current!.onClickCapture(click);
    expect(click.preventDefault).toHaveBeenCalled();
    expect(click.stopPropagation).toHaveBeenCalled();

    // The next ordinary tap is a click again.
    latest.current!.onPointerDown(pointer());
    latest.current!.onPointerUp(pointer());
    const nextClick = mouseEvent();
    latest.current!.onClickCapture(nextClick);
    expect(nextClick.stopPropagation).not.toHaveBeenCalled();
  });

  it("hides the held touch's moves from document listeners, so no drag starts", () => {
    mount();
    const documentMove = vi.fn();
    document.addEventListener("pointermove", documentMove);
    latest.current!.onPointerDown(pointer());
    vi.advanceTimersByTime(PRESS_AND_HOLD_MS);
    const move = new Event("pointermove", { bubbles: true });
    Object.assign(move, { pointerId: 1 });
    document.body.dispatchEvent(move);
    expect(documentMove).not.toHaveBeenCalled();
    const up = new Event("pointerup", { bubbles: true });
    Object.assign(up, { pointerId: 1 });
    window.dispatchEvent(up);
    vi.advanceTimersByTime(1);
    const later = new Event("pointermove", { bubbles: true });
    Object.assign(later, { pointerId: 1 });
    document.body.dispatchEvent(later);
    expect(documentMove).toHaveBeenCalledTimes(1);
    document.removeEventListener("pointermove", documentMove);
  });

  it("ignores mouse and pen, and a touch that moves or lifts early", () => {
    const onHold = mount();
    latest.current!.onPointerDown(pointer({ pointerType: "mouse" }));
    vi.advanceTimersByTime(PRESS_AND_HOLD_MS);
    latest.current!.onPointerDown(pointer());
    latest.current!.onPointerMove(pointer({ clientX: 30 }));
    vi.advanceTimersByTime(PRESS_AND_HOLD_MS);
    latest.current!.onPointerDown(pointer());
    latest.current!.onPointerUp(pointer());
    vi.advanceTimersByTime(PRESS_AND_HOLD_MS);
    expect(onHold).not.toHaveBeenCalled();
  });
});
