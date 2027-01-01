import { describe, expect, it } from "vitest";
import {
  changeCardsQuery,
  countFilters,
  effectiveSets,
  filterOffReason,
  parseCardsQuery,
  toCardsHref,
  toSearchParams,
  toSections,
} from "./cards-query";

const LATEST = "OP-18";
const parse = (search: string) => parseCardsQuery(new URLSearchParams(search));
const searchOf = (search: string) =>
  Object.fromEntries(toSearchParams(parse(search), LATEST));

describe("the sets an address shows", () => {
  it.each([
    ["", ["OP-18"]],
    ["q=na", ["OP-18"]],
    ["set=all", []],
    ["set=OP-01,OP-02", ["OP-01", "OP-02"]],
    ["color=Red", []],
    ["q=nami", []],
    ["block=1", []],
    ["type=Nonsense", ["OP-18"]],
  ])("%s", (search, sets) => {
    expect(effectiveSets(parse(search), LATEST)).toEqual(sets);
  });

  it("shows everything when there is no latest set", () => {
    expect(effectiveSets(parse(""), "")).toEqual([]);
  });
});

describe("changing the query", () => {
  it("keeps the latest set of a first visit, and writes it down", () => {
    const next = changeCardsQuery(
      parse(""),
      { picks: { color: ["Red"] } },
      LATEST
    );
    expect(toCardsHref(next, LATEST)).toBe("/cards?set=OP-18&color=Red");
  });

  it("drops the picks of a filter that turns off, and starts it empty", () => {
    const characters = parse("set=all&type=Character&counter=1000&power=5000");
    const events = changeCardsQuery(
      characters,
      { picks: { type: ["Event"] } },
      LATEST
    );
    expect(toCardsHref(events, LATEST)).toBe("/cards?set=all&type=Event");
    const back = changeCardsQuery(
      events,
      { picks: { type: ["Character"] } },
      LATEST
    );
    expect(back.picks.counter).toEqual([]);
  });

  it("round-trips an address with everything in it", () => {
    const href =
      "/cards?set=OP-01,OP-02&q=draw&color=Red,Blue&type=Character&cost=0,10&power=0&counter=none,1000&attribute=Slash&traits=Straw+Hat+Crew&effects=draw&rarity=Rare&costMin=2&sort=cost:desc,name:asc&display=list&card=OP01-016";
    expect(toCardsHref(parse(href.split("?")[1]), LATEST)).toBe(href);
  });
});

describe("filters from links", () => {
  it("drops picks for a filter that is off", () => {
    expect(searchOf("set=all&type=Leader&cost=3&counter=1000")).toEqual({
      set: "all",
      type: "Leader",
    });
  });

  it("passes on and counts filters that have no control any more", () => {
    const search = "costMin=3&costMax=5&originOnly=true&color=Red";
    expect(searchOf(search)).toEqual({
      set: "all",
      costMin: "3",
      costMax: "5",
      originOnly: "true",
      color: "Red",
    });
    expect(countFilters(parse(search))).toBe(4);
  });

  it("doesn't let the open card change the search", () => {
    expect(searchOf("set=all&card=OP01-001")).toEqual({ set: "all" });
  });
});

describe("filterOffReason", () => {
  it.each([
    ["", "on on off on"],
    ["Character,Event", "on on on on"],
    ["Leader", "off on off on"],
    ["Leader,Stage", "on on off on"],
    ["Event", "on off off off"],
    ["Event,Stage", "on off off off"],
  ])("with types %s", (types, expected) => {
    const picked = types.split(",").filter(Boolean);
    const states = (["cost", "power", "counter", "attribute"] as const).map(
      (filter) => (filterOffReason(filter, picked) ? "off" : "on")
    );
    expect(states.join(" ")).toBe(expected);
  });

  it("names the picked types", () => {
    expect(filterOffReason("power", ["Stage", "Event"])).toBe(
      "Events and Stages have no power"
    );
    expect(filterOffReason("attribute", ["Stage"])).toBe(
      "Stages have no attribute"
    );
  });
});

describe("sorting", () => {
  it.each([
    ["sort=cost:desc,name:asc", "cost:desc,name:asc"],
    ["sort=cost&order=desc", "cost:desc"],
    ["sort=power", "power:asc"],
    ["sort=rarity:asc,cost:up,name:desc,name:asc", "name:desc"],
    ["sort=rarity", undefined],
  ])("%s", (search, sort) => {
    expect(searchOf(`set=all&${search}`).sort).toBe(sort);
  });
});

describe("By type", () => {
  const searches = (search: string, showBanned = true) =>
    toSections(parse(search), LATEST, showBanned).map(({ search }) => search);

  it("searches each type, on the latest set of a first visit", () => {
    expect(searches("display=type")).toEqual([
      "set=OP-18&type=Leader",
      "set=OP-18&type=Character",
      "set=OP-18&type=Event",
      "set=OP-18&type=Stage",
    ]);
  });

  it("leaves banned cards out, unless shown or asked for by name", () => {
    expect(searches("set=all", false)).toEqual([
      "set=all&ban=LEGAL%2CRESTRICTED",
    ]);
    expect(searches("set=all&display=type&type=Event", false)).toEqual([
      "set=all&type=Event&ban=LEGAL%2CRESTRICTED",
    ]);
    expect(searches("set=all&ban=BANNED", false)).toEqual([
      "set=all&ban=BANNED",
    ]);
  });

  it("only searches the picked types", () => {
    expect(searches("set=all&display=type&type=Stage,Leader&power=0")).toEqual([
      "set=all&type=Leader&power=0",
      "set=all&type=Stage&power=0",
    ]);
  });
});
