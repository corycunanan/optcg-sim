import { expect, it } from "vitest";
import { parseDeckList } from "./parser";

const read = (line: string) => {
  const [first] = parseDeckList(line);
  return first && [first.cardId, first.quantity, first.error];
};

it.each([
  ["4x OP01-004", ["OP01-004", 4, null]],
  ["4 OP01-004", ["OP01-004", 4, null]],
  ["3 Nami (OP01-016)", ["OP01-016", 3, null]],
  ["OP01-004", ["OP01-004", 1, null]],
  ["Leader: OP01-001", ["OP01-001", 1, null]],
  ["2x P-001", ["P-001", 2, null]],
  ["2 Luffy (P-001)", ["P-001", 2, null]],
  ["4 Nami", [null, 0, "No card ID found"]],
  ["60x OP01-004", ["OP01-004", 60, "Invalid quantity: 60 (must be 1-50)"]],
])("reads %s", (line, expected) => {
  expect(read(line)).toEqual(expected);
});

it("skips section headers and comments, and keeps line numbers", () => {
  expect(
    parseDeckList("Characters (40)\n// mine\n\n4x OP01-004").map((l) => l.line)
  ).toEqual([4]);
});
