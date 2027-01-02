import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_THEME } from "@/lib/board-theme/starters";

const authMock = vi.fn();
const rateLimitMock = vi.fn();
const db = {
  user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  boardTheme: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  boardThemeImage: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
};

vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("@/lib/rate-limit", () => ({ apiLimiter: { check: rateLimitMock } }));
vi.mock("@/lib/db", () => ({ prisma: db }));

const list = await import("./route");
const byId = await import("./[id]/route");
const active = await import("./active/route");
const images = await import("./images/route");
const image = await import("./images/[id]/route");

const config = DEFAULT_THEME.config;
const row = { id: "theme-1", name: "Deck", config };
const context = (id: string) => ({ params: Promise.resolve({ id }) });

function request(method: string, body?: unknown) {
  return new NextRequest("http://localhost/api/board-themes", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function upload(bytes: number[]) {
  return new NextRequest("http://localhost/api/board-themes/images", {
    method: "POST",
    headers: { "content-type": "image/jpeg" },
    body: new Uint8Array(bytes),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  authMock.mockResolvedValue({ user: { id: "user-1" } });
  rateLimitMock.mockResolvedValue({ limited: false });
  db.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === "function" ? arg(db) : Promise.all(arg as unknown[])
  );
});

describe("board theme routes", () => {
  it("require authentication", async () => {
    authMock.mockResolvedValue(null);
    const responses = await Promise.all([
      list.GET(),
      list.POST(request("POST", row)),
      byId.PATCH(request("PATCH", { name: "a" }), context("theme-1")),
      byId.DELETE(request("DELETE"), context("theme-1")),
      active.PUT(request("PUT", { themeId: null })),
      images.POST(upload([0xff, 0xd8, 0xff])),
      image.GET(request("GET"), context("image-1")),
      image.DELETE(request("DELETE"), context("image-1")),
    ]);
    expect(responses.map((response) => response.status)).toEqual(
      responses.map(() => 401)
    );
  });

  it("stop before writing when rate limited", async () => {
    rateLimitMock.mockResolvedValue({ limited: true });
    const response = await list.POST(request("POST", row));
    expect(response.status).toBe(429);
    expect(db.boardTheme.create).not.toHaveBeenCalled();
  });

  it("list the player's themes, skipping one that no longer parses", async () => {
    db.user.findUnique.mockResolvedValue({ boardThemeId: "theme-1" });
    db.boardTheme.findMany.mockResolvedValue([
      row,
      { id: "old", name: "Old", config: { nope: true } },
    ]);
    db.boardThemeImage.findMany.mockResolvedValue([{ id: "image-1" }]);
    const response = await list.GET();
    await expect(response.json()).resolves.toEqual({
      data: { activeThemeId: "theme-1", themes: [row], imageIds: ["image-1"] },
    });
  });

  it("save a theme", async () => {
    db.boardTheme.count.mockResolvedValue(0);
    db.boardTheme.create.mockResolvedValue(row);
    const response = await list.POST(request("POST", { name: "Deck", config }));
    expect(response.status).toBe(201);
    expect(db.boardTheme.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { userId: "user-1", name: "Deck", config },
      })
    );
  });

  it("refuse a theme past the limit", async () => {
    db.boardTheme.count.mockResolvedValue(30);
    const response = await list.POST(request("POST", { name: "Deck", config }));
    expect(response.status).toBe(409);
    expect(db.boardTheme.create).not.toHaveBeenCalled();
  });

  it("only change or delete the player's own theme", async () => {
    db.boardTheme.updateMany.mockResolvedValue({ count: 0 });
    db.boardTheme.deleteMany.mockResolvedValue({ count: 0 });
    db.user.updateMany.mockResolvedValue({ count: 0 });
    const patched = await byId.PATCH(
      request("PATCH", { name: "Mine" }),
      context("theirs")
    );
    const deleted = await byId.DELETE(request("DELETE"), context("theirs"));
    expect(patched.status).toBe(404);
    expect(deleted.status).toBe(404);
    expect(db.boardTheme.updateMany).toHaveBeenCalledWith({
      where: { id: "theirs", userId: "user-1" },
      data: { name: "Mine" },
    });
    expect(db.boardTheme.deleteMany).toHaveBeenCalledWith({
      where: { id: "theirs", userId: "user-1" },
    });
  });

  it("switch to a starter or an own theme, not someone else's", async () => {
    db.boardTheme.findFirst.mockResolvedValue(null);
    const starter = await active.PUT(
      request("PUT", { themeId: "starter:ship-deck" })
    );
    const other = await active.PUT(request("PUT", { themeId: "theirs" }));
    expect(starter.status).toBe(200);
    expect(other.status).toBe(404);
    expect(db.user.update).toHaveBeenCalledTimes(1);
  });

  it("store the type the bytes say, and refuse anything else", async () => {
    db.boardThemeImage.count.mockResolvedValue(0);
    db.boardThemeImage.create.mockResolvedValue({ id: "image-1" });
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    expect((await images.POST(upload(png))).status).toBe(201);
    expect(db.boardThemeImage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ contentType: "image/png" }),
      })
    );
    const svg = [...new TextEncoder().encode("<svg></svg>")];
    expect((await images.POST(upload(svg))).status).toBe(400);
  });

  it("serve a picture only to its owner", async () => {
    db.boardThemeImage.findFirst.mockResolvedValue(null);
    const missing = await image.GET(request("GET"), context("image-1"));
    expect(missing.status).toBe(404);
    expect(db.boardThemeImage.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "image-1", userId: "user-1" } })
    );

    db.boardThemeImage.findFirst.mockResolvedValue({
      data: new Uint8Array([1, 2]),
      contentType: "image/webp",
    });
    const found = await image.GET(request("GET"), context("image-1"));
    expect(found.headers.get("content-type")).toBe("image/webp");
    expect(found.headers.get("cache-control")).toContain("private");
  });
});
