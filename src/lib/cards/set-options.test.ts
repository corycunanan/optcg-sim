import { describe, expect, it } from "vitest";
import { describeSets, filterSets, orderSets } from "./set-options";

const sets = [
  "ST-02",
  "P",
  "OP-01",
  "EB-01",
  "OP-10",
  "PRB-01",
  "OP-02",
  "ST-31",
  "OP-19",
  "EB-04",
].map((setLabel) => ({ setLabel, setName: `Name of ${setLabel}` }));
const labels = (list: { setLabel: string }[]) => list.map((s) => s.setLabel);

describe("orderSets", () => {
  it("lists each kind newest first and promo last", () => {
    expect(labels(orderSets(sets))).toEqual([
      "OP-19",
      "OP-10",
      "OP-02",
      "OP-01",
      "EB-04",
      "EB-01",
      "PRB-01",
      "ST-31",
      "ST-02",
      "P",
    ]);
  });

  it("puts picked sets on top", () => {
    expect(labels(orderSets(sets, ["ST-02", "OP-01"])).slice(0, 3)).toEqual([
      "OP-01",
      "ST-02",
      "OP-19",
    ]);
  });
});

describe("filterSets", () => {
  it.each(["op1", "OP-1", "o p 1"])("finds OP-01 and the tens for %s", (q) => {
    expect(labels(filterSets(sets, q))).toEqual(["OP-01", "OP-10", "OP-19"]);
  });

  it("matches a typed zero, labels stored without a dash, and names", () => {
    expect(labels(filterSets(sets, "op01"))).toEqual(["OP-01"]);
    const other = [{ setLabel: "OP01", setName: "Romance Dawn" }];
    expect(filterSets(other, "op-1")).toHaveLength(1);
    expect(filterSets(other, "romance dawn")).toHaveLength(1);
    expect(filterSets(other, "zzz")).toHaveLength(0);
  });
});

describe("describeSets", () => {
  it("reads All sets for none and for every set", () => {
    expect(describeSets(sets, [])).toBe("All sets");
    expect(describeSets(sets, labels(sets))).toBe("All sets");
    expect(describeSets(sets, ["OP-01"])).toBe("OP-01");
    expect(describeSets(sets, ["OP-01", "OP-02", "P"])).toBe("3 sets");
  });
});
