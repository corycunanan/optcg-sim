"use client";

import type { BoardThemeConfig } from "@/lib/board-theme/config";
import { useThemeLibrary } from "./use-theme-library";

/** The theme the player's board is drawn with. */
export function useBoardTheme(): BoardThemeConfig {
  return useThemeLibrary().config;
}
