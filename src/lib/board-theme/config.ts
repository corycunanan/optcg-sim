/**
 * A board theme: the background behind the board, the playmat and the drifting
 * particles. Only its owner sees it. This is the shape stored in
 * `BoardTheme.config` and read by every surface that draws a board.
 */
import { z } from "zod";
import { PLAYMAT_COLORS } from "@/lib/game/playmat";

const percent = (min: number, max: number) => z.number().int().min(min).max(max);
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);

/** The photo adjustments shared by the background and a playmat image. */
const toneShape = {
  saturation: percent(0, 150),
  warmth: percent(0, 100),
  brightness: percent(20, 160),
  contrast: percent(30, 180),
  wash: percent(0, 95),
  washColor: hexColor,
};

export const BoardThemeConfigSchema = z.object({
  background: z.object({
    /** A texture id from `textures.ts`, or null for the plain dark table. */
    textureId: z.string().max(80).nullable(),
    tileSize: percent(25, 250),
    ...toneShape,
  }),
  mat: z.object({
    mode: z.enum(["color", "image"]),
    color: z.enum(PLAYMAT_COLORS),
    seaChart: z.boolean(),
    /** An uploaded image id, or `builtin:<name>`. */
    imageId: z.string().max(80).nullable(),
    zoom: percent(100, 300),
    x: percent(0, 100),
    y: percent(0, 100),
    ...toneShape,
  }),
  particles: z.object({
    kind: z.enum(["leaves", "petals", "snow", "fireflies", "none"]),
    amount: percent(0, 100),
    /** Where the wind blows, in degrees clockwise from rightward. */
    direction: percent(0, 359),
    speed: percent(25, 250),
    size: percent(50, 200),
    /** The share that drifts in front of the cards, blurred. */
    front: percent(0, 40),
  }),
});

export type BoardThemeConfig = z.infer<typeof BoardThemeConfigSchema>;
export type ThemeBackground = BoardThemeConfig["background"];
export type ThemeMat = BoardThemeConfig["mat"];
export type ThemeParticles = BoardThemeConfig["particles"];

export const DEFAULT_BACKGROUND_TONE = {
  tileSize: 100,
  saturation: 70,
  warmth: 0,
  brightness: 85,
  contrast: 100,
  wash: 30,
  washColor: "#0a0a0a",
} satisfies Omit<ThemeBackground, "textureId">;

export const DEFAULT_MAT_IMAGE_TONE = {
  zoom: 100,
  x: 50,
  y: 50,
  saturation: 80,
  warmth: 0,
  brightness: 60,
  contrast: 100,
  wash: 20,
  washColor: "#0a0a0a",
} satisfies Omit<ThemeMat, "mode" | "color" | "seaChart" | "imageId">;

/** The drift the board had before themes. */
export const DEFAULT_PARTICLES: ThemeParticles = {
  kind: "leaves",
  amount: 50,
  direction: 35,
  speed: 100,
  size: 100,
  front: 12,
};

export const WASH_COLORS = [
  { label: "Black", value: "#0a0a0a" },
  { label: "Brown", value: "#2b1a0e" },
  { label: "Navy", value: "#101c33" },
  { label: "Green", value: "#0f2417" },
  { label: "Plum", value: "#26122b" },
] as const;

/** The CSS filter for a background or playmat image. */
export function toneFilter(tone: {
  saturation: number;
  warmth: number;
  brightness: number;
  contrast: number;
}): string {
  return `saturate(${tone.saturation}%) sepia(${tone.warmth}%) brightness(${tone.brightness}%) contrast(${tone.contrast}%)`;
}
