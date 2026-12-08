import React from "react";
import { act, create } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { DragEndEvent } from "@dnd-kit/core";
import { useBoardDnd } from "./use-board-dnd";

type Dnd = ReturnType<typeof useBoardDnd>;

function mount(onGiveDonDrop: (id: string) => void, onAction = vi.fn()) {
  let captured: Dnd | null = null;
  const capture = (dnd: Dnd) => {
    captured = dnd;
  };
  function Probe({ onHook }: { onHook: (dnd: Dnd) => void }) {
    const dnd = useBoardDnd({}, null, onAction, undefined, undefined, false, onGiveDonDrop);
    React.useEffect(() => onHook(dnd));
    return null;
  }
  act(() => {
    create(<Probe onHook={capture} />);
  });
  if (!captured) throw new Error("hook did not mount");
  return { dnd: captured as Dnd, onAction };
}

function dragEnd(overData: Record<string, unknown> | null): DragEndEvent {
  return {
    active: {
      id: "don-r1",
      data: { current: { type: "give-don", don: { instanceId: "r1", state: "RESTED", attachedTo: null } } },
    },
    over: overData ? { id: "don-target-c1", data: { current: overData } } : null,
  } as unknown as DragEndEvent;
}

describe("useBoardDnd give-DON!! drop (OPT-1121)", () => {
  it("answers the give pick with the recipient it lands on", () => {
    const onGive = vi.fn();
    const { dnd, onAction } = mount(onGive);

    act(() => dnd.handleDragEnd(dragEnd({ type: "don-target", targetInstanceId: "c1" })));

    expect(onGive).toHaveBeenCalledWith("c1");
    expect(onAction).not.toHaveBeenCalled();
  });

  it("sends nothing when the DON!! is dropped off a recipient", () => {
    const onGive = vi.fn();
    const { dnd, onAction } = mount(onGive);

    act(() => dnd.handleDragEnd(dragEnd(null)));
    act(() => dnd.handleDragEnd(dragEnd({ type: "attack-target", targetInstanceId: "o1" })));

    expect(onGive).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();
  });
});
