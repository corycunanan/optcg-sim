// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_THEME, starterTheme } from "@/lib/board-theme/starters";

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
  THEME_CACHE_KEY,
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

  it("keeps a newer choice when an older switch fails late", async () => {
    let fail = (_: Error) => {};
    api.apiPut.mockReturnValueOnce(
      new Promise((_resolve, reject) => (fail = reject))
    );
    api.apiPut.mockResolvedValue({});
    const first = setActiveTheme("starter:great-wave");
    await setActiveTheme("starter:night-harbor");
    fail(new Error("offline"));
    await expect(first).rejects.toThrow();
    expect(
      JSON.parse(window.localStorage.getItem(THEME_CACHE_KEY) ?? "null")
    ).toEqual(starterTheme("starter:night-harbor")?.config);
  });
});
