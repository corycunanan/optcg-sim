// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InterruptionDialog } from "./interruption-dialog";

afterEach(cleanup);

function renderDialog() {
  const onConfirm = vi.fn();
  const onBack = vi.fn();
  render(
    <div>
      <button type="button">outside</button>
      <InterruptionDialog
        eyebrow="Game rule · Character area full"
        question="Trash Nami to play Jinbe?"
        onConfirm={onConfirm}
        onBack={onBack}
      />
    </div>,
  );
  return { onConfirm, onBack };
}

describe("InterruptionDialog (Prompt Spec §2)", () => {
  it("asks one question with Back then Confirm, and focuses Confirm", () => {
    renderDialog();
    const dialog = screen.getByRole("alertdialog", { name: "Trash Nami to play Jinbe?" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const buttons = Array.from(dialog.querySelectorAll("button")).map((b) => b.textContent);
    expect(buttons).toEqual(["Back", "Confirm"]);
    expect(document.activeElement?.textContent).toBe("Confirm");
  });

  it("Confirm and Back call their handlers", () => {
    const { onConfirm, onBack } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("Escape is Back", () => {
    const { onBack, onConfirm } = renderDialog();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("traps Tab inside the dialog", () => {
    renderDialog();
    const dialog = screen.getByRole("alertdialog");
    const confirm = screen.getByRole("button", { name: "Confirm" });
    const back = screen.getByRole("button", { name: "Back" });
    confirm.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(back);
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);
  });
});
