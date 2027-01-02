"use client";

/**
 * The board theme builder: a large dialog with the controls on the left and a
 * board drawn with the draft on the right.
 */
import { useEffect, useRef, useState } from "react";
import { XIcon } from "lucide-react";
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
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui";
import {
  deleteTheme,
  saveTheme,
  setActiveTheme,
} from "@/hooks/use-theme-library";
import type { SavedTheme } from "@/lib/board-theme/api";
import {
  DEFAULT_BACKGROUND_TONE,
  DEFAULT_MAT_IMAGE_TONE,
  type BoardThemeConfig,
} from "@/lib/board-theme/config";
import { matImageUrl } from "@/lib/board-theme/resolve";
import {
  MAX_SOURCE_IMAGE_BYTES,
  resizeImage,
} from "@/lib/board-theme/resize-image";
import { DEFAULT_THEME, STARTER_PREFIX } from "@/lib/board-theme/starters";
import { ApiError } from "@/lib/api-client";
import { BoardPreview } from "./board-preview";
import {
  BackgroundSettings,
  ParticleSettings,
  PlaymatSettings,
  TextureGrid,
} from "./controls";

type Part = "mat" | "background" | "particles";
const PART_LABELS: Record<Part, string> = {
  mat: "Playmat",
  background: "Background",
  particles: "Particles",
};
/** Stands in for the id of a picture that is uploaded on save. */
const PENDING_IMAGE = "pending";

export interface BuilderTarget {
  /** The theme being edited; null for a new one. */
  theme: SavedTheme | null;
  /** Whether it is the one the board uses now. */
  isActive: boolean;
}

function newThemeConfig(): BoardThemeConfig {
  return {
    ...DEFAULT_THEME.config,
    background: { ...DEFAULT_BACKGROUND_TONE, textureId: null },
  };
}

function failureMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export function ThemeBuilder({
  target,
  onClose,
}: {
  target: BuilderTarget;
  onClose: () => void;
}) {
  const { theme, isActive } = target;
  const isStarter = theme?.id.startsWith(STARTER_PREFIX) ?? false;
  const savedId = theme && !isStarter ? theme.id : null;

  const [initial] = useState(() => ({
    name: theme?.name ?? "New theme",
    config: theme?.config ?? newThemeConfig(),
  }));
  const [name, setName] = useState(initial.name);
  const [config, setConfig] = useState(initial.config);
  const [part, setPart] = useState<Part>("background");
  // The texture grid stays open after a pick, until Advanced settings.
  const [browsing, setBrowsing] = useState(
    !initial.config.background.textureId
  );
  const [side, setSide] = useState<"you" | "opponent">("you");
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"discard" | "delete" | null>(null);

  useEffect(
    () => () => {
      if (picture) URL.revokeObjectURL(picture.url);
    },
    [picture]
  );

  const dirty = name !== initial.name || config !== initial.config;
  const hasTexture = config.background.textureId !== null;
  const showGrid = part === "background" && (browsing || !hasTexture);
  const imageUrl =
    config.mat.imageId === PENDING_IMAGE
      ? (picture?.url ?? null)
      : matImageUrl(config);

  const patch = <K extends keyof BoardThemeConfig>(
    key: K,
    value: Partial<BoardThemeConfig[K]>
  ) => setConfig((now) => ({ ...now, [key]: { ...now[key], ...value } }));

  const resetBackground = () => patch("background", DEFAULT_BACKGROUND_TONE);
  const resetMat = () => patch("mat", DEFAULT_MAT_IMAGE_TONE);

  async function choosePicture(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Choose a JPG, PNG or WebP picture");
      return;
    }
    if (file.size > MAX_SOURCE_IMAGE_BYTES) {
      toast.error("That picture is over 10 MB");
      return;
    }
    try {
      const blob = await resizeImage(file);
      setPicture({ blob, url: URL.createObjectURL(blob) });
      patch("mat", {
        imageId: PENDING_IMAGE,
        mode: "image",
        zoom: 100,
        x: 50,
        y: 50,
      });
    } catch {
      toast.error("Couldn't read that picture");
    }
  }

  async function save() {
    setBusy(true);
    const title = name.trim() || "New theme";
    try {
      const saved = await saveTheme({
        id: savedId,
        // A changed starter is saved as the player's own copy.
        name:
          isStarter && title === theme?.name
            ? `${title} copy`.slice(0, 40)
            : title,
        config,
        picture: config.mat.imageId === PENDING_IMAGE ? picture?.blob : null,
      });
      if (isStarter && isActive) await setActiveTheme(saved.id);
      toast.success("Theme saved");
      onClose();
    } catch (error) {
      toast.error(failureMessage(error, "Couldn't save the theme"));
      setBusy(false);
    }
  }

  async function remove() {
    if (!savedId) return;
    setBusy(true);
    try {
      await deleteTheme(savedId);
      toast.success("Theme deleted");
      onClose();
    } catch (error) {
      toast.error(failureMessage(error, "Couldn't delete the theme"));
      setBusy(false);
    }
  }

  const requestClose = () => (dirty ? setConfirm("discard") : onClose());

  // Dragging the picture over the playmat moves it.
  const drag = useRef<{
    x: number;
    y: number;
    fromX: number;
    fromY: number;
  } | null>(null);
  const canMove = part === "mat" && config.mat.mode === "image" && !!imageUrl;
  const clamp = (value: number) =>
    Math.round(Math.max(0, Math.min(100, value)));

  const footerButton =
    part === "background" && hasTexture ? (
      showGrid ? (
        <div className="flex w-full gap-3">
          <Button
            size="md"
            elevation="flat"
            className="flex-1"
            onClick={() => setBrowsing(false)}
          >
            Advanced settings
          </Button>
          <Button size="md" elevation="flat" onClick={resetBackground}>
            Reset
          </Button>
        </div>
      ) : (
        <Button
          size="md"
          elevation="flat"
          className="w-full"
          onClick={resetBackground}
        >
          Reset adjustments
        </Button>
      )
    ) : canMove ? (
      <Button size="md" elevation="flat" className="w-full" onClick={resetMat}>
        Reset adjustments
      </Button>
    ) : null;

  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        className="bg-background xl:border-border-strong flex h-dvh max-h-none max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:max-w-none xl:h-[calc(100dvh-4rem)] xl:w-[calc(100vw-4rem)] xl:max-w-344 xl:rounded-lg xl:border"
      >
        <DialogTitle className="sr-only">Board theme builder</DialogTitle>
        <header className="bg-card border-border flex h-18 shrink-0 items-center gap-4 border-b px-6">
          <input
            type="text"
            aria-label="Theme name"
            maxLength={40}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="hover:border-border-strong focus-visible:outline-border-focus h-10 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-xl font-semibold focus-visible:outline-2"
          />
          <DialogClose asChild>
            <Button variant="ghost" size="icon-md" aria-label="Close">
              <XIcon />
            </Button>
          </DialogClose>
        </header>

        <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
          <div className="border-border flex min-h-0 flex-1 flex-col lg:w-110 lg:flex-none lg:border-r">
            <div className="border-border shrink-0 border-b px-6 py-4">
              <Select
                value={part}
                onValueChange={(value) => {
                  setPart(value as Part);
                  setBrowsing(false);
                }}
              >
                <SelectTrigger
                  aria-label="Part of the board"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PART_LABELS) as Part[]).map((value) => (
                    <SelectItem key={value} value={value}>
                      {PART_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5 [&>*]:shrink-0">
              {showGrid && (
                <TextureGrid
                  selected={config.background.textureId}
                  onPick={(textureId) => {
                    patch("background", { textureId });
                    setBrowsing(true);
                  }}
                />
              )}
              {part === "background" && !showGrid && (
                <BackgroundSettings
                  background={config.background}
                  onChange={(value) => patch("background", value)}
                  onChangeTexture={() => setBrowsing(true)}
                />
              )}
              {part === "mat" && (
                <PlaymatSettings
                  mat={config.mat}
                  imageUrl={imageUrl}
                  onChange={(value) => patch("mat", value)}
                  onFile={(file) => void choosePicture(file)}
                  onRemove={() => {
                    setPicture(null);
                    patch("mat", { imageId: null });
                  }}
                />
              )}
              {part === "particles" && (
                <ParticleSettings
                  particles={config.particles}
                  onChange={(value) => patch("particles", value)}
                />
              )}
            </div>
            {footerButton && (
              <div className="border-border flex shrink-0 border-t px-6 py-4">
                {footerButton}
              </div>
            )}
          </div>

          <div className="bg-surface-nav flex shrink-0 flex-col lg:min-h-0 lg:min-w-0 lg:flex-1">
            <div className="bg-background border-border flex shrink-0 items-center gap-5 border-b px-6 py-4">
              <SegmentedControl
                aria-label="Turn to preview"
                value={side}
                onValueChange={setSide}
                options={[
                  { value: "you", label: "Your turn" },
                  { value: "opponent", label: "Opponent's turn" },
                ]}
                className="w-full lg:w-80"
              />
              {canMove && (
                <span className="text-content-secondary ml-auto hidden text-sm lg:block">
                  Drag the image to move it
                </span>
              )}
            </div>
            <div className="flex flex-1 items-center justify-center lg:min-h-0 lg:p-6">
              <div className="relative w-full max-w-224">
                <BoardPreview
                  config={config}
                  side={side}
                  imageUrl={imageUrl}
                  particles
                />
                {canMove && (
                  <div
                    tabIndex={0}
                    role="application"
                    aria-label="Move the playmat image. Drag, or use the arrow keys."
                    className="bt-preview-drag focus-visible:outline-border-focus absolute z-30 cursor-grab touch-none focus-visible:outline-2"
                    onPointerDown={(event) => {
                      drag.current = {
                        x: event.clientX,
                        y: event.clientY,
                        fromX: config.mat.x,
                        fromY: config.mat.y,
                      };
                      event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onPointerMove={(event) => {
                      const from = drag.current;
                      if (!from) return;
                      const box = event.currentTarget.getBoundingClientRect();
                      const zoom = config.mat.zoom / 100 + 0.15;
                      patch("mat", {
                        x: clamp(
                          from.fromX -
                            ((event.clientX - from.x) / box.width) *
                              (100 / zoom)
                        ),
                        y: clamp(
                          from.fromY -
                            ((event.clientY - from.y) / box.height) *
                              (100 / zoom)
                        ),
                      });
                    }}
                    onPointerUp={() => (drag.current = null)}
                    onPointerCancel={() => (drag.current = null)}
                    onKeyDown={(event) => {
                      const step = {
                        ArrowLeft: [-4, 0],
                        ArrowRight: [4, 0],
                        ArrowUp: [0, -4],
                        ArrowDown: [0, 4],
                      }[event.key];
                      if (!step) return;
                      event.preventDefault();
                      patch("mat", {
                        x: clamp(config.mat.x + step[0]),
                        y: clamp(config.mat.y + step[1]),
                      });
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        <footer className="bg-card border-border flex h-18 shrink-0 items-center gap-3 border-t px-6">
          {savedId && (
            <Button
              variant="ghost"
              size="md"
              disabled={busy}
              onClick={() => setConfirm("delete")}
            >
              Delete
            </Button>
          )}
          <Button
            size="md"
            elevation="flat"
            className="ml-auto"
            disabled={busy}
            onClick={onClose}
          >
            Discard
          </Button>
          <Button
            variant="gold"
            size="md"
            elevation="flat"
            disabled={busy || (theme !== null && !dirty)}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </footer>

        <AlertDialog
          open={confirm !== null}
          onOpenChange={(open) => !open && setConfirm(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {confirm === "delete"
                  ? "Delete this theme?"
                  : "Discard your changes?"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {confirm === "delete"
                  ? `${initial.name} will be gone for good.`
                  : "What you changed here isn't saved yet."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() =>
                  confirm === "delete" ? void remove() : onClose()
                }
              >
                {confirm === "delete" ? "Delete" : "Discard"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
