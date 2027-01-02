"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  SavedThemeResponseSchema,
  ThemeImageResponseSchema,
  ThemeLibraryResponseSchema,
  themeImageUrl,
  type SavedTheme,
  type ThemeLibrary,
} from "@/lib/board-theme/api";
import {
  BoardThemeConfigSchema,
  type BoardThemeConfig,
} from "@/lib/board-theme/config";
import { activeTheme, isUnusedUpload } from "@/lib/board-theme/resolve";
import {
  ApiError,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
} from "@/lib/api-client";

/**
 * The player's board themes, loaded once and shared by the board, the game
 * menu and the Themes page. The last theme drawn is kept on this device so a
 * board opens with it instead of flashing the default.
 */
export const THEME_CACHE_KEY = "optcg:board-theme";

interface State {
  status: "idle" | "loading" | "ready" | "signed-out" | "failed";
  library: ThemeLibrary | null;
  config: BoardThemeConfig;
}

const EMPTY_LIBRARY: ThemeLibrary = {
  activeThemeId: null,
  themes: [],
  imageIds: [],
};

const serverState: State = {
  status: "idle",
  library: null,
  config: activeTheme(null).config,
};

let state: State | null = null;
const listeners = new Set<() => void>();

function cachedConfig(): BoardThemeConfig {
  try {
    const raw = window.localStorage.getItem(THEME_CACHE_KEY);
    const parsed = BoardThemeConfigSchema.safeParse(JSON.parse(raw ?? "null"));
    if (parsed.success) return parsed.data;
  } catch {
    // Private mode or a damaged entry: start from the default.
  }
  return serverState.config;
}

function read(): State {
  state ??= { ...serverState, config: cachedConfig() };
  return state;
}

function write(next: Partial<State>) {
  state = { ...read(), ...next };
  for (const listener of listeners) listener();
}

function writeLibrary(library: ThemeLibrary) {
  const { config } = activeTheme(library);
  try {
    window.localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(config));
  } catch {
    // The cache only saves a flash of the default theme.
  }
  write({ status: "ready", library, config });
}

function library(): ThemeLibrary {
  return read().library ?? EMPTY_LIBRARY;
}

export async function loadThemeLibrary(): Promise<void> {
  if (read().status === "loading") return;
  if (read().status !== "ready") write({ status: "loading" });
  try {
    const response = await apiGet(
      "/api/board-themes",
      ThemeLibraryResponseSchema
    );
    writeLibrary(response.data);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      write({ status: "signed-out", config: serverState.config });
    } else if (read().status !== "ready") {
      write({ status: "failed" });
    }
  }
}

/** Counts switches, so only the newest one may be undone. */
let latestSwitch = 0;

/** Switches at once; signed-out boards (the sandbox) keep it on this page. */
export async function setActiveTheme(themeId: string): Promise<void> {
  const before = library();
  const attempt = ++latestSwitch;
  const signedOut = read().status === "signed-out";
  writeLibrary({ ...before, activeThemeId: themeId });
  if (signedOut) {
    write({ status: "signed-out" });
    return;
  }
  try {
    await apiPut("/api/board-themes/active", { themeId });
  } catch (error) {
    // A later choice stands on its own; otherwise go back, then ask the
    // server what the account really holds.
    if (attempt === latestSwitch) {
      writeLibrary({ ...library(), activeThemeId: before.activeThemeId });
      void loadThemeLibrary();
    }
    throw error;
  }
}

async function uploadImage(picture: Blob): Promise<string> {
  const response = await fetch("/api/board-themes/images", {
    method: "POST",
    headers: { "Content-Type": picture.type },
    body: picture,
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body && typeof body === "object" && "error" in body
        ? String(body.error)
        : "Failed to upload picture";
    throw new ApiError(message, response.status);
  }
  return ThemeImageResponseSchema.parse(body).data.id;
}

async function dropUnusedUpload(imageId: string | null) {
  const current = library();
  if (!isUnusedUpload(imageId, current.themes)) return;
  try {
    await apiDelete(themeImageUrl(imageId));
    writeLibrary({
      ...library(),
      imageIds: library().imageIds.filter((id) => id !== imageId),
    });
  } catch {
    // A leftover picture is harmless; it only counts towards the limit.
  }
}

/**
 * Saves a theme: `id` null makes a new one. `picture` is a freshly chosen
 * playmat image, uploaded first.
 */
export async function saveTheme({
  id,
  name,
  config,
  picture,
}: {
  id: string | null;
  name: string;
  config: BoardThemeConfig;
  picture?: Blob | null;
}): Promise<SavedTheme> {
  const previous = library().themes.find((theme) => theme.id === id);
  const uploaded = picture ? await uploadImage(picture) : null;
  const body = {
    name,
    config: uploaded
      ? { ...config, mat: { ...config.mat, imageId: uploaded } }
      : config,
  };

  let saved: SavedTheme;
  try {
    const response = id
      ? await apiPatch(
          `/api/board-themes/${encodeURIComponent(id)}`,
          body,
          SavedThemeResponseSchema
        )
      : await apiPost("/api/board-themes", body, SavedThemeResponseSchema);
    saved = response.data;
  } catch (error) {
    if (uploaded) await dropUnusedUpload(uploaded);
    throw error;
  }

  const current = library();
  writeLibrary({
    ...current,
    themes: previous
      ? current.themes.map((theme) => (theme.id === saved.id ? saved : theme))
      : [...current.themes, saved],
    imageIds: uploaded ? [uploaded, ...current.imageIds] : current.imageIds,
  });
  await dropUnusedUpload(previous?.config.mat.imageId ?? null);
  return saved;
}

export async function deleteTheme(id: string): Promise<void> {
  const removed = library().themes.find((theme) => theme.id === id);
  await apiDelete(`/api/board-themes/${encodeURIComponent(id)}`);
  const current = library();
  writeLibrary({
    ...current,
    activeThemeId: current.activeThemeId === id ? null : current.activeThemeId,
    themes: current.themes.filter((theme) => theme.id !== id),
  });
  await dropUnusedUpload(removed?.config.mat.imageId ?? null);
}

/** For tests: forget everything loaded on this page. */
export function resetThemeLibrary() {
  state = null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useThemeLibrary(): State {
  const current = useSyncExternalStore(subscribe, read, () => serverState);

  useEffect(() => {
    if (typeof window === "undefined") return;
    void loadThemeLibrary();
    // A theme edited in another tab shows when this one is looked at again.
    const onFocus = () => void loadThemeLibrary();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  return current;
}
