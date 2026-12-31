import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The scrolling page behind Your Decks and the deck page. Their layouts change
 * with its width (`@…/page`), which is what the friends rail leaves over.
 */
export function DeckRouteFrame({
  className,
  children,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      {...props}
      className={cn(
        "bg-background @container/page flex min-h-0 flex-1 flex-col",
        className
      )}
    >
      {/* Tabbing to a card must not leave it under the pinned header. */}
      <div className="min-h-0 flex-1 overflow-y-auto @5xl/page:scroll-pt-40">
        {children}
      </div>
    </div>
  );
}

/** A page that has nothing to show: what happened and one way on. */
export function DeckRouteMessage({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <DeckRouteFrame>
      <div className="flex flex-col items-center gap-4 px-4 py-16 text-center">
        <h1 className="text-content-primary text-xl font-semibold">{title}</h1>
        {description && (
          <p className="text-content-secondary text-base">{description}</p>
        )}
        {children}
      </div>
    </DeckRouteFrame>
  );
}
