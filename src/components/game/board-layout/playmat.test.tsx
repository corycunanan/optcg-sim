// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_THEME } from "@/lib/board-theme/starters";
import { Playmat } from "./playmat";

afterEach(cleanup);

const mat = DEFAULT_THEME.config.mat;

describe("Playmat", () => {
  it("carries the colour preset and draws the sea chart under the felt", () => {
    render(<Playmat mat={{ ...mat, color: "oxblood" }} />);
    const element = screen.getByTestId("playmat");
    expect(element.getAttribute("data-playmat")).toBe("oxblood");
    expect(element.querySelector(".gb-playmat-chart")).not.toBeNull();
    expect(element.querySelector(".gb-playmat-felt")).not.toBeNull();
    expect(element.querySelector("img")).toBeNull();
  });

  it("draws the player's image under the felt, without the sea chart", () => {
    render(
      <Playmat
        mat={{ ...mat, mode: "image", zoom: 200, x: 25 }}
        imageUrl="/images/board/great-wave.webp"
      />
    );
    const element = screen.getByTestId("playmat");
    const image = element.querySelector("img")!;
    expect(image.style.width).toBe("200%");
    expect(image.style.left).toBe("-25%");
    expect(element.querySelector(".gb-playmat-chart")).toBeNull();
    expect(element.querySelector(".gb-playmat-felt")).not.toBeNull();
  });
});
