import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  PREGAME_MODE_OPTIONS,
  PregameSettings,
  SOLITAIRE_PREGAME_MODE_OPTIONS,
  UNDO_MODE_OPTIONS,
  UndoSettings,
  undoModeLabel,
} from "./pregame-settings";

function renderSettings(editable: boolean) {
  return renderToStaticMarkup(
    <PregameSettings
      value="HOST_FIRST"
      editable={editable}
      onChange={vi.fn()}
    />,
  );
}

describe("PregameSettings", () => {
  it("renders all four concise choices as a host-editable radio group", () => {
    const markup = renderSettings(true);

    expect(markup.match(/type="radio"/g)).toHaveLength(4);
    for (const option of PREGAME_MODE_OPTIONS) {
      expect(markup).toContain(option.summary);
    }
    expect(markup).toMatch(/checked="" value="HOST_FIRST"/);
    expect(markup).not.toContain("disabled=\"\"");
    expect(markup).not.toContain("Host controlled");
  });

  it("renders plain rows without nested card or divider borders", () => {
    const markup = renderSettings(true);

    expect(markup).not.toContain("border-border");
    expect(markup).not.toContain("divide-border");
    expect(markup).toContain("bg-surface-2");
  });

  it("renders the same selection read-only for guests", () => {
    const markup = renderSettings(false);

    expect(markup.match(/role="radio"/g)).toHaveLength(4);
    expect(markup).toContain("disabled=\"\"");
    expect(markup).toContain("Host controlled");
    expect(markup).toMatch(/checked="" value="HOST_FIRST"/);
  });

  it("renders Side A, Side B, and Random for Solitaire", () => {
    const markup = renderToStaticMarkup(
      <PregameSettings
        mode="SOLITAIRE"
        value="SIDE_B_FIRST"
        editable
        onChange={vi.fn()}
      />,
    );

    expect(markup).toContain("Side to go first");
    expect(markup.match(/type="radio"/g)).toHaveLength(3);
    for (const option of SOLITAIRE_PREGAME_MODE_OPTIONS) {
      expect(markup).toContain(option.summary);
    }
    expect(markup).toMatch(/checked="" value="SIDE_B_FIRST"/);
    for (const option of PREGAME_MODE_OPTIONS) {
      expect(markup).not.toContain(`value="${option.value}"`);
    }
  });
});

describe("UndoSettings (OPT-1179)", () => {
  it("offers both undo modes and shows the guest the host's pick read-only", () => {
    const hostMarkup = renderToStaticMarkup(
      <UndoSettings value="ASK_AFTER_REVEAL" editable onChange={vi.fn()} />,
    );
    expect(hostMarkup.match(/type="radio"/g)).toHaveLength(2);
    for (const option of UNDO_MODE_OPTIONS) {
      expect(hostMarkup).toContain(option.summary);
    }
    expect(hostMarkup).toMatch(/checked="" value="ASK_AFTER_REVEAL"/);
    expect(hostMarkup).not.toContain('disabled=""');

    const guestMarkup = renderToStaticMarkup(
      <UndoSettings value="UNLIMITED" editable={false} onChange={vi.fn()} />,
    );
    expect(guestMarkup).toContain('disabled=""');
    expect(guestMarkup).toMatch(/checked="" value="UNLIMITED"/);
  });

  it("labels a lobby without a stored mode as the default", () => {
    expect(undoModeLabel(undefined)).toBe("Undo until a reveal");
    expect(undoModeLabel("UNLIMITED")).toBe("Unlimited undo");
  });
});
