// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_THEME } from "@/lib/board-theme/starters";

const library = vi.hoisted(() => ({
  saveTheme: vi.fn(),
  deleteTheme: vi.fn(),
  setActiveTheme: vi.fn(),
}));
vi.mock("@/hooks/use-theme-library", () => library);
vi.mock("./board-preview", () => ({ BoardPreview: () => null }));

import { ThemeBuilder } from "./theme-builder";

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("ThemeBuilder", () => {
  it("opens a new theme on the textures, with a footer after a pick", () => {
    render(
      <ThemeBuilder
        target={{ theme: null, isActive: false }}
        onClose={vi.fn()}
      />
    );
    expect(screen.queryByText("Advanced settings")).toBeNull();

    click("Dry grass");
    // Still on the grid, now with the two actions.
    expect(screen.getByRole("button", { name: "Dry grass" })).toBeTruthy();
    click("Advanced settings");
    expect(screen.getByText("Reset adjustments")).toBeTruthy();
    click("Change texture");
    expect(screen.getByRole("button", { name: "Dry grass" })).toBeTruthy();
  });

  it("saves a changed starter theme as the player's own copy", async () => {
    library.saveTheme.mockResolvedValue({ id: "copy" });
    const onClose = vi.fn();
    render(
      <ThemeBuilder
        target={{ theme: DEFAULT_THEME, isActive: true }}
        onClose={onClose}
      />
    );
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Brightness", { exact: false }), {
      target: { value: "120" },
    });
    click("Save");
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(library.saveTheme).toHaveBeenCalledWith(
      expect.objectContaining({ id: null, name: "Ship deck copy" })
    );
    expect(library.setActiveTheme).toHaveBeenCalledWith("copy");
  });
});
