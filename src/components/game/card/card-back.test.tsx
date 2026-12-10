import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardBack } from "./card-back";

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
  it("draws the DON!! mark when no DON!! back is chosen", () => {
    act(() => {
      renderer = create(<CardBack donBack />);
    });
    expect(renderer!.root.findAllByType("img")).toHaveLength(0);
    expect(renderer!.root.findByType("span").children).toEqual(["DON!!"]);
  });

  it("shows the chosen DON!! back image instead of the mark", () => {
    act(() => {
      renderer = create(
        <CardBack donBack sleeveUrl="/images/card-sleeves/Nami.jpg" />,
      );
    });
    expect(renderer!.root.findByType("img").props.src).toBe(
      "/images/card-sleeves/Nami.jpg",
    );
    expect(renderer!.root.findAllByType("span")).toHaveLength(0);
  });
});
