// @vitest-environment jsdom

import { useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardSearchBar } from "./card-search-bar";

const OPTIONS = ["ST-31", "OP-02", "OP-01", "OP-10"].map((setLabel) => ({
  setLabel,
  setName: `Name of ${setLabel}`,
}));

const input = () => screen.getByRole<HTMLInputElement>("textbox");
const type = (text: string) =>
  fireEvent.change(input(), { target: { value: text } });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const pressSearch = () =>
  fireEvent.click(screen.getByRole("button", { name: "Search" }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CardSearchBar", () => {
  it("searches once typing pauses, and only from 3 characters", () => {
    const onSearch = vi.fn();
    render(<CardSearchBar value="" onSearch={onSearch} />);

    type("na");
    wait(1000);
    expect(onSearch).not.toHaveBeenCalled();
    type("nam");
    wait(200);
    type(" nami ");
    wait(299);
    expect(onSearch).not.toHaveBeenCalled();
    wait(1);
    expect(onSearch.mock.calls).toEqual([["nami"]]);
  });

  it("searches at once on submit, without repeating it after the pause", () => {
    const onSearch = vi.fn();
    render(<CardSearchBar value="" onSearch={onSearch} />);
    type("nami");
    pressSearch();
    wait(1000);
    expect(onSearch.mock.calls).toEqual([["nami"]]);
  });

  it("asks for 3 characters only on submit, until the text changes", () => {
    const onSearch = vi.fn();
    render(<CardSearchBar value="" onSearch={onSearch} />);
    type("na");
    expect(screen.queryByText("Enter at least 3 characters")).toBeNull();
    pressSearch();
    expect(screen.getByText("Enter at least 3 characters")).toBeDefined();
    expect(onSearch).not.toHaveBeenCalled();
    type("n");
    expect(screen.queryByText("Enter at least 3 characters")).toBeNull();
  });

  it("removes the search as soon as the box is empty", () => {
    const onSearch = vi.fn();
    render(<CardSearchBar value="nami" onSearch={onSearch} />);
    type("");
    expect(onSearch.mock.calls).toEqual([[""]]);
  });

  it("keeps newer typing when its own searches come back late", () => {
    const { rerender } = render(<CardSearchBar value="" onSearch={vi.fn()} />);
    type("nami");
    wait(300);
    type("nami on");
    wait(300);
    type("nami on pl");
    rerender(<CardSearchBar value="nami" onSearch={vi.fn()} />);
    expect(input().value).toBe("nami on pl");
    rerender(<CardSearchBar value="nami on" onSearch={vi.fn()} />);
    expect(input().value).toBe("nami on pl");
  });

  it("follows a change from elsewhere", () => {
    const onSearch = vi.fn();
    const { rerender } = render(
      <CardSearchBar value="nami" onSearch={onSearch} />
    );
    rerender(<CardSearchBar value="" onSearch={onSearch} />);
    expect(input().value).toBe("");
    wait(1000);
    expect(onSearch).not.toHaveBeenCalled();
  });
});

describe("set picker", () => {
  function Harness({ initial = [] }: { initial?: string[] }) {
    const [selected, setSelected] = useState(initial);
    return (
      <CardSearchBar
        value=""
        onSearch={() => {}}
        sets={{ options: OPTIONS, selected, onChange: setSelected }}
      />
    );
  }
  const button = () => screen.getByRole("button", { name: /^Sets:/ });
  const finder = () => screen.getByRole("combobox", { name: "Find a set" });
  const rows = () =>
    screen.getAllByRole("option").map((row) => row.textContent?.slice(0, 5));
  const row = (name: RegExp) => screen.getByRole("option", { name });
  const find = (text: string) =>
    fireEvent.change(finder(), { target: { value: text } });
  const key = (name: string) => fireEvent.keyDown(finder(), { key: name });

  it("starts in the finder, picked sets first, and holds that order", () => {
    render(<Harness initial={["ST-31"]} />);
    expect(button().textContent).toBe("ST-31");
    fireEvent.click(button());
    expect(document.activeElement).toBe(finder());
    const order = ["Selec", "ST-31", "OP-10", "OP-02", "OP-01"];
    expect(rows()).toEqual(order);

    fireEvent.click(row(/^OP-01/));
    expect(rows()).toEqual(order);
    expect(row(/^OP-01/).getAttribute("aria-checked")).toBe("true");
    expect(
      document.querySelector("[aria-label='Sets: 2 sets']")
    ).not.toBeNull();
  });

  it("selects and unselects only the listed sets", () => {
    render(<Harness initial={["ST-31", "OP-01"]} />);
    fireEvent.click(button());
    find("op1");
    expect(rows()).toEqual(["Selec", "OP-01", "OP-10"]);
    expect(row(/^Select all/).getAttribute("aria-checked")).toBe("mixed");

    fireEvent.click(row(/^Select all/));
    fireEvent.click(row(/^Unselect all/));
    find("");
    expect(row(/^ST-31/).getAttribute("aria-checked")).toBe("true");
    expect(row(/^OP-01/).getAttribute("aria-checked")).toBe("false");

    find("zzz");
    expect(screen.getByText("No sets match")).toBeDefined();
    expect(screen.queryAllByRole("option")).toEqual([]);
  });

  it("picks with the keyboard and stays open", () => {
    render(<Harness />);
    fireEvent.click(button());
    find("op");
    key("Enter");
    expect(row(/^OP-10/).getAttribute("aria-checked")).toBe("true");
    key(" ");
    expect(row(/^OP-10/).getAttribute("aria-checked")).toBe("true");
    key("ArrowDown");
    key(" ");
    expect(row(/^OP-02/).getAttribute("aria-checked")).toBe("true");
  });

  it("returns focus to its button on Escape", () => {
    render(<Harness />);
    fireEvent.click(button());
    key("Escape");
    wait(0);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.activeElement).toBe(button());
  });
});
