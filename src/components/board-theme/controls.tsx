"use client";

/** The builder's left-column controls. */
import type { ReactNode } from "react";
import { PencilIcon, PlusIcon } from "lucide-react";
import { Button, SegmentedControl } from "@/components/ui";
import {
  WASH_COLORS,
  type ThemeBackground,
  type ThemeMat,
  type ThemeParticles,
} from "@/lib/board-theme/config";
import {
  BOARD_TEXTURES,
  TEXTURE_CATEGORIES,
  boardTexture,
  textureThumbUrl,
} from "@/lib/board-theme/textures";
import { PLAYMAT_COLORS, PLAYMAT_COLOR_LABELS } from "@/lib/game/playmat";
import { cn } from "@/lib/utils";

const SWATCH =
  "border-border-strong focus-visible:outline-border-focus cursor-pointer rounded-md border focus-visible:outline-2 focus-visible:outline-offset-4";
const CHOSEN =
  "aria-pressed:ring-gold-500 aria-pressed:ring-offset-background aria-pressed:ring-2 aria-pressed:ring-offset-2";

function Slider({
  label,
  value,
  min,
  max,
  unit = "%",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid min-h-10 grid-cols-[6rem_minmax(0,1fr)_3rem] items-center gap-3 text-sm">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="accent-gold-500 w-full cursor-pointer"
      />
      <output className="text-content-secondary text-right tabular-nums">
        {value}
        {unit}
      </output>
    </label>
  );
}

type Tone = Pick<
  ThemeBackground,
  "saturation" | "warmth" | "brightness" | "contrast" | "wash" | "washColor"
>;

function ToneSliders({
  tone,
  onChange,
}: {
  tone: Tone;
  onChange: (patch: Partial<Tone>) => void;
}) {
  const custom = !WASH_COLORS.some((color) => color.value === tone.washColor);

  return (
    <>
      <Slider
        label="Saturation"
        min={0}
        max={150}
        value={tone.saturation}
        onChange={(saturation) => onChange({ saturation })}
      />
      <Slider
        label="Warmth"
        min={0}
        max={100}
        value={tone.warmth}
        onChange={(warmth) => onChange({ warmth })}
      />
      <Slider
        label="Brightness"
        min={20}
        max={160}
        value={tone.brightness}
        onChange={(brightness) => onChange({ brightness })}
      />
      <Slider
        label="Contrast"
        min={30}
        max={180}
        value={tone.contrast}
        onChange={(contrast) => onChange({ contrast })}
      />
      <Slider
        label="Wash"
        min={0}
        max={95}
        value={tone.wash}
        onChange={(wash) => onChange({ wash })}
      />
      <div className="grid min-h-10 grid-cols-[6rem_minmax(0,1fr)] items-center gap-3 text-sm">
        <span>Wash color</span>
        <div role="group" aria-label="Wash color" className="flex gap-2">
          {WASH_COLORS.map((color) => (
            <button
              key={color.value}
              type="button"
              aria-label={color.label}
              title={color.label}
              aria-pressed={tone.washColor === color.value}
              onClick={() => onChange({ washColor: color.value })}
              className={cn(SWATCH, CHOSEN, "bt-wash-swatch h-8 flex-1")}
              data-wash={color.label}
            />
          ))}
          <label
            title="Custom color"
            className={cn(
              SWATCH,
              "relative flex h-8 flex-1 items-center justify-center",
              custom &&
                "ring-gold-500 ring-offset-background ring-2 ring-offset-2"
            )}
          >
            <PlusIcon className="size-4" aria-hidden="true" />
            <input
              type="color"
              aria-label="Custom wash color"
              value={tone.washColor}
              onChange={(event) => onChange({ washColor: event.target.value })}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>
    </>
  );
}

export function TextureGrid({
  selected,
  onPick,
}: {
  selected: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      {TEXTURE_CATEGORIES.map((category) => (
        <div
          key={category}
          role="group"
          aria-label={category}
          className="border-border grid grid-cols-4 gap-4 border-t pt-5 first:border-t-0 first:pt-0"
        >
          {BOARD_TEXTURES.filter(
            (texture) => texture.category === category
          ).map((texture) => (
            <button
              key={texture.id}
              type="button"
              aria-label={texture.name}
              title={texture.name}
              aria-pressed={selected === texture.id}
              onClick={() => onPick(texture.id)}
              className={cn(SWATCH, CHOSEN, "aspect-square overflow-hidden")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={textureThumbUrl(texture.id)}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

export function BackgroundSettings({
  background,
  onChange,
  onChangeTexture,
}: {
  background: ThemeBackground;
  onChange: (patch: Partial<ThemeBackground>) => void;
  onChangeTexture: () => void;
}) {
  const texture = background.textureId
    ? boardTexture(background.textureId)
    : undefined;

  return (
    <>
      <div className="border-border flex items-center gap-4 border-b pb-4">
        {texture && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={textureThumbUrl(texture.id)}
            alt=""
            className="border-border-strong size-16 rounded-md border object-cover"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-base font-semibold">
            {texture?.name ?? "No texture"}
          </span>
          {texture && (
            <span className="text-content-secondary truncate text-sm">
              by {texture.author}
            </span>
          )}
        </div>
        <Button
          variant="default"
          size="icon-md"
          aria-label="Change texture"
          title="Change texture"
          onClick={onChangeTexture}
        >
          <PencilIcon />
        </Button>
      </div>
      <ToneSliders tone={background} onChange={onChange} />
      <Slider
        label="Tile size"
        min={25}
        max={250}
        value={background.tileSize}
        onChange={(tileSize) => onChange({ tileSize })}
      />
    </>
  );
}

export function PlaymatSettings({
  mat,
  imageUrl,
  onChange,
  onFile,
  onRemove,
}: {
  mat: ThemeMat;
  imageUrl: string | null;
  onChange: (patch: Partial<ThemeMat>) => void;
  onFile: (file: File) => void;
  onRemove: () => void;
}) {
  const fileInput = (label: string) => (
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      aria-label={label}
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) onFile(file);
        event.target.value = "";
      }}
      className="absolute inset-0 size-full cursor-pointer opacity-0"
    />
  );

  return (
    <>
      <SegmentedControl
        aria-label="Playmat surface"
        value={mat.mode}
        onValueChange={(mode) => onChange({ mode })}
        options={[
          { value: "color", label: "Color" },
          { value: "image", label: "Image" },
        ]}
        className="w-full"
      />
      {mat.mode === "color" && (
        <>
          <div className="grid grid-cols-4 gap-4">
            {PLAYMAT_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={PLAYMAT_COLOR_LABELS[color]}
                title={PLAYMAT_COLOR_LABELS[color]}
                aria-pressed={mat.color === color}
                onClick={() => onChange({ color })}
                data-playmat={color}
                className={cn(
                  SWATCH,
                  CHOSEN,
                  "gb-playmat-swatch relative isolate aspect-square overflow-hidden"
                )}
              >
                <span className="gb-playmat-felt absolute inset-0" />
              </button>
            ))}
          </div>
          <p className="text-sm font-semibold">
            {PLAYMAT_COLOR_LABELS[mat.color]}
          </p>
          <label className="border-border flex min-h-10 cursor-pointer items-center gap-3 border-t pt-4 text-sm">
            <span className="flex-1">Sea chart</span>
            <input
              type="checkbox"
              role="switch"
              checked={mat.seaChart}
              onChange={(event) => onChange({ seaChart: event.target.checked })}
              className="accent-gold-500 size-5 cursor-pointer"
            />
          </label>
        </>
      )}
      {mat.mode === "image" && !imageUrl && (
        <>
          <label
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files[0];
              if (file) onFile(file);
            }}
            className="border-border-strong bg-card relative flex aspect-video cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed p-6 text-center"
          >
            <span className="text-base font-semibold">Add an image</span>
            <span className="text-content-secondary text-sm">
              JPG, PNG or WebP, up to 10 MB
            </span>
            {fileInput("Add an image")}
          </label>
          <p className="text-content-secondary text-sm">
            The felt goes on top of your image. Only you see your board theme.
          </p>
        </>
      )}
      {mat.mode === "image" && imageUrl && (
        <>
          <div className="border-border flex gap-4 border-b pb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Your playmat image"
              className="border-border-strong h-24 w-36 rounded-md border object-cover"
            />
            <div className="flex flex-1 flex-col justify-between">
              <label className="border-border hover:bg-secondary relative flex h-10 cursor-pointer items-center justify-center rounded-md border text-sm font-medium">
                Replace
                {fileInput("Replace image")}
              </label>
              <Button size="default" elevation="flat" onClick={onRemove}>
                Remove
              </Button>
            </div>
          </div>
          <Slider
            label="Zoom"
            min={100}
            max={300}
            value={mat.zoom}
            onChange={(zoom) => onChange({ zoom })}
          />
          <ToneSliders tone={mat} onChange={onChange} />
        </>
      )}
    </>
  );
}

/** Where each kind's wind blows when first picked. */
const KINDS: {
  value: ThemeParticles["kind"];
  label: string;
  direction: number;
}[] = [
  { value: "leaves", label: "Leaves", direction: 35 },
  { value: "petals", label: "Petals", direction: 35 },
  { value: "snow", label: "Snow", direction: 80 },
  { value: "fireflies", label: "Fireflies", direction: 20 },
  { value: "none", label: "None", direction: 35 },
];

export function ParticleSettings({
  particles,
  onChange,
}: {
  particles: ThemeParticles;
  onChange: (patch: Partial<ThemeParticles>) => void;
}): ReactNode {
  return (
    <>
      <div
        role="group"
        aria-label="Particles"
        className="grid grid-cols-3 gap-4"
      >
        {KINDS.map(({ value, label, direction }) => (
          <button
            key={value}
            type="button"
            aria-pressed={particles.kind === value}
            onClick={() => onChange({ kind: value, direction })}
            className={cn(
              SWATCH,
              CHOSEN,
              "bg-card flex h-24 flex-col items-center justify-center gap-3 text-sm font-medium"
            )}
          >
            <span
              aria-hidden="true"
              className="bt-particle-icon"
              data-kind={value}
            />
            {label}
          </button>
        ))}
      </div>
      {particles.kind !== "none" && (
        <div className="flex flex-col gap-1">
          <Slider
            label="Amount"
            min={0}
            max={100}
            value={particles.amount}
            onChange={(amount) => onChange({ amount })}
          />
          <Slider
            label="Direction"
            min={0}
            max={359}
            unit="°"
            value={particles.direction}
            onChange={(direction) => onChange({ direction })}
          />
          <Slider
            label="Speed"
            min={25}
            max={250}
            value={particles.speed}
            onChange={(speed) => onChange({ speed })}
          />
          <Slider
            label="Size"
            min={50}
            max={200}
            value={particles.size}
            onChange={(size) => onChange({ size })}
          />
          <Slider
            label="In front"
            min={0}
            max={40}
            value={particles.front}
            onChange={(front) => onChange({ front })}
          />
        </div>
      )}
    </>
  );
}
