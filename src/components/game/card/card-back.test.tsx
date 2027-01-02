import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardBack, DEFAULT_DON_BACK_IMG } from "./card-back";

let renderer: ReactTestRenderer | null = null;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
  vi.unstubAllGlobals();
});

describe("CardBack DON!! back", () => {
  it("shows the default DON!! back when none is chosen", () => {
    act(() => {
      renderer = create(<CardBack donBack />);
    });
    expect(renderer!.root.findByType("img").props.src).toBe(
      DEFAULT_DON_BACK_IMG,
    );
  });

  it("shows the chosen DON!! back image instead of the default", () => {
    act(() => {
      renderer = create(
        <CardBack donBack sleeveUrl="/images/card-sleeves/Nami.jpg" />,
      );
    });
    expect(renderer!.root.findByType("img").props.src).toBe(
      "/images/card-sleeves/Nami.jpg",
    );
  });
});
