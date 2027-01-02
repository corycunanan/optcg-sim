/**
 * The themes every account starts with. They live in code; editing one saves
 * a copy to the account.
 */
import {
  DEFAULT_BACKGROUND_TONE,
  DEFAULT_MAT_IMAGE_TONE,
  DEFAULT_PARTICLES,
  type BoardThemeConfig,
  type ThemeBackground,
  type ThemeMat,
} from "./config";

export const STARTER_PREFIX = "starter:";
export const BUILTIN_IMAGE_URLS: Record<string, string> = {
  "builtin:great-wave": "/images/board/great-wave.webp",
};

export interface StarterTheme {
  id: string;
  name: string;
  config: BoardThemeConfig;
}

function starter(
  slug: string,
  name: string,
  textureId: string,
  background: Partial<ThemeBackground>,
  mat: Partial<ThemeMat>
): StarterTheme {
  return {
    id: `${STARTER_PREFIX}${slug}`,
    name,
    config: {
      background: { ...DEFAULT_BACKGROUND_TONE, textureId, ...background },
      mat: {
        ...DEFAULT_MAT_IMAGE_TONE,
        mode: "color",
        color: "navy",
        seaChart: true,
        imageId: null,
        ...mat,
      },
      particles: DEFAULT_PARTICLES,
    },
  };
}

export const STARTER_THEMES: readonly StarterTheme[] = [
  starter("ship-deck", "Ship deck", "warm-planks", {}, {}),
  starter(
    "great-wave",
    "Great wave",
    "open-water",
    { saturation: 50, brightness: 70, wash: 45 },
    { mode: "image", imageId: "builtin:great-wave" }
  ),
  starter(
    "windmill-meadow",
    "Windmill meadow",
    "forest-meadow",
    { saturation: 60, brightness: 75 },
    { color: "meadow", seaChart: false }
  ),
  starter(
    "brick-square",
    "Brick square",
    "brick-herringbone",
    { brightness: 80 },
    { color: "charcoal", seaChart: false }
  ),
  starter(
    "cherry-cabin",
    "Cherry cabin",
    "cherry-floor",
    { saturation: 60, brightness: 75 },
    { color: "oxblood" }
  ),
  starter(
    "river-bank",
    "River bank",
    "river-stones",
    { saturation: 55, brightness: 65, wash: 40 },
    { color: "teal" }
  ),
  starter(
    "night-harbor",
    "Night harbor",
    "smooth-slate",
    { brightness: 80 },
    { color: "slate" }
  ),
];

export const DEFAULT_THEME = STARTER_THEMES[0];

export function starterTheme(id: string): StarterTheme | undefined {
  return STARTER_THEMES.find((theme) => theme.id === id);
}
