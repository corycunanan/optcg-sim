"use client";

import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui";
import { useAnimationSpeed } from "@/hooks/use-animation-speed";
import { setActiveTheme, useThemeLibrary } from "@/hooks/use-theme-library";
import { activeTheme, allThemes } from "@/lib/board-theme/resolve";
import {
  ANIMATION_SPEEDS,
  ANIMATION_SPEED_LABELS,
  resolveAnimationSpeed,
} from "@/lib/animation-speed";

export function NavMenu({
  onLeave,
  onConcede,
  matchClosed,
  spectator = false,
  leaving = false,
}: {
  onLeave: () => void;
  onConcede?: () => void;
  matchClosed: boolean;
  spectator?: boolean;
  leaving?: boolean;
}) {
  const [concedeOpen, setConcedeOpen] = useState(false);
  const animationSpeed = useAnimationSpeed();
  const themes = useThemeLibrary();
  const current = activeTheme(themes.library);

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="text-gb-text-subtle hover:text-gb-text-bright data-[state=open]:bg-gb-surface-raised data-[state=open]:text-gb-text-bright focus-visible:ring-gb-accent-blue flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none"
          aria-label="Game menu"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="3"
              width="12"
              height="1.5"
              rx="0.75"
              fill="currentColor"
            />
            <rect
              x="2"
              y="7.25"
              width="12"
              height="1.5"
              rx="0.75"
              fill="currentColor"
            />
            <rect
              x="2"
              y="11.5"
              width="12"
              height="1.5"
              rx="0.75"
              fill="currentColor"
            />
          </svg>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="bg-gb-surface border-gb-border-strong max-h-(--radix-dropdown-menu-content-available-height) w-56 overflow-y-auto"
      >
        {/* OPT-1126: applies at once and is saved to the player's profile. */}
        <DropdownMenuLabel className="text-gb-text-subtle">
          Animation speed
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={String(animationSpeed.speed)}
          onValueChange={(value) =>
            animationSpeed.choose(resolveAnimationSpeed(Number(value)))
          }
        >
          {ANIMATION_SPEEDS.map((speed) => (
            <DropdownMenuRadioItem
              key={speed}
              value={String(speed)}
              onSelect={(event) => event.preventDefault()}
              className="text-gb-text focus:bg-gb-surface-raised"
            >
              {ANIMATION_SPEED_LABELS[speed]}
              <span className="text-gb-text-subtle ml-auto">{speed}×</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {/* The board theme: saved to the player's account. The links open in
            a new tab so the match stays on screen. */}
        <DropdownMenuLabel className="text-gb-text-subtle">
          Board theme
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={current.id}
          onValueChange={(value) => {
            setActiveTheme(value).catch(() =>
              toast.error("Couldn't switch theme")
            );
          }}
        >
          {allThemes(themes.library).map((theme) => (
            <DropdownMenuRadioItem
              key={theme.id}
              value={theme.id}
              onSelect={(event) => event.preventDefault()}
              className="text-gb-text focus:bg-gb-surface-raised"
            >
              <span className="truncate">{theme.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {themes.status !== "signed-out" && (
          <>
            <DropdownMenuItem
              asChild
              className="text-gb-text focus:bg-gb-surface-raised"
            >
              <a
                href={`/themes?edit=${encodeURIComponent(current.id)}`}
                target="_blank"
                rel="noreferrer"
              >
                Edit this theme
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem
              asChild
              className="text-gb-text focus:bg-gb-surface-raised"
            >
              <a href="/themes" target="_blank" rel="noreferrer">
                All board themes
              </a>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onLeave}
          disabled={leaving}
          className="text-gb-text focus:bg-gb-surface-raised"
        >
          {spectator
            ? leaving
              ? "Stopping…"
              : "Stop spectating"
            : "← Back to Lobbies"}
        </DropdownMenuItem>
        {!matchClosed && onConcede && (
          <DropdownMenuItem
            onClick={() => setConcedeOpen(true)}
            className="text-gb-accent-red focus:bg-gb-surface-raised focus:text-gb-accent-red"
          >
            Concede
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (!onConcede) return menu;

  return (
    <AlertDialog open={concedeOpen} onOpenChange={setConcedeOpen}>
      {menu}

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Concede Game</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to concede? This will end the game and count
            as a loss.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConcede}>
            Yes, Concede
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
