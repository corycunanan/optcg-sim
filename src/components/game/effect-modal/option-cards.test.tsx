// @vitest-environment jsdom
import React from "react";
import { act, create } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { ChoiceOption } from "@/lib/game/choice-options";
import { OptionCards } from "./option-cards";

const options: ChoiceOption[] = [
  { id: "0", emblem: "1", title: "Draw 1 card", disabled: false },
  { id: "1", emblem: "2", title: "Rest", text: "Rest up to 1.", disabled: false },
  {
    id: null,
    emblem: "3",
    title: "K.O.",
    disabled: true,
    reason: "This option can't be chosen right now.",
  },
];

describe("OptionCards (OPT-1094)", () => {
  it("picks an available option and ignores a dimmed one", () => {
    const onPick = vi.fn();
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(
        <OptionCards
          options={options}
          mode="click"
          selectedId={null}
          onPick={onPick}
          top={400}
        />
      );
    });
    const buttons = renderer.root.findAllByType("button");
    expect(buttons).toHaveLength(3);
    act(() => buttons[1].props.onClick());
    act(() => buttons[2].props.onClick());
    expect(onPick.mock.calls).toEqual([["1"]]);
    expect(buttons[2].props["aria-disabled"]).toBe(true);
  });

  it("shows the dimmed option's reason on focus", () => {
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(
        <OptionCards
          options={options}
          mode="click"
          selectedId={null}
          onPick={vi.fn()}
          top={400}
        />
      );
    });
    const tooltip = () => renderer.root.findByProps({ role: "tooltip" });
    expect(tooltip().props.className).toContain("hidden");
    act(() => renderer.root.findAllByType("button")[2].props.onFocus());
    expect(tooltip().props.className).toContain("block");
  });

  it("marks the staged cost option as checked", () => {
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(
        <OptionCards
          options={options}
          mode="select"
          selectedId="1"
          onPick={vi.fn()}
          top={400}
        />
      );
    });
    const radios = renderer.root.findAllByProps({ role: "radio" });
    expect(radios.map((radio) => radio.props["aria-checked"])).toEqual([
      false,
      true,
      false,
    ]);
  });
});
