import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

const { nextCopyName } = await import("./duplicate");

describe("nextCopyName", () => {
  it("numbers copies and never stacks suffixes", () => {
    expect(nextCopyName("Zoro", new Set(["Zoro"]))).toBe("Zoro (copy)");
    expect(nextCopyName("Zoro", new Set(["Zoro", "Zoro (copy)"]))).toBe(
      "Zoro (copy 2)"
    );
    expect(
      nextCopyName(
        "Zoro (copy 2)",
        new Set(["Zoro", "Zoro (copy)", "Zoro (copy 2)"])
      )
    ).toBe("Zoro (copy 3)");
  });
});
