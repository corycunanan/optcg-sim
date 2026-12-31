import { Badge } from "@/components/ui/badge";
import { COLOR_SWATCH_CLASSES, type CardColorName } from "@/lib/cards/colors-ui";
import { cn } from "@/lib/utils";

/** One color of a card or deck: a 12px swatch and its name (spec §4.3). */
export function ColorBadge({ color }: { color: string }) {
  return (
    <Badge variant="fact">
      <span
        aria-hidden
        className={cn(
          "size-3 shrink-0 rounded border",
          COLOR_SWATCH_CLASSES[color as CardColorName] ??
            "border-border-strong bg-surface-2"
        )}
      />
      {color}
    </Badge>
  );
}
