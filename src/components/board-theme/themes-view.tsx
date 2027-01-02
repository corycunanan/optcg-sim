"use client";

/** The Themes page: every theme as a small board, and the builder. */
import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { setActiveTheme, useThemeLibrary } from "@/hooks/use-theme-library";
import { activeTheme, allThemes } from "@/lib/board-theme/resolve";
import { BoardPreview } from "./board-preview";
import { ThemeBuilder, type BuilderTarget } from "./theme-builder";

export function ThemesView({ editId }: { editId?: string }) {
  const { status, library } = useThemeLibrary();
  // `?edit=<id>` opens the builder once the library has arrived.
  const [opened, setOpened] = useState<BuilderTarget | null>(null);
  const [pendingEdit, setPendingEdit] = useState(editId);

  const themes = allThemes(library);
  const current = activeTheme(library);

  const linked =
    pendingEdit && status === "ready"
      ? themes.find((theme) => theme.id === pendingEdit)
      : undefined;
  if (linked) {
    setPendingEdit(undefined);
    setOpened({ theme: linked, isActive: linked.id === current.id });
  }

  return (
    <div className="flex flex-col gap-6 px-4 py-8 sm:px-16">
      <h1 className="font-display text-content-primary text-3xl">
        Board Themes
      </h1>
      {status === "failed" && (
        <p role="alert" className="text-content-secondary text-base">
          Couldn&rsquo;t load your themes. Reload to try again.
        </p>
      )}
      {status === "ready" && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-6">
          <li className="flex flex-col gap-3">
            <button
              type="button"
              aria-label="New theme"
              onClick={() => setOpened({ theme: null, isActive: false })}
              className="border-border-strong text-gold-500 hover:bg-secondary aspect-board-preview focus-visible:outline-border-focus flex w-full cursor-pointer items-center justify-center rounded-md border border-dashed focus-visible:outline-2"
            >
              <PlusIcon className="size-8" aria-hidden="true" />
            </button>
            <span className="text-base leading-9 font-semibold">New theme</span>
          </li>
          {themes.map((theme) => {
            const inUse = theme.id === current.id;
            return (
              <li key={theme.id} className="flex min-w-0 flex-col gap-3">
                <button
                  type="button"
                  aria-label={`Edit ${theme.name}`}
                  onClick={() => setOpened({ theme, isActive: inUse })}
                  data-in-use={inUse || undefined}
                  className="data-in-use:ring-gold-500 data-in-use:ring-offset-background focus-visible:outline-border-focus block w-full cursor-pointer overflow-hidden rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 data-in-use:ring-2 data-in-use:ring-offset-2"
                >
                  <BoardPreview config={theme.config} />
                </button>
                <div className="flex h-9 items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-base font-semibold">
                    {theme.name}
                  </span>
                  {inUse ? (
                    <span className="text-gold-500 text-sm font-semibold">
                      In use
                    </span>
                  ) : (
                    <Button
                      size="md"
                      aria-label={`Use ${theme.name}`}
                      onClick={() => {
                        setActiveTheme(theme.id).catch(() =>
                          toast.error("Couldn't switch theme")
                        );
                      }}
                    >
                      Use
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {opened && (
        <ThemeBuilder target={opened} onClose={() => setOpened(null)} />
      )}
    </div>
  );
}
