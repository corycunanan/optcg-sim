// @vitest-environment jsdom

import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { OptionList, type OptionListProps } from "./option-list";

const OPTIONS = ["Admiral", "Navy", "Navy SWORD", "Supernovas"].map(
  (value) => ({ value, label: value })
);

function Harness(props: Partial<OptionListProps>) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <OptionList
      label="Trait"
      options={OPTIONS}
      selected={selected}
      onChange={setSelected}
      {...props}
    />
  );
}

const rows = () =>
  screen
    .getAllByRole("option")
    .map(
      (row) =>
        `${row.getAttribute("aria-checked") === "true" ? "✓ " : ""}${row.textContent}`
    );

afterEach(cleanup);

describe("OptionList", () => {
  it("picks with the arrow keys from the list itself", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.tab();
    await user.keyboard("{ArrowDown} {ArrowDown}{Enter}{Enter}");
    expect(rows()).toEqual(["Admiral", "✓ Navy", "Navy SWORD", "Supernovas"]);
  });

  it("moves picks to the top of a panel only when its text changes", async () => {
    const user = userEvent.setup();
    render(<Harness variant="panel" searchLabel="Find a trait" />);
    await user.click(screen.getByRole("option", { name: "Supernovas" }));
    expect(rows()).toEqual(["Admiral", "Navy", "Navy SWORD", "✓ Supernovas"]);

    await user.type(screen.getByRole("combobox"), "nav{Enter}");
    expect(rows()).toEqual(["✓ Navy", "Navy SWORD"]);
    await user.keyboard("{Escape}");
    expect(rows()).toEqual(["✓ Navy", "✓ Supernovas", "Admiral", "Navy SWORD"]);
  });

  it("says so when nothing matches", async () => {
    const user = userEvent.setup();
    render(<Harness searchLabel="Find a trait" />);
    await user.type(screen.getByRole("combobox"), "zzz{Enter}");
    expect(screen.getByRole("status").textContent).toBe("No matches");
  });
});
