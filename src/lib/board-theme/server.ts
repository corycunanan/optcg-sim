import { Prisma } from "@prisma/client";
import { SavedThemeSchema, type SavedTheme } from "./api";

export const SAVED_THEME_SELECT = { id: true, name: true, config: true } as const;

/** A stored row as a theme, or null if its config no longer parses. */
export function toSavedTheme(row: {
  id: string;
  name: string;
  config: Prisma.JsonValue;
}): SavedTheme | null {
  const parsed = SavedThemeSchema.safeParse(row);
  return parsed.success ? parsed.data : null;
}

/**
 * Serialises one player's creates so two at once cannot pass a count limit.
 */
export async function lockUser(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
}
