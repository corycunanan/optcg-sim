/** Turns the stored library into the theme a board draws. */
import { themeImageUrl, type SavedTheme, type ThemeLibrary } from "./api";
import type { BoardThemeConfig } from "./config";
import { BUILTIN_IMAGE_URLS, DEFAULT_THEME, STARTER_THEMES } from "./starters";

/** Every theme the player can pick: the starters, then their own. */
export function allThemes(library: ThemeLibrary | null): SavedTheme[] {
  return [...STARTER_THEMES, ...(library?.themes ?? [])];
}

export function activeTheme(library: ThemeLibrary | null): SavedTheme {
  return (
    allThemes(library).find((theme) => theme.id === library?.activeThemeId) ??
    DEFAULT_THEME
  );
}

export function matImageUrl(config: BoardThemeConfig): string | null {
  const { imageId } = config.mat;
  if (!imageId) return null;
  return BUILTIN_IMAGE_URLS[imageId] ?? themeImageUrl(imageId);
}

/** An uploaded picture no theme points at any more. */
export function isUnusedUpload(
  imageId: string | null,
  themes: readonly SavedTheme[]
): imageId is string {
  if (!imageId || imageId.startsWith("builtin:")) return false;
  return !themes.some((theme) => theme.config.mat.imageId === imageId);
}
