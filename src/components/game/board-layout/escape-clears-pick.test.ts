// @vitest-environment jsdom
/** OPT-1115: Escape clears a staged pick only when nothing else owns it. */
import { afterEach, describe, expect, it } from "vitest";
import { escapeClearsPick } from "./use-in-place-target-selection";

function key(target: Element, init: Partial<{ key: string; defaultPrevented: boolean }> = {}) {
  return { key: init.key ?? "Escape", defaultPrevented: init.defaultPrevented ?? false, target };
}

describe("escapeClearsPick", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("clears on a plain Escape", () => {
    expect(escapeClearsPick(key(document.body))).toBe(true);
  });

  it("ignores other keys and handled Escapes", () => {
    expect(escapeClearsPick(key(document.body, { key: "Enter" }))).toBe(false);
    expect(escapeClearsPick(key(document.body, { defaultPrevented: true }))).toBe(false);
  });

  it("leaves Escape to text entry", () => {
    const input = document.createElement("input");
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    const inner = document.createElement("span");
    editor.append(inner);
    document.body.append(input, editor);
    expect(escapeClearsPick(key(input))).toBe(false);
    expect(escapeClearsPick(key(inner))).toBe(false);
  });

  it("lets an open tooltip or menu take the Escape first", () => {
    const tooltip = document.createElement("div");
    tooltip.setAttribute("data-radix-popper-content-wrapper", "");
    document.body.append(tooltip);
    expect(escapeClearsPick(key(document.body))).toBe(false);
    tooltip.remove();
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.append(menu);
    expect(escapeClearsPick(key(document.body))).toBe(false);
  });
});
