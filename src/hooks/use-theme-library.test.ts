import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_THEME } from "@/lib/board-theme/starters";

const api = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  ...api,
}));

import {
  deleteTheme,
  loadThemeLibrary,
  resetThemeLibrary,
  saveTheme,
  setActiveTheme,
} from "./use-theme-library";

const config = {
  ...DEFAULT_THEME.config,
  mat: {
    ...DEFAULT_THEME.config.mat,
    mode: "image" as const,
    imageId: "old",
  },
};
const mine = { id: "theme-1", name: "Mine", config };

beforeEach(async () => {
  resetThemeLibrary();
  vi.clearAllMocks();
  api.apiGet.mockResolvedValue({
    data: { activeThemeId: "theme-1", themes: [mine], imageIds: ["old"] },
  });
  await loadThemeLibrary();
});

afterEach(() => vi.unstubAllGlobals());

describe("theme library", () => {
  it("uploads a new picture first and drops the one nothing uses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ data: { id: "new" } }))
    );
    api.apiPatch.mockImplementation(async (_url, body) => ({
      data: { id: "theme-1", ...body },
    }));
    const saved = await saveTheme({
      id: "theme-1",
      name: "Mine",
      config,
      picture: new Blob(["x"], { type: "image/jpeg" }),
    });
    expect(saved.config.mat.imageId).toBe("new");
    expect(api.apiDelete).toHaveBeenCalledWith("/api/board-themes/images/old");
  });

  it("removes a deleted theme's picture", async () => {
    await deleteTheme("theme-1");
    expect(api.apiDelete.mock.calls.map(([url]) => url)).toEqual([
      "/api/board-themes/theme-1",
      "/api/board-themes/images/old",
    ]);
  });

  it("puts the old choice back when switching fails", async () => {
    api.apiPut.mockRejectedValue(new Error("offline"));
    await expect(setActiveTheme("starter:great-wave")).rejects.toThrow();
    api.apiPut.mockResolvedValue({});
    await setActiveTheme("starter:great-wave");
    expect(api.apiPut).toHaveBeenLastCalledWith("/api/board-themes/active", {
      themeId: "starter:great-wave",
    });
  });
});
