// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  PLAYMAT_STORAGE_KEY,
  usePlaymatSetting,
} from "./use-playmat-setting";

afterEach(() => window.localStorage.clear());

describe("usePlaymatSetting", () => {
  it("starts on navy and saves a choice on this device", () => {
    const { result } = renderHook(() => usePlaymatSetting());
    expect(result.current.color).toBe("navy");
    act(() => result.current.choose("forest"));
    expect(result.current.color).toBe("forest");
    expect(window.localStorage.getItem(PLAYMAT_STORAGE_KEY)).toBe("forest");
  });

  it("follows a choice made in another tab", () => {
    const { result } = renderHook(() => usePlaymatSetting());
    act(() => result.current.choose("forest"));
    act(() => {
      window.localStorage.setItem(PLAYMAT_STORAGE_KEY, "teal");
      window.dispatchEvent(
        new StorageEvent("storage", { key: PLAYMAT_STORAGE_KEY }),
      );
    });
    expect(result.current.color).toBe("teal");
  });
});
