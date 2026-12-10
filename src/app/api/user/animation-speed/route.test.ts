import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.fn();
const updateMock = vi.fn();
const rateLimitMock = vi.fn();

vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("@/lib/rate-limit", () => ({ apiLimiter: { check: rateLimitMock } }));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: {
      update: (...args: unknown[]) => updateMock(...args),
    },
  },
}));

const { PUT } = await import("./route");

function buildRequest(body: unknown) {
  return new NextRequest("http://localhost/api/user/animation-speed", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  authMock.mockReset();
  updateMock.mockReset();
  rateLimitMock.mockReset();
  authMock.mockResolvedValue({ user: { id: "user-1" } });
  rateLimitMock.mockResolvedValue({ limited: false, remaining: 29 });
});

describe("PUT /api/user/animation-speed (OPT-1126)", () => {
  it("requires authentication", async () => {
    authMock.mockResolvedValue(null);
    const response = await PUT(buildRequest({ animationSpeed: 2 }));
    expect(response.status).toBe(401);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("saves an offered speed", async () => {
    updateMock.mockResolvedValue({ animationSpeed: 1.5 });
    const response = await PUT(buildRequest({ animationSpeed: 1.5 }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: { animationSpeed: 1.5 },
    });
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { animationSpeed: 1.5 },
      select: { animationSpeed: true },
    });
    expect(rateLimitMock).toHaveBeenCalledWith("animation-speed:user-1");
  });

  it("rejects a speed that is not offered", async () => {
    const response = await PUT(buildRequest({ animationSpeed: 3 }));
    expect(response.status).toBe(400);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("returns 429 before writing when rate limited", async () => {
    rateLimitMock.mockResolvedValue({ limited: true, remaining: 0 });
    const response = await PUT(buildRequest({ animationSpeed: 2 }));
    expect(response.status).toBe(429);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the user is gone", async () => {
    updateMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("missing", {
        code: "P2025",
        clientVersion: "test",
      })
    );
    const response = await PUT(buildRequest({ animationSpeed: 2 }));
    expect(response.status).toBe(404);
  });
});
