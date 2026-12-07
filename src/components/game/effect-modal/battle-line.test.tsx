// @vitest-environment jsdom
import React from "react";
import { act, create } from "react-test-renderer";
import { describe, expect, it } from "vitest";
import type { BattleLineModel } from "@/lib/game/battle-line";
import { BattleLine } from "./battle-line";

const model: BattleLineModel = {
  attacker: {
    instanceId: "atk",
    name: "Zoro",
    basePower: 5000,
    power: 7000,
    changes: [{ source: "DON!!", value: "+2,000" }],
    total: "Total: +2,000",
  },
  target: {
    instanceId: "tgt",
    name: "Nami",
    basePower: 5000,
    power: 3000,
    changes: [{ source: "OP02-010", value: "-2,000" }],
    total: "Total: -2,000",
  },
  outcome: { text: "Nami is K.O.'d", tone: "harm" },
};

function render(value: BattleLineModel) {
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(<BattleLine model={value} />);
  });
  return renderer;
}

function text(node: { children: unknown[] }): string {
  return node.children
    .map((child) =>
      typeof child === "string" ? child : text(child as { children: unknown[] }),
    )
    .join("");
}

describe("BattleLine (OPT-1102)", () => {
  it("marks changed powers and ends with the outcome badge", () => {
    const renderer = render(model);
    const attacker = renderer.root.findByProps({ "data-testid": "battle-line-attacker" });
    const target = renderer.root.findByProps({ "data-testid": "battle-line-target" });
    expect(text(attacker)).toBe("Zoro▲ 7,000");
    expect(text(target)).toBe("Nami▼ 3,000");
    expect(attacker.props["aria-label"]).toBe(
      "Attacker: Zoro, 7,000 power, raised. Power modifiers",
    );
    const badge = renderer.root.findByProps({ "data-testid": "battle-outcome" });
    expect(text(badge)).toBe("Nami is K.O.'d");
    expect(badge.props["data-tone"]).toBe("harm");
  });

  it("shows no badge when the viewer gets none", () => {
    const renderer = render({ ...model, outcome: null });
    expect(renderer.root.findAllByProps({ "data-testid": "battle-outcome" })).toHaveLength(0);
  });

  it("opens the power modifiers from a fighter's name and power", () => {
    const renderer = render(model);
    const trigger = renderer.root.findByProps({ "data-testid": "battle-line-target" });
    expect(trigger.type).toBe("button");
    expect(trigger.props.onPointerDown).toBeTypeOf("function");
  });

  it("shows plain text with no tooltip when the modifiers are unknown", () => {
    const renderer = render({
      ...model,
      target: { ...model.target, changes: null, total: null },
    });
    const target = renderer.root.findByProps({ "data-testid": "battle-line-target" });
    expect(target.type).toBe("span");
    expect(target.props.onPointerDown).toBeUndefined();
  });
});
