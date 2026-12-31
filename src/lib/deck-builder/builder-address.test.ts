import { expect, it } from "vitest";
import {
  editDeckAddress,
  newDeckAddress,
  parseBuilderAddress,
  readWaitingCard,
} from "./builder-address";

const parse = (address: string) =>
  parseBuilderAddress(new URL(address, "http://x").pathname);

it("tells a new deck, a saved deck and other pages apart", () => {
  expect(parse(newDeckAddress())).toEqual({ deckId: null });
  expect(parse(editDeckAddress("a b"))).toEqual({ deckId: "a b" });
  expect(parse("/decks")).toBeUndefined();
});

it("carries the waiting card in a new deck's address", () => {
  const waiting = { cardId: "OP01-016", artId: "art-1", deckName: "Red & go" };
  const address = newDeckAddress(waiting);
  expect(parse(address)).toEqual({ deckId: null });
  expect(readWaitingCard(new URL(address, "http://x").searchParams)).toEqual(
    waiting
  );
  expect(readWaitingCard(new URLSearchParams())).toBeUndefined();
});
