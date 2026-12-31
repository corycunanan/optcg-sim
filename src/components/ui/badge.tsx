import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap border border-transparent transition-colors [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:size-3",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground border-accent-fill-border",
        secondary: "bg-secondary text-secondary-foreground border-border-strong",
        outline: "border-border text-content-primary bg-transparent",
        success: "bg-success-soft text-success border-success/20",
        warning: "bg-warning-soft text-warning border-warning/20",
        error: "bg-error-soft text-error border-error/20",
        /** A count, everywhere: filters, sort rules, decks, copies. */
        number:
          "h-5 min-w-5 bg-surface-nav font-semibold tabular-nums text-content-primary border-border-strong",
        /** A plain fact about a card or deck: color, type, "Ready". */
        fact: "h-6 gap-2 bg-surface-3 text-content-primary border-border-strong",
        /** A deck that can't be played yet. */
        attention:
          "h-6 bg-card-yellow text-card-yellow-fg border-card-yellow-border",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

/**
 * The one way the app shows a count (docs/design/CARDS-AND-DECKS-SPEC.md §4.2).
 * Hidden at 0. `label` says what is counted, for screen readers only; leave it
 * out where the control around the badge already says it.
 */
function NumberBadge({
  value,
  prefix,
  label,
  ...props
}: Omit<React.ComponentProps<typeof Badge>, "children" | "variant" | "asChild"> & {
  value: number
  prefix?: string
  label?: string
}) {
  if (value <= 0) return null

  return (
    <Badge variant="number" {...props}>
      {prefix}
      {value}
      {label && <span className="sr-only"> {label}</span>}
    </Badge>
  )
}

export { Badge, NumberBadge, badgeVariants }
