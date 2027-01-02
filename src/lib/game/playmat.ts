/**
 * The board's playmat: a felt mat under the card area, on a hinoki wood
 * table. The felt is one grey texture multiplied by the chosen colour, so
 * every preset keeps the same weave. A display preference for this device;
 * it never reaches the game server.
 *
 * Textures (CC0 photo scans): Hinoki Planks by Charlotte Baglioni (Poly
 * Haven), Fabric 086 (ambientCG). The sea chart is the former home page
 * backdrop (Coronelli's Mare del Sud), printed in dark ink.
 */

/** The presets, in menu order. The colours live in globals.css as
 *  `--gb-playmat-<id>`. */
export const PLAYMAT_COLORS = [
  "navy",
  "charcoal",
  "forest",
  "oxblood",
  "teal",
  "meadow",
  "hills",
  "slate",
] as const;

export type PlaymatColor = (typeof PLAYMAT_COLORS)[number];

export const DEFAULT_PLAYMAT_COLOR: PlaymatColor = "navy";

export const PLAYMAT_COLOR_LABELS: Record<PlaymatColor, string> = {
  navy: "Navy",
  charcoal: "Charcoal",
  forest: "Forest green",
  oxblood: "Oxblood",
  teal: "Deep teal",
  meadow: "Meadow",
  hills: "Sunlit hills",
  slate: "Paper slate",
};

export function isPlaymatColor(value: unknown): value is PlaymatColor {
  return (PLAYMAT_COLORS as readonly unknown[]).includes(value);
}
