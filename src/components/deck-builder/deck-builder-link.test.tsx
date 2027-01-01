// @vitest-environment jsdom

import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { editDeckAddress } from "@/lib/deck-builder/builder-address";
import { DeckBuilderLink } from "./deck-builder-link";

beforeEach(() => {
  window.history.replaceState(null, "", "/decks/deck-1");
  render(
    <DeckBuilderLink href={editDeckAddress("deck-1")}>Edit</DeckBuilderLink>
  );
});

afterEach(cleanup);

function click(init?: MouseEventInit) {
  const link = screen.getByRole("link", { name: "Edit" });
  const event = createEvent.click(link, init);
  // jsdom can't follow a link the component leaves alone.
  link.parentElement!.addEventListener("click", (e) => e.preventDefault(), {
    once: true,
  });
  fireEvent(link, event);
}

it("opens the builder over the page it is on", () => {
  const before = window.history.length;
  click();
  expect(window.location.pathname).toBe("/decks/deck-1/edit");
  expect(window.history.length).toBe(before + 1);
});

it("leaves a click for a new tab to the browser", () => {
  click({ metaKey: true });
  expect(window.location.pathname).toBe("/decks/deck-1");
});
