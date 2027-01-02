/**
 * The saved-theme API's shapes and limits, shared by the routes and the
 * client.
 */
import { z } from "zod";
import { BoardThemeConfigSchema } from "./config";

export const MAX_SAVED_THEMES = 30;
export const MAX_THEME_IMAGES = 20;
export const MAX_THEME_IMAGE_BYTES = 3 * 1024 * 1024;
export const THEME_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const themeName = z
  .string()
  .trim()
  .min(1, "Name the theme")
  .max(40, "Names can be up to 40 characters");

export const CreateThemeSchema = z.object({
  name: themeName,
  config: BoardThemeConfigSchema,
});

export const UpdateThemeSchema = z
  .object({
    name: themeName.optional(),
    config: BoardThemeConfigSchema.optional(),
  })
  .refine((body) => body.name !== undefined || body.config !== undefined, {
    message: "Nothing to update",
  });

/** `null` goes back to the default theme. */
export const SetActiveThemeSchema = z.object({
  themeId: z.string().min(1).max(80).nullable(),
});

export const SavedThemeSchema = z.object({
  id: z.string(),
  name: z.string(),
  config: BoardThemeConfigSchema,
});
export type SavedTheme = z.infer<typeof SavedThemeSchema>;

export const SavedThemeResponseSchema = z.object({ data: SavedThemeSchema });

export const ThemeLibraryResponseSchema = z.object({
  data: z.object({
    activeThemeId: z.string().nullable(),
    themes: z.array(SavedThemeSchema),
    imageIds: z.array(z.string()),
  }),
});
export type ThemeLibrary = z.infer<typeof ThemeLibraryResponseSchema>["data"];

export const ThemeImageResponseSchema = z.object({
  data: z.object({ id: z.string() }),
});

export function themeImageUrl(id: string): string {
  return `/api/board-themes/images/${encodeURIComponent(id)}`;
}
