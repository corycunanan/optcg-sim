// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CardArtMenu } from "./card-art-menu";

afterEach(cleanup);

const props = {
  cardName: "Nami",
  baseImageUrl: "/nami.png",
  variants: [{ id: "a", label: "Alternate", imageUrl: "/alt.png" }],
};

it("offers the original art and every variant", async () => {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  const onSelect = vi.fn();
  render(<CardArtMenu {...props} selectedUrl="/alt.png" onSelect={onSelect} />);
  await user.click(
    screen.getByRole("button", { name: "Art 2/2 of Nami: Alternate" })
  );
  const alternate = screen.getByRole("menuitemradio", { name: "Alternate" });
  expect(alternate.getAttribute("aria-checked")).toBe("true");
  await user.click(screen.getByRole("menuitemradio", { name: "Original" }));
  expect(onSelect).toHaveBeenCalledWith(null);
});

it("is absent for a card with one art", () => {
  render(
    <CardArtMenu
      {...props}
      variants={[]}
      selectedUrl={null}
      onSelect={vi.fn()}
    />
  );
  expect(screen.queryByRole("button")).toBeNull();
});
