"use client";

import { useMemo } from "react";
import type { BoardThemeConfig } from "@/lib/board-theme/config";
import { DEFAULT_THEME } from "@/lib/board-theme/starters";
import { useAmbientSetting } from "./use-ambient-setting";
import { usePlaymatSetting } from "./use-playmat-setting";

/**
 * The theme the board is drawn with: the default theme, with this device's
 * playmat colour and ambience choices from the game menu.
 */
export function useBoardTheme(): BoardThemeConfig {
  const { color } = usePlaymatSetting();
  const { setting } = useAmbientSetting();

  return useMemo(
    () => ({
      background: DEFAULT_THEME.config.background,
      mat: { ...DEFAULT_THEME.config.mat, color },
      particles: {
        ...DEFAULT_THEME.config.particles,
        kind: setting === "off" ? "none" : setting,
      },
    }),
    [color, setting]
  );
}
