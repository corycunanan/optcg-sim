"use client";

import { useState } from "react";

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
import {
  AMBIENT_LABELS,
  useAmbientSetting,
} from "@/hooks/use-ambient-setting";
import { isAmbientSetting, type AmbientSetting } from "@/lib/game/ambient-drift";
import { usePlaymatSetting } from "@/hooks/use-playmat-setting";
import {
  PLAYMAT_COLORS,
  PLAYMAT_COLOR_LABELS,
  isPlaymatColor,
} from "@/lib/game/playmat";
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
  const ambient = useAmbientSetting();
  const playmat = usePlaymatSetting();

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
        className="bg-gb-surface border-gb-border-strong w-56"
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
        {/* OPT-1175: drifting leaves or petals over the board. Saved on
            this device. */}
        <DropdownMenuLabel className="text-gb-text-subtle">
          Board ambience
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={ambient.setting}
          onValueChange={(value) => {
            if (isAmbientSetting(value)) ambient.choose(value);
          }}
        >
          {(["leaves", "petals", "off"] as AmbientSetting[]).map((setting) => (
            <DropdownMenuRadioItem
              key={setting}
              value={setting}
              onSelect={(event) => event.preventDefault()}
              className="text-gb-text focus:bg-gb-surface-raised"
            >
              {AMBIENT_LABELS[setting]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {/* The felt playmat's colour. Saved on this device. */}
        <DropdownMenuLabel className="text-gb-text-subtle">
          Playmat
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={playmat.color}
          onValueChange={(value) => {
            if (isPlaymatColor(value)) playmat.choose(value);
          }}
        >
          {PLAYMAT_COLORS.map((color) => (
            <DropdownMenuRadioItem
              key={color}
              value={color}
              onSelect={(event) => event.preventDefault()}
              className="text-gb-text focus:bg-gb-surface-raised"
            >
              {PLAYMAT_COLOR_LABELS[color]}
              <span
                aria-hidden="true"
                data-playmat={color}
                className="gb-playmat-swatch border-gb-border-strong ml-auto size-4 rounded-md border"
              />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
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
